-- Module logistique matériel terrain, isolé des anciennes fiches à codes.
-- Journal transactionnel ; aucune validation d'aptitude à la sécurité.
create table asp_org.materiel_terrain (
 id uuid primary key default gen_random_uuid(),
 entreprise_id uuid not null, agence_id uuid not null,
 code text not null check(code ~ '^[A-Z0-9][A-Z0-9._/-]{1,39}$'),
 nom text not null check(length(btrim(nom)) between 1 and 120),
 genre text not null check(length(btrim(genre)) between 1 and 80),
 provenance text not null check(provenance in ('propriete','location','pret')),
 proprietaire text not null default '' check(length(proprietaire)<=120),
 groupe text not null default '' check(length(groupe)<=120),
 lieu text not null check(length(btrim(lieu)) between 1 and 160),
 chantier text not null check(length(btrim(chantier)) between 1 and 160),
 etat text not null default 'stock' check(etat in ('stock','attribue','anomalie','rendu','archive')),
 detenteur uuid references auth.users(id), equipe_id uuid,
 retour_proprietaire date, retour_agent date, controle date, echeance date,
 source_date text not null default '' check(length(source_date)<=160),
 revision int not null default 1,
 cree_le timestamptz not null default now(), maj_le timestamptz not null default now(),
 check(provenance='propriete' or length(btrim(proprietaire))>0),
 check(echeance is null or controle is null or echeance>=controle),
 check((controle is null and echeance is null) or length(btrim(source_date))>0),
 check((detenteur is null)=(equipe_id is null)),
 check(etat not in ('stock','rendu','archive') or detenteur is null),
 check(etat<>'attribue' or detenteur is not null),
 unique(entreprise_id,code),
 foreign key(entreprise_id,agence_id) references asp_org.agences(entreprise_id,id),
 foreign key(entreprise_id,agence_id,equipe_id) references asp_org.equipes(entreprise_id,agence_id,id)
);
create index materiel_terrain_scope on asp_org.materiel_terrain(entreprise_id,agence_id,etat);
create index materiel_terrain_detenteur on asp_org.materiel_terrain(detenteur) where detenteur is not null;
create table asp_org.materiel_terrain_remise (
 id uuid primary key default gen_random_uuid(), materiel_id uuid not null references asp_org.materiel_terrain(id),
 type text not null check(type in ('remise','restitution')), agent_id uuid not null references auth.users(id),
 equipe_id uuid not null, origine_revision int not null,
 lieu text not null check(length(btrim(lieu)) between 1 and 160),
 chantier text not null check(length(btrim(chantier)) between 1 and 160),
 retour date, note text not null check(length(btrim(note)) between 1 and 600),
 constat text not null check(constat in ('non_controle','normal_declare','ecart')),
 statut text not null default 'attente' check(statut in ('attente','confirmee','refusee','annulee')),
 cree_par uuid not null references auth.users(id), cree_le timestamptz not null default now(),
 decision_par uuid references auth.users(id), decision_le timestamptz, decision_note text not null default '',
 check((statut='attente')=(decision_par is null and decision_le is null)),
 check(statut='attente' or (decision_par is not null and decision_le is not null)),
 check(statut<>'confirmee' or decision_par<>cree_par)
);
create unique index materiel_terrain_attente on asp_org.materiel_terrain_remise(materiel_id) where statut='attente';
create index materiel_terrain_remise_agent on asp_org.materiel_terrain_remise(agent_id,cree_le desc);
create table asp_org.materiel_terrain_anomalie (
 id uuid primary key default gen_random_uuid(), materiel_id uuid not null references asp_org.materiel_terrain(id),
 cree_par uuid not null references auth.users(id), cree_le timestamptz not null default now(),
 constat text not null check(length(btrim(constat)) between 1 and 1000),
 statut text not null default 'ouverte' check(statut in ('ouverte','cloturee')),
 traitement text, cloture_par uuid references auth.users(id), cloture_le timestamptz
);
create index materiel_terrain_anomalie_idx on asp_org.materiel_terrain_anomalie(materiel_id,statut);
create table asp_org.materiel_terrain_journal (
 id bigint generated always as identity primary key,
 materiel_id uuid not null references asp_org.materiel_terrain(id),
 acteur_id uuid not null references auth.users(id), evenement text not null,
 avant jsonb, apres jsonb not null, note text not null default '',
 instant timestamptz not null default now()
);
create index materiel_terrain_journal_idx on asp_org.materiel_terrain_journal(materiel_id,id desc);
create table asp_org.materiel_terrain_rejeu (
 acteur_id uuid not null references auth.users(id), requete_id uuid not null,
 entreprise_id uuid not null references public.asp_entreprises(id),
 materiel_id uuid not null references asp_org.materiel_terrain(id),
 commande jsonb not null, reponse jsonb not null, cree_le timestamptz not null default now(),
 primary key(acteur_id,requete_id)
);
alter table asp_org.materiel_terrain enable row level security;
alter table asp_org.materiel_terrain_remise enable row level security;
alter table asp_org.materiel_terrain_anomalie enable row level security;
alter table asp_org.materiel_terrain_journal enable row level security;
alter table asp_org.materiel_terrain_rejeu enable row level security;
revoke all on asp_org.materiel_terrain,asp_org.materiel_terrain_remise,asp_org.materiel_terrain_anomalie,asp_org.materiel_terrain_journal,asp_org.materiel_terrain_rejeu from public,anon,authenticated;
revoke all on sequence asp_org.materiel_terrain_journal_id_seq from public,anon,authenticated;

create function asp_org.materiel_terrain_gestion(x asp_org.materiel_terrain) returns boolean language sql stable security definer set search_path='' as $$
 select asp_org.module_actif(x.entreprise_id,'materiel') and asp_org.droit(x.entreprise_id,x.agence_id,null,'exploitation')
$$;
create function asp_org.materiel_terrain_agent(x asp_org.materiel_terrain) returns boolean language sql stable security definer set search_path='' as $$
 select asp_org.module_actif(x.entreprise_id,'materiel') and exists(select 1 from asp_org.membres m where m.user_id=asp_org.identite() and m.entreprise_id=x.entreprise_id and m.agence_id=x.agence_id and m.role='agent' and m.actif)
$$;
create function asp_org.materiel_terrain_voir(x asp_org.materiel_terrain) returns boolean language sql stable security definer set search_path='' as $$
 select asp_org.materiel_terrain_gestion(x) or (asp_org.materiel_terrain_agent(x) and (x.detenteur=asp_org.identite() or exists(select 1 from asp_org.materiel_terrain_remise r where r.materiel_id=x.id and r.agent_id=asp_org.identite() and r.statut='attente')))
$$;
create function asp_org.materiel_terrain_lire(e uuid, attendu uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=asp_org.identite();
begin
 if u is null or u is distinct from attendu or not asp_org.module_actif(e,'materiel') or not exists(select 1 from asp_org.membres m where m.entreprise_id=e and m.user_id=u and m.actif and m.role in ('agent','exploitation')) then raise exception 'Accès matériel refusé' using errcode='42501';end if;
 return jsonb_build_object(
 'materiels',coalesce((select jsonb_agg(case when asp_org.materiel_terrain_gestion(x) then to_jsonb(x) else to_jsonb(x)-'proprietaire'-'groupe'-'retour_proprietaire'-'source_date' end order by x.code) from asp_org.materiel_terrain x where x.entreprise_id=e and asp_org.materiel_terrain_voir(x)),'[]'::jsonb),
 'remises',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('code',x.code,'nom',x.nom) order by r.cree_le desc) from asp_org.materiel_terrain_remise r join asp_org.materiel_terrain x on x.id=r.materiel_id where x.entreprise_id=e and (asp_org.materiel_terrain_gestion(x) or (asp_org.materiel_terrain_agent(x) and r.agent_id=u))),'[]'::jsonb),
 'anomalies',coalesce((select jsonb_agg(to_jsonb(z)||jsonb_build_object('code',x.code) order by z.cree_le desc) from asp_org.materiel_terrain_anomalie z join asp_org.materiel_terrain x on x.id=z.materiel_id where x.entreprise_id=e and (asp_org.materiel_terrain_gestion(x) or (asp_org.materiel_terrain_agent(x) and z.cree_par=u))),'[]'::jsonb),
 'journal',coalesce((select jsonb_agg(to_jsonb(j) order by j.id desc) from asp_org.materiel_terrain_journal j join asp_org.materiel_terrain x on x.id=j.materiel_id where x.entreprise_id=e and asp_org.materiel_terrain_gestion(x)),'[]'::jsonb));
end $$;
create function asp_org.materiel_terrain_action(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); e uuid:=(p->>'entreprise_id')::uuid; k uuid:=(p->>'requete_id')::uuid;
 x asp_org.materiel_terrain%rowtype; r asp_org.materiel_terrain_remise%rowtype; z asp_org.materiel_terrain_anomalie%rowtype; m asp_org.membres%rowtype; old asp_org.materiel_terrain_rejeu%rowtype;
 avant jsonb; rep jsonb; commande jsonb:=jsonb_build_object('action',action,'payload',p); v_note text:=coalesce(btrim(p->>'note'),''); g boolean; a boolean;
begin
 if u is null or e is null or k is null or (p->>'acteur_attendu')::uuid is distinct from u or not asp_org.module_actif(e,'materiel') or jsonb_typeof(p) is distinct from 'object' or length(p::text)>10000 then raise exception 'Accès ou commande invalide' using errcode='42501';end if;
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
 else
   select * into x from asp_org.materiel_terrain where id=(p->>'id')::uuid and entreprise_id=e for update;
   if not found or not asp_org.materiel_terrain_voir(x) then raise exception 'Matériel inaccessible' using errcode='42501';end if;
   if x.revision is distinct from (p->>'revision')::int or x.etat='archive' then raise exception 'Version obsolète ou fiche archivée' using errcode='40001';end if;
   g:=asp_org.materiel_terrain_gestion(x); a:=asp_org.materiel_terrain_agent(x) and x.detenteur is not distinct from u; avant:=to_jsonb(x);
   if action in ('transfert','retour_proprietaire','reception','archiver','reintegrer','controle') then
     if not g or v_note='' or exists(select 1 from asp_org.materiel_terrain_remise y where y.materiel_id=x.id and y.statut='attente') then raise exception 'Mouvement interdit' using errcode='42501';end if;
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
     elsif action='reintegrer' and x.etat='anomalie' then update asp_org.materiel_terrain set etat='stock' where id=x.id;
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
revoke all on function asp_org.materiel_terrain_gestion(asp_org.materiel_terrain),asp_org.materiel_terrain_agent(asp_org.materiel_terrain),asp_org.materiel_terrain_voir(asp_org.materiel_terrain),asp_org.materiel_terrain_lire(uuid,uuid),asp_org.materiel_terrain_action(text,jsonb) from public,anon,authenticated;
grant execute on function asp_org.materiel_terrain_lire(uuid,uuid),asp_org.materiel_terrain_action(text,jsonb) to authenticated;
create function public.asp_org_materiel_terrain(entreprise uuid, acteur_attendu uuid) returns jsonb language sql stable security invoker set search_path='' as $$select asp_org.materiel_terrain_lire(entreprise,acteur_attendu)$$;
create function public.asp_org_materiel_terrain_action(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select asp_org.materiel_terrain_action(action,p)$$;
revoke all on function public.asp_org_materiel_terrain(uuid,uuid),public.asp_org_materiel_terrain_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.asp_org_materiel_terrain(uuid,uuid),public.asp_org_materiel_terrain_action(text,jsonb) to authenticated;
