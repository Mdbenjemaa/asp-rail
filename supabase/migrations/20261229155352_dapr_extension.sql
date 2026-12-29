-- Module logistique DAPR : comptes et équipes de l'espace professionnel existant.
-- Aucun calcul d'annonce, aucun pilotage des boîtiers, aucune validation de sécurité.
create table asp_org.dapr_extensions (
 entreprise_id uuid primary key references public.asp_entreprises(id) on delete restrict,
 autorise boolean not null default false, actif boolean not null default false
);
create table asp_org.dapr_boitier (
 id uuid primary key default gen_random_uuid(), entreprise_id uuid not null,
 agence_id uuid not null, numero text not null check(length(numero) between 2 and 40),
 type text not null check(length(type) between 1 and 80),
 etat text not null default 'reserve' check(etat in ('reserve','affecte','anomalie')),
 unique(entreprise_id,numero), unique(entreprise_id,agence_id,id),
 foreign key(entreprise_id,agence_id) references asp_org.agences(entreprise_id,id)
);
create table asp_org.dapr_mission (
 id uuid primary key default gen_random_uuid(), entreprise_id uuid not null, agence_id uuid not null,
 equipe_id uuid not null, agent_id uuid not null references auth.users(id), agent_nom text not null,
 boitier_id uuid not null, jour date not null, chantier text not null check(length(chantier) between 1 and 160),
 ligne text not null check(ligne ~ '^[0-9]{6}$'), voie text not null check(length(voie)<=80),
 pk_depart text not null check(length(pk_depart) between 1 and 60), pk_cible text not null check(length(pk_cible) between 1 and 60),
 mouvement text not null check(mouvement in ('installer','deplacer','recuperer','retirer')),
 groupe_dispatch text not null default '' check(length(groupe_dispatch)<=80),
 consigne text not null default '' check(length(consigne)<=1000),
 statut text not null default 'a_faire' check(statut in ('a_faire','en_cours','transmis','anomalie','a_corriger','controle','cloture','annule')),
 revision int not null default 1, cree_par uuid not null references auth.users(id), cree_le timestamptz not null default now(),
 controle_par uuid references auth.users(id), cloture_par uuid references auth.users(id),
 foreign key(entreprise_id,agence_id,equipe_id) references asp_org.equipes(entreprise_id,agence_id,id),
 foreign key(entreprise_id,agence_id,boitier_id) references asp_org.dapr_boitier(entreprise_id,agence_id,id),
 check(controle_par is null or controle_par<>agent_id),
 check(cloture_par is null or (cloture_par<>agent_id and cloture_par is distinct from controle_par))
);
create unique index dapr_mission_ouverte_idx on asp_org.dapr_mission(boitier_id,jour) where statut not in ('cloture','annule');
create index dapr_mission_scope_idx on asp_org.dapr_mission(entreprise_id,agence_id,equipe_id,jour desc);
create index dapr_mission_agent_idx on asp_org.dapr_mission(agent_id,jour desc);
create table asp_org.dapr_photo (
 id uuid primary key default gen_random_uuid(), mission_id uuid not null references asp_org.dapr_mission(id),
 agent_id uuid not null references auth.users(id), revision int not null, chemin text not null unique,
 cree_le timestamptz not null default now(), utilise boolean not null default false
);
create table asp_org.dapr_rapport (
 id uuid primary key default gen_random_uuid(), mission_id uuid not null references asp_org.dapr_mission(id),
 agent_id uuid not null references auth.users(id), revision int not null, photo_id uuid not null unique references asp_org.dapr_photo(id),
 pk_constate text not null check(length(pk_constate) between 1 and 60),
 latitude numeric check(latitude between -90 and 90), longitude numeric check(longitude between -180 and 180),
 precision_m numeric check(precision_m between 0 and 100000), gps_le timestamptz,
 anomalie boolean not null, note text not null check(length(note)<=1500), cree_le timestamptz not null default now(),
 check((latitude is null and longitude is null and precision_m is null and gps_le is null) or
       (latitude is not null and longitude is not null and precision_m is not null and gps_le is not null)),
 check(not anomalie or length(btrim(note))>0)
);
create index dapr_rapport_mission_idx on asp_org.dapr_rapport(mission_id,cree_le desc);
create table asp_org.dapr_journal (
 id bigint generated always as identity primary key, mission_id uuid not null references asp_org.dapr_mission(id),
 acteur_id uuid not null references auth.users(id), action text not null, note text not null default '',
 revision int not null, instant timestamptz not null default now()
);
create index dapr_journal_mission_idx on asp_org.dapr_journal(mission_id,id);
alter table asp_org.dapr_extensions enable row level security;
alter table asp_org.dapr_boitier enable row level security;
alter table asp_org.dapr_mission enable row level security;
alter table asp_org.dapr_photo enable row level security;
alter table asp_org.dapr_rapport enable row level security;
alter table asp_org.dapr_journal enable row level security;
revoke all on asp_org.dapr_extensions,asp_org.dapr_boitier,asp_org.dapr_mission,asp_org.dapr_photo,asp_org.dapr_rapport,asp_org.dapr_journal from public,anon,authenticated;
revoke all on sequence asp_org.dapr_journal_id_seq from public,anon,authenticated;
create function asp_org.dapr_actif(e uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select actif and autorise from asp_org.dapr_extensions where entreprise_id=e),false)
$$;
create function asp_org.dapr_tel() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users where id=asp_org.identite() and phone is not null and phone<>'' and phone_confirmed_at is not null)
$$;
create function asp_org.dapr_agent(v asp_org.dapr_mission) returns boolean language sql stable security definer set search_path='' as $$
 select v.agent_id=asp_org.identite() and asp_org.dapr_tel() and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'agent')
$$;
create function asp_org.dapr_voir(v asp_org.dapr_mission) returns boolean language sql stable security definer set search_path='' as $$
 select asp_org.dapr_actif(v.entreprise_id) and (asp_org.dapr_agent(v) or asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef') or asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation'))
$$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('asp-dapr-photos','asp-dapr-photos',false,2097152,array['image/jpeg']);
create function asp_org.dapr_photo_ecrire(n text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from asp_org.dapr_photo p join asp_org.dapr_mission v on v.id=p.mission_id
 where p.chemin=n and not p.utilise and p.agent_id=asp_org.identite() and p.revision=v.revision
 and p.cree_le>now()-interval '30 minutes' and v.statut in ('a_faire','en_cours','a_corriger') and asp_org.dapr_voir(v) and asp_org.dapr_agent(v))
$$;
create function asp_org.dapr_photo_lire(n text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from asp_org.dapr_photo p join asp_org.dapr_mission v on v.id=p.mission_id where p.chemin=n and p.utilise and asp_org.dapr_voir(v))
$$;
create policy asp_dapr_upload on storage.objects for insert to authenticated with check(bucket_id='asp-dapr-photos' and asp_org.dapr_photo_ecrire(name));
create policy asp_dapr_read on storage.objects for select to authenticated using(bucket_id='asp-dapr-photos' and asp_org.dapr_photo_lire(name));

create function asp_org.dapr_lire(e uuid,j date) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 'boitiers',coalesce((select jsonb_agg(to_jsonb(b) order by b.numero) from asp_org.dapr_boitier b where enabled and b.entreprise_id=e and
 (asp_org.droit(e,b.agence_id,null,'exploitation') or exists(select 1 from asp_org.membres m where m.user_id=u and m.entreprise_id=e and m.agence_id=b.agence_id and m.actif and m.role='chef'))),'[]'::jsonb),
 'missions',coalesce((select jsonb_agg(to_jsonb(v)||jsonb_build_object('numero',b.numero,'type_boitier',b.type,
 'rapports',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('photo',p.chemin) order by r.cree_le desc) from asp_org.dapr_rapport r join asp_org.dapr_photo p on p.id=r.photo_id where r.mission_id=v.id),'[]'::jsonb),
 'journal',coalesce((select jsonb_agg(to_jsonb(k)-'acteur_id' order by k.id) from asp_org.dapr_journal k where k.mission_id=v.id),'[]'::jsonb))
 order by v.chantier,v.groupe_dispatch,b.numero) from asp_org.dapr_mission v join asp_org.dapr_boitier b on b.id=v.boitier_id where v.entreprise_id=e and v.jour=j and asp_org.dapr_voir(v)),'[]'::jsonb));
end $$;

create function asp_org.dapr_action(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
   insert into asp_org.dapr_boitier(entreprise_id,agence_id,numero,type) values(e,a,upper(btrim(p->>'numero')),btrim(p->>'type')) returning id into i;
   return jsonb_build_object('id',i);
 elsif action='affecter' then
   if not asp_org.dapr_actif(e) or jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 50 then raise exception 'Lot DAPR invalide ou accès refusé' using errcode='42501';end if;
   for item in select value from jsonb_array_elements(p->'items') loop
     select * into m from asp_org.membres where id=(item->>'membre_id')::uuid and entreprise_id=e and actif and role='agent';
     if not found or not (asp_org.droit(e,m.agence_id,m.equipe_id,'exploitation') or asp_org.droit(e,m.agence_id,m.equipe_id,'chef')) then raise exception 'Agent hors périmètre' using errcode='42501';end if;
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

revoke all on function asp_org.dapr_actif(uuid),asp_org.dapr_tel(),asp_org.dapr_agent(asp_org.dapr_mission),asp_org.dapr_voir(asp_org.dapr_mission),asp_org.dapr_photo_ecrire(text),asp_org.dapr_photo_lire(text),asp_org.dapr_lire(uuid,date),asp_org.dapr_action(text,jsonb) from public,anon,authenticated;
grant execute on function asp_org.dapr_photo_ecrire(text),asp_org.dapr_photo_lire(text),asp_org.dapr_lire(uuid,date),asp_org.dapr_action(text,jsonb) to authenticated;
create function public.asp_org_dapr(entreprise uuid,jour date) returns jsonb language sql stable security invoker set search_path='' as $$select asp_org.dapr_lire(entreprise,jour)$$;
create function public.asp_org_dapr_action(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select asp_org.dapr_action(action,p)$$;
revoke all on function public.asp_org_dapr(uuid,date),public.asp_org_dapr_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.asp_org_dapr(uuid,date),public.asp_org_dapr_action(text,jsonb) to authenticated;
