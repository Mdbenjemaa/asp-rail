-- Identité logistique intermodule : le code est unique dans une entreprise.
-- Aucun transfert de garde, localisation ou certification de sécurité déduit d'un rapport DAPR.
-- Une discordance d'agence doit être résolue humainement avant le rapprochement.
do $$
begin
 if exists(select 1 from asp_org.dapr_boitier b join asp_org.materiel_terrain t
   on t.entreprise_id=b.entreprise_id and t.code=b.numero where t.agence_id<>b.agence_id)
 then raise exception 'Rapprochement DAPR/matériel : agences discordantes, inventaire à vérifier' using errcode='22023';end if;
end $$;
alter table asp_org.materiel_terrain add constraint materiel_terrain_identite_scope unique(entreprise_id,agence_id,id);
alter table asp_org.dapr_boitier add column materiel_id uuid,
 add constraint dapr_materiel_unique unique(materiel_id),
 add constraint dapr_materiel_scope foreign key(entreprise_id,agence_id,materiel_id)
 references asp_org.materiel_terrain(entreprise_id,agence_id,id);
alter table asp_org.materiel_terrain_anomalie add column rapport_dapr_id uuid unique references asp_org.dapr_rapport(id);
-- Serrure prise avant les verrous de lignes par les deux RPC ; pas d'appel public.
create function asp_org.logistique_verrou(e uuid) returns void language sql set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('asp-logistique:'||e::text,0))
$$;

-- Journaliser une fois chaque rapport signé (la preuve complète reste dans DAPR).
create function asp_org.dapr_anomalie_vers_materiel(r asp_org.dapr_rapport) returns void
language plpgsql set search_path='' as $$
declare x asp_org.materiel_terrain%rowtype; a uuid; avant jsonb;
begin
 if not r.anomalie then return;end if;
 select t.* into x from asp_org.dapr_mission m
 join asp_org.dapr_boitier b on b.id=m.boitier_id and b.entreprise_id=m.entreprise_id and b.agence_id=m.agence_id
 join asp_org.materiel_terrain t on t.id=b.materiel_id and t.entreprise_id=b.entreprise_id and t.agence_id=b.agence_id
 where m.id=r.mission_id for update of t;
 if not found then return;end if;
 insert into asp_org.materiel_terrain_anomalie(materiel_id,cree_par,cree_le,constat,rapport_dapr_id)
 values(x.id,r.agent_id,r.cree_le,left(r.note,1000),r.id)
 on conflict(rapport_dapr_id) do nothing returning id into a;
 if a is null then return;end if;
 avant:=to_jsonb(x);
 -- Un signalement documentaire tardif ne fait pas réapparaître un matériel hors parc.
 update asp_org.materiel_terrain set etat=case when etat in ('rendu','archive') then etat else 'anomalie' end,
   revision=revision+1,maj_le=now() where id=x.id returning * into x;
 insert into asp_org.materiel_terrain_journal(materiel_id,acteur_id,evenement,avant,apres,note)
 values(x.id,r.agent_id,'anomalie_dapr',avant,to_jsonb(x),'Rapport DAPR '||r.id::text);
end $$;

create function asp_org.dapr_rapport_liaison() returns trigger language plpgsql set search_path='' as $$
begin perform asp_org.dapr_anomalie_vers_materiel(new);return new;end $$;
create trigger dapr_rapport_liaison after insert on asp_org.dapr_rapport for each row execute function asp_org.dapr_rapport_liaison();

-- Nouveau boîtier : un numéro déjà connu correspond à la fiche de la même agence.
-- Un parc DAPR indépendant reste utilisable ; aucune fiche de stock n'est inventée.
create function asp_org.dapr_lier_boitier() returns trigger language plpgsql set search_path='' as $$
declare x asp_org.materiel_terrain%rowtype;
begin
 select * into x from asp_org.materiel_terrain where entreprise_id=new.entreprise_id and code=new.numero;
 if found then
   if x.agence_id<>new.agence_id then raise exception 'Rapprochement matériel à vérifier' using errcode='22023';end if;
   new.materiel_id:=x.id;
   if x.etat='anomalie' or exists(select 1 from asp_org.materiel_terrain_anomalie where materiel_id=x.id and statut='ouverte') then new.etat:='anomalie';end if;
 elsif new.materiel_id is not null then raise exception 'Référence matériel invalide' using errcode='22023';end if;
 return new;
end $$;
create trigger dapr_lier_boitier before insert on asp_org.dapr_boitier for each row execute function asp_org.dapr_lier_boitier();

create function asp_org.materiel_liaison_dapr() returns trigger language plpgsql set search_path='' as $$
declare b asp_org.dapr_boitier%rowtype; r asp_org.dapr_rapport%rowtype;
begin
 if tg_op='INSERT' then
   select * into b from asp_org.dapr_boitier where entreprise_id=new.entreprise_id and numero=new.code;
   if found then
     if b.agence_id<>new.agence_id then raise exception 'Rapprochement matériel à vérifier' using errcode='22023';end if;
     update asp_org.dapr_boitier set materiel_id=new.id,etat=case when new.etat='anomalie' then 'anomalie' else etat end where id=b.id;
     for r in select p.* from asp_org.dapr_rapport p join asp_org.dapr_mission m on m.id=p.mission_id where m.boitier_id=b.id and p.anomalie order by p.cree_le,p.id
     loop perform asp_org.dapr_anomalie_vers_materiel(r);end loop;
     -- Cas hérité sans rapport : rester bloqué, ne pas inventer de preuve.
     if b.etat='anomalie' and not exists(select 1 from asp_org.materiel_terrain_anomalie where materiel_id=new.id)
     then update asp_org.materiel_terrain set etat=case when etat in ('rendu','archive') then etat else 'anomalie' end,revision=revision+1,maj_le=now() where id=new.id;end if;
   end if;
 elsif new.etat='anomalie' then
   update asp_org.dapr_boitier set etat='anomalie' where materiel_id=new.id and etat<>'anomalie';
 elsif old.etat in ('anomalie','rendu') and new.etat='stock' then
   -- Seule la réintégration explicite du registre après traitement des constats
   -- peut lever le blocage logistique ; jamais la clôture d'une fiche DAPR.
   update asp_org.dapr_boitier set etat='reserve' where materiel_id=new.id and etat='anomalie';
 end if;
 return new;
end $$;
create trigger materiel_liaison_dapr_insert after insert on asp_org.materiel_terrain for each row execute function asp_org.materiel_liaison_dapr();
create trigger materiel_liaison_dapr_etat after update of etat on asp_org.materiel_terrain for each row execute function asp_org.materiel_liaison_dapr();

-- Protéger la création de missions logistiques, y compris via situations multi-voies.
create function asp_org.dapr_mission_materiel_disponible() returns trigger language plpgsql set search_path='' as $$
declare x asp_org.materiel_terrain%rowtype;
begin
 select t.* into x from asp_org.dapr_boitier b join asp_org.materiel_terrain t on t.id=b.materiel_id
 where b.id=new.boitier_id and b.entreprise_id=new.entreprise_id and b.agence_id=new.agence_id;
 if found then
   if x.etat in ('rendu','archive') then raise exception 'Matériel hors parc : rapprochement nécessaire' using errcode='22023';end if;
   if (x.etat='anomalie' or exists(select 1 from asp_org.materiel_terrain_anomalie where materiel_id=x.id and statut='ouverte'))
     and new.mouvement not in ('recuperer','retirer')
   then raise exception 'Matériel signalé : retrait ou récupération seulement' using errcode='22023';end if;
 end if;
 return new;
end $$;
create trigger dapr_mission_materiel_disponible before insert on asp_org.dapr_mission for each row execute function asp_org.dapr_mission_materiel_disponible();

-- Rapprochement conservateur de l'existant. Les codes identiques d'entreprises différentes restent distincts.
update asp_org.dapr_boitier b set materiel_id=t.id,etat=case when t.etat='anomalie' then 'anomalie' else b.etat end
 from asp_org.materiel_terrain t where b.entreprise_id=t.entreprise_id and b.agence_id=t.agence_id and b.numero=t.code;
do $$
declare r asp_org.dapr_rapport%rowtype;
begin
 for r in select p.* from asp_org.dapr_rapport p join asp_org.dapr_mission m on m.id=p.mission_id join asp_org.dapr_boitier b on b.id=m.boitier_id where b.materiel_id is not null and p.anomalie order by p.cree_le,p.id
 loop perform asp_org.dapr_anomalie_vers_materiel(r);end loop;
end $$;
update asp_org.materiel_terrain t set etat='anomalie',revision=t.revision+1,maj_le=now()
 from asp_org.dapr_boitier b where b.materiel_id=t.id and b.etat='anomalie' and t.etat not in ('anomalie','rendu','archive');
revoke all on function asp_org.logistique_verrou(uuid),asp_org.dapr_anomalie_vers_materiel(asp_org.dapr_rapport),asp_org.dapr_rapport_liaison(),asp_org.dapr_lier_boitier(),asp_org.materiel_liaison_dapr(),asp_org.dapr_mission_materiel_disponible() from public,anon,authenticated;

-- RPC existantes : même autorisation, ordre des verrous harmonisé.
create or replace function asp_org.dapr_action(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); e uuid:=(p->>'entreprise_id')::uuid; a uuid:=(p->>'agence_id')::uuid; i uuid;
 v asp_org.dapr_mission%rowtype; m asp_org.membres%rowtype; b asp_org.dapr_boitier%rowtype; ph asp_org.dapr_photo%rowtype;
 item jsonb; nb int:=0; note text:=coalesce(btrim(p->>'note'),''); an boolean; gps jsonb;
begin
 if u is null then raise exception 'Connexion nominative requise' using errcode='42501';end if;
 if action in ('autoriser','activer') then
   if p->>'actif' is null or p->>'actif' not in ('true','false') or e is null then raise exception 'Option invalide' using errcode='22023';end if;
   if action='autoriser' then
     if not public.asp_est_super() then raise exception 'Autorisation plateforme requise' using errcode='42501';end if;
     insert into asp_org.dapr_extensions(entreprise_id,autorise) values(e,(p->>'actif')::boolean) on conflict(entreprise_id) do update set autorise=excluded.autorise;
   else
     if not asp_org.admin(e) or not exists(select 1 from asp_org.dapr_extensions where entreprise_id=e and autorise) then raise exception 'Accès refusé' using errcode='42501';end if;
     update asp_org.dapr_extensions set actif=(p->>'actif')::boolean where entreprise_id=e;
   end if;
   insert into asp_org.organisation_journal(entreprise_id,acteur_id,action,cible,detail) values(e,u,'dapr_'||action,e,jsonb_build_object('actif',p->>'actif'));
   return jsonb_build_object('ok',true);
 end if;
 if action='boitier' then
   if not asp_org.dapr_actif(e) or not asp_org.droit(e,a,null,'exploitation') then raise exception 'Accès parc DAPR refusé' using errcode='42501';end if;
   perform asp_org.logistique_verrou(e);
   insert into asp_org.dapr_boitier(entreprise_id,agence_id,numero,type) values(e,a,upper(btrim(p->>'numero')),btrim(p->>'type')) returning id into i;
   return jsonb_build_object('id',i);
 elsif action='affecter' then
   if not asp_org.dapr_actif(e) or jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 50 then raise exception 'Lot DAPR invalide ou accès refusé' using errcode='42501';end if;
   if not exists(select 1 from asp_org.membres where entreprise_id=e and user_id=u and actif and role='exploitation') then raise exception 'Agent hors périmètre' using errcode='42501';end if;
   perform asp_org.logistique_verrou(e);
   for item in select value from jsonb_array_elements(p->'items') loop
     select * into m from asp_org.membres where id=(item->>'membre_id')::uuid and entreprise_id=e and actif and role='agent';
     if not found or not asp_org.droit(e,m.agence_id,m.equipe_id,'exploitation') then raise exception 'Agent hors périmètre' using errcode='42501';end if;
     select * into b from asp_org.dapr_boitier where id=(item->>'boitier_id')::uuid and entreprise_id=e and agence_id=m.agence_id for update;
     if not found then raise exception 'Boîtier hors périmètre' using errcode='42501';end if;
     if b.etat='anomalie' and item->>'mouvement' not in ('recuperer','retirer') then raise exception 'Boîtier signalé : retrait ou récupération seulement' using errcode='22023';end if;
     insert into asp_org.dapr_mission(entreprise_id,agence_id,equipe_id,agent_id,agent_nom,boitier_id,jour,chantier,ligne,voie,pk_depart,pk_cible,mouvement,groupe_dispatch,consigne,cree_par)
     values(e,m.agence_id,m.equipe_id,m.user_id,m.nom,b.id,(p->>'jour')::date,btrim(p->>'chantier'),btrim(p->>'ligne'),coalesce(btrim(p->>'voie'),''),
       btrim(item->>'pk_depart'),btrim(item->>'pk_cible'),item->>'mouvement',coalesce(btrim(p->>'groupe_dispatch'),''),coalesce(btrim(item->>'consigne'),''),u) returning * into v;
     update asp_org.dapr_boitier set etat='affecte' where id=b.id and etat='reserve';
     insert into asp_org.dapr_journal(mission_id,acteur_id,action,revision) values(v.id,u,action,v.revision);
     nb:=nb+1;
   end loop;
   return jsonb_build_object('nombre',nb);
 end if;
 select * into v from asp_org.dapr_mission where id=(p->>'id')::uuid;
 if not found or not asp_org.dapr_voir(v) then raise exception 'Mission inaccessible' using errcode='42501';end if;
 perform asp_org.logistique_verrou(v.entreprise_id);
 select * into v from asp_org.dapr_mission where id=(p->>'id')::uuid for update;
 if not found or not asp_org.dapr_voir(v) then raise exception 'Mission inaccessible' using errcode='42501';end if;
 if (p->>'revision')::int is distinct from v.revision then raise exception 'Mission modifiée : actualise' using errcode='40001';end if;
 if length(note)>1500 then raise exception 'Note trop longue' using errcode='22023';end if;
 if action='reserver_photo' then
   if not asp_org.dapr_agent(v) or v.statut not in ('a_faire','en_cours','a_corriger') then raise exception 'Dépôt interdit' using errcode='42501';end if;
   -- Un seul chemin par révision pour éviter les réservations illimitées ; pas de remplacement d'une preuve.
   select * into ph from asp_org.dapr_photo where mission_id=v.id and revision=v.revision and agent_id=u and not utilise order by cree_le desc limit 1;
   if not found then
     i:=gen_random_uuid();insert into asp_org.dapr_photo(id,mission_id,agent_id,revision,chemin)
     values(i,v.id,u,v.revision,v.entreprise_id::text||'/'||v.id::text||'/'||i::text||'.jpg') returning * into ph;
   elsif ph.cree_le<=now()-interval '30 minutes' and not exists(select 1 from storage.objects where bucket_id='asp-dapr-photos' and name=ph.chemin) then
     update asp_org.dapr_photo set cree_le=now() where id=ph.id returning * into ph;
   end if;
   return jsonb_build_object('photo_id',ph.id,'chemin',ph.chemin);
 elsif action='demarrer' then
   if not asp_org.dapr_agent(v) or v.statut<>'a_faire' then raise exception 'Démarrage interdit' using errcode='42501';end if;
   update asp_org.dapr_mission set statut='en_cours' where id=v.id;
 elsif action='transmettre' then
   if not asp_org.dapr_agent(v) or v.statut not in ('a_faire','en_cours','a_corriger') then raise exception 'Compte rendu interdit' using errcode='42501';end if;
   if p->>'confirme' is distinct from 'true' or p->>'numero_lu' is distinct from (select numero from asp_org.dapr_boitier where id=v.boitier_id) then raise exception 'Confirmation et numéro exact requis' using errcode='22023';end if;
   select * into ph from asp_org.dapr_photo where id=(p->>'photo_id')::uuid and mission_id=v.id and agent_id=u and revision=v.revision and not utilise for update;
   if not found or not exists(select 1 from storage.objects where bucket_id='asp-dapr-photos' and name=ph.chemin) then raise exception 'Photo non reçue' using errcode='22023';end if;
   an:=coalesce((p->>'anomalie')::boolean,false);gps:=p->'gps';
   insert into asp_org.dapr_rapport(mission_id,agent_id,revision,photo_id,pk_constate,latitude,longitude,precision_m,gps_le,anomalie,note)
   values(v.id,u,v.revision,ph.id,btrim(p->>'pk_constate'),(gps->>'latitude')::numeric,(gps->>'longitude')::numeric,(gps->>'precision_m')::numeric,(gps->>'gps_le')::timestamptz,an,note);
   update asp_org.dapr_photo set utilise=true where id=ph.id;
   update asp_org.dapr_mission set statut=case when an then 'anomalie' else 'transmis' end,controle_par=null,cloture_par=null where id=v.id;
   if an then update asp_org.dapr_boitier set etat='anomalie' where id=v.boitier_id;end if;
 elsif action='controler' then
   if v.agent_id=u or v.statut not in ('transmis','anomalie') or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef') then raise exception 'Contrôle interdit' using errcode='42501';end if;
   update asp_org.dapr_mission set statut='controle',controle_par=u where id=v.id;
 elsif action='cloturer' then
   if v.agent_id=u or v.controle_par=u or v.controle_par is null or v.statut<>'controle' or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation') then raise exception 'Clôture administrative interdite' using errcode='42501';end if;
   update asp_org.dapr_mission set statut='cloture',cloture_par=u where id=v.id;
 elsif action='corriger' then
   if v.agent_id=u or note='' or not ((v.statut in ('transmis','anomalie') and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef')) or (v.statut='controle' and v.controle_par is distinct from u and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation'))) then raise exception 'Retour interdit' using errcode='42501';end if;
   update asp_org.dapr_mission set statut='a_corriger',controle_par=null,cloture_par=null where id=v.id;
 elsif action='annuler' then
   if v.statut<>'a_faire' or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation') then raise exception 'Annulation interdite' using errcode='42501';end if;
   update asp_org.dapr_mission set statut='annule' where id=v.id;
 else raise exception 'Action inconnue' using errcode='22023';end if;
 update asp_org.dapr_mission set revision=revision+1 where id=v.id returning * into v;
 insert into asp_org.dapr_journal(mission_id,acteur_id,action,note,revision) values(v.id,u,action,note,v.revision);
 return jsonb_build_object('id',v.id,'revision',v.revision,'statut',v.statut);
end $$;


create or replace function asp_org.materiel_terrain_action(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); e uuid:=(p->>'entreprise_id')::uuid; k uuid:=(p->>'requete_id')::uuid;
 x asp_org.materiel_terrain%rowtype; r asp_org.materiel_terrain_remise%rowtype; z asp_org.materiel_terrain_anomalie%rowtype; m asp_org.membres%rowtype; old asp_org.materiel_terrain_rejeu%rowtype;
 avant jsonb; rep jsonb; commande jsonb:=jsonb_build_object('action',action,'payload',p); v_note text:=coalesce(btrim(p->>'note'),''); g boolean; a boolean;
begin
 if u is null or e is null or k is null or (p->>'acteur_attendu')::uuid is distinct from u or not asp_org.module_actif(e,'materiel') or jsonb_typeof(p) is distinct from 'object' or length(p::text)>10000 then raise exception 'Accès ou commande invalide' using errcode='42501';end if;
 if not exists(select 1 from asp_org.membres where entreprise_id=e and user_id=u and actif and role in ('exploitation','agent')) then raise exception 'Accès ou commande invalide' using errcode='42501';end if;
 perform asp_org.logistique_verrou(e);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||k::text,0));
 select * into old from asp_org.materiel_terrain_rejeu where acteur_id=u and requete_id=k;
 if found then
   select * into x from asp_org.materiel_terrain where id=old.materiel_id;
   if old.entreprise_id<>e or old.commande<>commande or not (asp_org.materiel_terrain_gestion(x) or asp_org.materiel_terrain_agent(x)) then raise exception 'Rejeu interdit' using errcode='42501';end if;
   return old.reponse;
 end if;
 if action='creer' then
   if not asp_org.droit(e,(p->>'agence_id')::uuid,null,'exploitation') then raise exception 'Création interdite' using errcode='42501';end if;
   if nullif(p->>'controle','')::date>current_date then raise exception 'Date de contrôle future interdite' using errcode='22023';end if;
   insert into asp_org.materiel_terrain(entreprise_id,agence_id,code,nom,genre,provenance,proprietaire,groupe,lieu,chantier,retour_proprietaire,controle,echeance,source_date)
   values(e,(p->>'agence_id')::uuid,upper(btrim(p->>'code')),btrim(p->>'nom'),btrim(p->>'genre'),p->>'provenance',coalesce(btrim(p->>'proprietaire'),''),coalesce(btrim(p->>'groupe'),''),btrim(p->>'lieu'),btrim(p->>'chantier'),nullif(p->>'retour_proprietaire','')::date,nullif(p->>'controle','')::date,nullif(p->>'echeance','')::date,coalesce(btrim(p->>'source_date'),'')) returning * into x;
   select * into x from asp_org.materiel_terrain where id=x.id;
 else
   select * into x from asp_org.materiel_terrain where id=(p->>'id')::uuid and entreprise_id=e for update;
   if not found or not asp_org.materiel_terrain_voir(x) then raise exception 'Matériel inaccessible' using errcode='42501';end if;
   if x.revision is distinct from (p->>'revision')::int or x.etat='archive' then raise exception 'Version obsolète ou fiche archivée' using errcode='40001';end if;
   g:=asp_org.materiel_terrain_gestion(x); a:=asp_org.materiel_terrain_agent(x) and x.detenteur is not distinct from u; avant:=to_jsonb(x);
   if action in ('transfert','retour_proprietaire','reception','archiver','reintegrer','controle') then
     if not g or v_note='' or exists(select 1 from asp_org.materiel_terrain_remise y where y.materiel_id=x.id and y.statut='attente') then raise exception 'Mouvement interdit' using errcode='42501';end if;
     if action in ('retour_proprietaire','archiver','reintegrer','reception') and exists(select 1 from asp_org.dapr_boitier db join asp_org.dapr_mission dm on dm.boitier_id=db.id where db.materiel_id=x.id and dm.statut not in ('cloture','annule')) then raise exception 'Mission DAPR à clôturer avant mouvement logistique' using errcode='22023';end if;
     if action='controle' then
       if nullif(p->>'controle','') is null or btrim(coalesce(p->>'source_date',''))='' or (p->>'controle')::date>current_date or (x.controle is not null and (p->>'controle')::date<x.controle) then raise exception 'Contrôle documenté requis' using errcode='22023';end if;
       update asp_org.materiel_terrain set controle=(p->>'controle')::date,echeance=nullif(p->>'echeance','')::date,source_date=btrim(p->>'source_date') where id=x.id;
     elsif x.detenteur is not null or exists(select 1 from asp_org.materiel_terrain_anomalie y where y.materiel_id=x.id and y.statut='ouverte') then raise exception 'Matériel confié ou anomalie ouverte' using errcode='22023';
     elsif action='transfert' and x.etat='stock' then
       update asp_org.materiel_terrain set lieu=btrim(p->>'lieu'),chantier=btrim(p->>'chantier') where id=x.id;
     elsif action='retour_proprietaire' and x.etat='stock' and x.provenance in ('location','pret') then
       update asp_org.materiel_terrain set etat='rendu',lieu=x.proprietaire,chantier='Hors parc' where id=x.id;
     elsif action='reception' and x.etat='rendu' then
       update asp_org.materiel_terrain set etat='stock',lieu=btrim(p->>'lieu'),chantier=btrim(p->>'chantier') where id=x.id;
     elsif action='archiver' and x.etat in ('stock','rendu') then update asp_org.materiel_terrain set etat='archive' where id=x.id;
     elsif action='reintegrer' and x.etat='anomalie' then
       update asp_org.materiel_terrain set etat='stock' where id=x.id;
     else raise exception 'État incompatible' using errcode='22023';end if;
   elsif action in ('remise','restitution') then
     if action='remise' then
       if not g or x.etat<>'stock' or x.detenteur is not null or exists(select 1 from asp_org.materiel_terrain_anomalie y where y.materiel_id=x.id and y.statut='ouverte') then raise exception 'Remise interdite' using errcode='42501';end if;
       select * into m from asp_org.membres where id=(p->>'membre_id')::uuid and entreprise_id=e and agence_id=x.agence_id and actif and role='agent' and user_id<>u;
     else
       if not a then raise exception 'Restitution interdite' using errcode='42501';end if;
       select * into m from asp_org.membres where entreprise_id=e and agence_id=x.agence_id and user_id=u and actif and role='agent';
     end if;
     if not found then raise exception 'Agent hors périmètre' using errcode='42501';end if;
     insert into asp_org.materiel_terrain_remise(materiel_id,type,agent_id,equipe_id,origine_revision,lieu,chantier,retour,note,constat,cree_par)
     values(x.id,action,m.user_id,m.equipe_id,x.revision+1,btrim(p->>'lieu'),btrim(p->>'chantier'),nullif(p->>'retour','')::date,v_note,p->>'constat',u) returning * into r;
   elsif action in ('confirmer','refuser','annuler') then
     select * into r from asp_org.materiel_terrain_remise where id=(p->>'remise_id')::uuid and materiel_id=x.id and statut='attente' for update;
     if not found then raise exception 'Demande introuvable' using errcode='22023';end if;
     if action='annuler' then if r.cree_par<>u or v_note='' then raise exception 'Annulation interdite' using errcode='42501';end if;
     elsif r.cree_par=u or not ((r.type='remise' and r.agent_id=u and asp_org.materiel_terrain_agent(x)) or (r.type='restitution' and g)) then raise exception 'Décision interdite' using errcode='42501';end if;
     if action='confirmer' then
       if r.origine_revision<>x.revision then raise exception 'Situation modifiée : refuser ou annuler la demande' using errcode='40001';end if;
       if r.type='remise' then
         if x.etat<>'stock' or exists(select 1 from asp_org.materiel_terrain_anomalie y where y.materiel_id=x.id and y.statut='ouverte') or not exists(select 1 from asp_org.membres where entreprise_id=e and agence_id=x.agence_id and equipe_id=r.equipe_id and user_id=r.agent_id and role='agent' and actif) then raise exception 'Remise impossible' using errcode='42501';end if;
         update asp_org.materiel_terrain set detenteur=r.agent_id,equipe_id=r.equipe_id,lieu=r.lieu,chantier=r.chantier,retour_agent=r.retour,etat=case when r.constat='ecart' then 'anomalie' else 'attribue' end where id=x.id;
       else
         if x.detenteur is distinct from r.agent_id then raise exception 'Détenteur modifié' using errcode='40001';end if;
         update asp_org.materiel_terrain set detenteur=null,equipe_id=null,retour_agent=null,lieu=r.lieu,chantier=r.chantier,etat=case when x.etat='anomalie' or r.constat='ecart' then 'anomalie' else 'stock' end where id=x.id;
       end if;
       if r.constat='ecart' then insert into asp_org.materiel_terrain_anomalie(materiel_id,cree_par,constat) values(x.id,r.cree_par,r.note);end if;
     elsif v_note='' then raise exception 'Motif obligatoire' using errcode='22023';end if;
     update asp_org.materiel_terrain_remise set statut=case action when 'confirmer' then 'confirmee' when 'refuser' then 'refusee' else 'annulee' end,decision_par=u,decision_le=now(),decision_note=v_note where id=r.id;
   elsif action='signaler' then
     if not(g or a) or x.etat='rendu' or v_note='' then raise exception 'Signalement interdit' using errcode='42501';end if;
     insert into asp_org.materiel_terrain_anomalie(materiel_id,cree_par,constat) values(x.id,u,v_note) returning * into z;
     update asp_org.materiel_terrain set etat='anomalie' where id=x.id;
   elsif action='cloturer_anomalie' then
     if not g or v_note='' or exists(select 1 from asp_org.materiel_terrain_remise y where y.materiel_id=x.id and y.statut='attente') then raise exception 'Clôture administrative interdite' using errcode='42501';end if;
     update asp_org.materiel_terrain_anomalie set statut='cloturee',traitement=v_note,cloture_par=u,cloture_le=now() where id=(p->>'anomalie_id')::uuid and materiel_id=x.id and statut='ouverte' returning * into z;
     if not found then raise exception 'Anomalie introuvable' using errcode='22023';end if;
   else raise exception 'Action inconnue' using errcode='22023';end if;
   update asp_org.materiel_terrain set revision=revision+1,maj_le=now() where id=x.id returning * into x;
 end if;
 insert into asp_org.materiel_terrain_journal(materiel_id,acteur_id,evenement,avant,apres,note) values(x.id,u,action,avant,to_jsonb(x),v_note);
 rep:=jsonb_build_object('id',x.id,'revision',x.revision,'remise_id',r.id,'anomalie_id',z.id);
 insert into asp_org.materiel_terrain_rejeu values(u,k,e,x.id,commande,rep,now());
 return rep;
end $$;

-- Projection de l'état administratif commun, sans détenteur ni détails privés.
create or replace function asp_org.dapr_lire(e uuid,j date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); enabled boolean:=asp_org.dapr_actif(e);
begin
 if u is null or j is null or not(asp_org.admin(e) or public.asp_est_super() or exists(select 1 from asp_org.membres m where m.user_id=u and m.entreprise_id=e and m.actif and m.role in ('agent','chef','exploitation'))) then raise exception 'Accès DAPR refusé' using errcode='42501';end if;
 return jsonb_build_object('entreprise_id',e,'actif',enabled,'autorise',coalesce((select autorise from asp_org.dapr_extensions where entreprise_id=e),false),
 'local_actif',coalesce((select actif from asp_org.dapr_extensions where entreprise_id=e),false),
 'admin',asp_org.admin(e),'plateforme',public.asp_est_super(),'telephone_verifie',asp_org.dapr_tel(),
 'agents',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'nom',m.nom,'user_id',m.user_id,'agence_id',m.agence_id,'equipe_id',m.equipe_id,
 'planning',(select d.chantier from asp_org.dossiers d where d.agent_id=m.user_id and d.entreprise_id=e and d.type='planning' and d.jour=j and d.statut='planifie' order by d.cree_le desc limit 1)) order by m.nom)
 from asp_org.membres m where enabled and m.entreprise_id=e and m.actif and m.role='agent' and
 (asp_org.droit(e,m.agence_id,m.equipe_id,'exploitation') or asp_org.droit(e,m.agence_id,m.equipe_id,'chef'))),'[]'::jsonb),
 'boitiers',coalesce((select jsonb_agg(to_jsonb(b)||jsonb_build_object('etat_registre',t.etat) order by b.numero) from asp_org.dapr_boitier b left join asp_org.materiel_terrain t on t.id=b.materiel_id and t.entreprise_id=b.entreprise_id and t.agence_id=b.agence_id where enabled and b.entreprise_id=e and
 (asp_org.droit(e,b.agence_id,null,'exploitation') or exists(select 1 from asp_org.membres m where m.user_id=u and m.entreprise_id=e and m.agence_id=b.agence_id and m.actif and m.role='chef'))),'[]'::jsonb),
 'missions',coalesce((select jsonb_agg(to_jsonb(v)||jsonb_build_object('numero',b.numero,'type_boitier',b.type,
 'rapports',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('photo',p.chemin) order by r.cree_le desc) from asp_org.dapr_rapport r join asp_org.dapr_photo p on p.id=r.photo_id where r.mission_id=v.id),'[]'::jsonb),
 'journal',coalesce((select jsonb_agg(to_jsonb(k)-'acteur_id' order by k.id) from asp_org.dapr_journal k where k.mission_id=v.id),'[]'::jsonb))
 order by v.chantier,v.groupe_dispatch,b.numero) from asp_org.dapr_mission v join asp_org.dapr_boitier b on b.id=v.boitier_id where v.entreprise_id=e and v.jour=j and asp_org.dapr_voir(v)),'[]'::jsonb));
end $$;

