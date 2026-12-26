-- Modules métiers nominatifs : extension additive de la PR #11.
-- Les visas sont administratifs, jamais une autorisation ferroviaire.
-- Schéma non exposé, tables fermées, RPC invoker et contrôles privés.
create table asp_org.modules_metiers (
 entreprise_id uuid not null references public.asp_entreprises(id) on delete restrict,
 module text not null check(module in ('rapport','planning','heures','incident','habilitation','materiel')),
 actif boolean not null default true,
 autorise boolean not null default true,
 primary key(entreprise_id,module)
);
create table asp_org.liens_terrain (
 code_id uuid primary key references public.asp_codes(id) on delete restrict,
 entreprise_id uuid not null references public.asp_entreprises(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete restrict,
 lie_le timestamptz not null default now(),
 lie_par uuid not null references auth.users(id) on delete restrict,
 actif boolean not null default true
);
create index asp_org_liens_user_idx on asp_org.liens_terrain(entreprise_id,user_id) where actif;
create table asp_org.dossiers (
 id uuid primary key default gen_random_uuid(),
 entreprise_id uuid not null,
 agence_id uuid not null,
 equipe_id uuid not null,
 agent_id uuid not null references auth.users(id) on delete restrict,
 agent_nom text not null,
 type text not null check(type in ('rapport','planning','heures','incident','habilitation','materiel')),
 titre text not null check(length(btrim(titre)) between 1 and 160),
 chantier text not null default '' check(length(chantier)<=160),
 jour date not null,
 donnees jsonb not null default '{}' check(jsonb_typeof(donnees)='object' and octet_length(donnees::text)<=10000),
 archive_id uuid unique references public.asp_archives(id) on delete restrict,
 statut text not null check(statut in ('brouillon','soumis','a_corriger','controle','valide','transmis','planifie','annule','en_traitement','traite')),
 revision integer not null default 1,
 controle_par uuid references auth.users(id) on delete restrict,
 valide_par uuid references auth.users(id) on delete restrict,
 cree_par uuid references auth.users(id) on delete restrict,
 cree_le timestamptz not null default now(),
 maj_le timestamptz not null default now(),
 foreign key(entreprise_id,agence_id,equipe_id) references asp_org.equipes(entreprise_id,agence_id,id) on delete restrict,
 check((type='rapport')=(archive_id is not null)),
 check(controle_par is null or controle_par<>agent_id),
 check(valide_par is null or (valide_par<>agent_id and valide_par is distinct from controle_par))
);
create index asp_org_dossiers_scope_idx on asp_org.dossiers(entreprise_id,agence_id,equipe_id,type,statut,jour desc);
create index asp_org_dossiers_agent_idx on asp_org.dossiers(agent_id,jour desc);
create table asp_org.dossiers_journal (
 id bigint generated always as identity primary key,
 dossier_id uuid not null references asp_org.dossiers(id) on delete restrict,
 acteur_id uuid references auth.users(id) on delete restrict,
 acteur_nom text not null,
 action text not null,
 commentaire text not null default '',
 revision int not null,
 instant timestamptz not null default now(),
 instantane jsonb not null
);
create index asp_org_dossiers_journal_idx on asp_org.dossiers_journal(dossier_id,id);
create table asp_org.pieces (
 id uuid primary key default gen_random_uuid(),
 dossier_id uuid not null references asp_org.dossiers(id) on delete restrict,
 auteur uuid not null references auth.users(id) on delete restrict,
 nom text not null check(length(nom) between 1 and 160),
 mime text not null check(mime in ('application/pdf','image/jpeg','image/png')),
 chemin text not null unique,
 etat text not null default 'reserve' check(etat in ('reserve','prete')),
 cree_le timestamptz not null default now()
);
create index asp_org_pieces_dossier_idx on asp_org.pieces(dossier_id);
alter table asp_org.modules_metiers enable row level security;
alter table asp_org.liens_terrain enable row level security;
alter table asp_org.dossiers enable row level security;
alter table asp_org.dossiers_journal enable row level security;
alter table asp_org.pieces enable row level security;
revoke all on asp_org.modules_metiers,asp_org.liens_terrain,asp_org.dossiers,asp_org.dossiers_journal,asp_org.pieces from public,anon,authenticated;
revoke all on all sequences in schema asp_org from public,anon,authenticated;

create function asp_org.module_actif(e uuid,m text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select actif and autorise from asp_org.modules_metiers where entreprise_id=e and module=m),true)
$$;
create function asp_org.agent_entreprise(e uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from asp_org.membres m where m.user_id=asp_org.identite() and m.actif and m.entreprise_id=e and m.role='agent')
$$;
create function asp_org.voir_dossier(v asp_org.dossiers) returns boolean language sql stable security definer set search_path='' as $$
 select (v.agent_id=asp_org.identite() and asp_org.agent_entreprise(v.entreprise_id))
 or (v.statut<>'brouillon' and v.type in ('rapport','planning','heures','incident','materiel')
     and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef'))
 or (v.statut<>'brouillon' and (v.type in ('planning','incident') or (v.type in ('rapport','heures','materiel') and v.statut in ('controle','valide','transmis')))
     and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation'))
 or (v.statut<>'brouillon' and v.type in ('incident','habilitation') and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'qse'))
 or (v.type='heures' and v.statut in ('valide','transmis') and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'paie'))
$$;

-- Documents liés à un dossier, et uniquement ceux-ci. Les archives signées sont inchangées.
create function asp_org.archive_lisible(p_chemin text) returns boolean language sql stable security definer set search_path='' as $$
 select asp_org.identite() is not null and exists(select 1 from asp_org.dossiers d join public.asp_archives a on a.id=d.archive_id
    where a.chemin=p_chemin and asp_org.voir_dossier(d))
$$;
create function asp_org.archive_retenue(p_chemin text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from asp_org.dossiers d join public.asp_archives a on a.id=d.archive_id where a.chemin=p_chemin)
$$;
create policy asp_org_archive_lire on storage.objects for select to authenticated using (bucket_id='asp-archives' and asp_org.archive_lisible(name));
create policy asp_org_archive_verrou on storage.objects as restrictive for delete to authenticated
 using (bucket_id<>'asp-archives' or not asp_org.archive_retenue(name));

-- Justificatifs privés, sans URL publique. Seul l'auteur peut déposer dans son brouillon/correction.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('asp-org-pieces','asp-org-pieces',false,10485760,array['application/pdf','image/jpeg','image/png']);
create function asp_org.piece_ecrire(p_chemin text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from asp_org.pieces p join asp_org.dossiers d on d.id=p.dossier_id
 where p.chemin=p_chemin and p.etat='reserve' and p.auteur=asp_org.identite() and d.agent_id=p.auteur
 and d.statut in ('brouillon','a_corriger') and asp_org.droit(d.entreprise_id,d.agence_id,d.equipe_id,'agent'))
$$;
create function asp_org.piece_lire(p_chemin text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from asp_org.pieces p join asp_org.dossiers d on d.id=p.dossier_id
 where p.chemin=p_chemin and p.etat='prete' and asp_org.voir_dossier(d))
$$;
create policy asp_org_pieces_insert on storage.objects for insert to authenticated with check(bucket_id='asp-org-pieces' and asp_org.piece_ecrire(name));
create policy asp_org_pieces_select on storage.objects for select to authenticated using(bucket_id='asp-org-pieces' and asp_org.piece_lire(name));

create function asp_org.journaliser(v asp_org.dossiers,a text,c text,u uuid) returns void language sql security definer set search_path='' as $$
 insert into asp_org.dossiers_journal(dossier_id,acteur_id,acteur_nom,action,commentaire,revision,instantane)
 values(v.id,u,coalesce((select m.nom from asp_org.membres m where m.user_id=u and m.entreprise_id=v.entreprise_id order by m.actif desc,m.role limit 1),
 case when u is null then 'Clôture terrain' else 'Administration' end),a,c,v.revision,to_jsonb(v))
$$;

-- Association explicite au code terrain. Une association ne peut jamais être transférée à une autre personne.
create function asp_org.config_metiers(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); e uuid:=(p->>'entreprise_id')::uuid; t text:=p->>'module'; i uuid; m asp_org.membres%rowtype;
 c public.asp_codes%rowtype; a public.asp_archives%rowtype; v asp_org.dossiers%rowtype;
begin
 if u is null then raise exception 'Connexion requise' using errcode='42501';end if;
 if action in ('module','entitlement') then
   if (action='entitlement' and not public.asp_est_super()) or (action='module' and not asp_org.admin(e)) then raise exception 'Accès refusé' using errcode='42501'; end if;
   if p->>'actif' not in ('true','false') or t is null then raise exception 'Module invalide' using errcode='22023';end if;
   if action='module' then
     insert into asp_org.modules_metiers(entreprise_id,module,actif) values(e,t,(p->>'actif')::boolean)
       on conflict(entreprise_id,module) do update set actif=excluded.actif;
   else
     insert into asp_org.modules_metiers(entreprise_id,module,autorise) values(e,t,(p->>'actif')::boolean)
       on conflict(entreprise_id,module) do update set autorise=excluded.autorise;
   end if;
   i:=e;
 elsif action in ('lier','revoquer_lien') then
   if not asp_org.admin(e) then raise exception 'Accès refusé' using errcode='42501';end if;
   i:=(p->>'code_id')::uuid;
   if action='lier' then
     select * into m from asp_org.membres where id=(p->>'membre_id')::uuid and entreprise_id=e and actif and role='agent';
     if not found then raise exception 'Agent nominatif introuvable' using errcode='42501';end if;
     select * into c from public.asp_codes where id=i and entreprise_id=e and not demo and coupe_le is null and (expire_le is null or expire_le>now());
     if not found then raise exception 'Code terrain non admissible' using errcode='42501';end if;
     if exists(select 1 from asp_org.liens_terrain l where l.code_id=i and l.user_id<>m.user_id) then raise exception 'Code déjà rattaché à une autre personne' using errcode='42501';end if;
     insert into asp_org.liens_terrain(code_id,entreprise_id,user_id,lie_par) values(i,e,m.user_id,u)
       on conflict(code_id) do update set actif=true,lie_le=now(),lie_par=u where asp_org.liens_terrain.user_id=excluded.user_id;
     if not found then raise exception 'Rattachement refusé' using errcode='42501';end if;
   else
     update asp_org.liens_terrain set actif=false where code_id=i and entreprise_id=e;
     if not found then raise exception 'Lien introuvable' using errcode='42501';end if;
   end if;
 elsif action='importer_rapport' then
   if not asp_org.admin(e) or p->>'confirme' is distinct from 'true' then raise exception 'Vérification nominative requise' using errcode='42501';end if;
   select * into a from public.asp_archives where id=(p->>'archive_id')::uuid and entreprise_id=e;
   if not found or not asp_org.module_actif(e,'rapport') then raise exception 'Rapport inaccessible' using errcode='42501';end if;
   select mm.* into m from asp_org.membres mm join asp_org.liens_terrain l on l.entreprise_id=mm.entreprise_id and l.user_id=mm.user_id
      where l.code_id=a.code_id and l.actif and mm.actif and mm.role='agent' and mm.entreprise_id=e;
   if not found then raise exception 'Rattacher un code nominatif avant import' using errcode='22023';end if;
   insert into asp_org.dossiers(entreprise_id,agence_id,equipe_id,agent_id,agent_nom,type,titre,jour,donnees,archive_id,statut,cree_par)
    values(e,m.agence_id,m.equipe_id,m.user_id,m.nom,'rapport',a.titre,coalesce(a.date_mission,a.cloture_le::date),jsonb_build_object('mission',a.type,'source','archive vérifiée'),a.id,'soumis',u)
    returning * into v;
   i:=v.id;perform asp_org.journaliser(v,'importer_rapport','Auteur vérifié par l’administration.',u);
 else raise exception 'Action inconnue' using errcode='22023';end if;
 insert into asp_org.organisation_journal(entreprise_id,acteur_id,action,cible,detail)
 values(e,u,action,i,jsonb_build_object('module',t,'actif',p->>'actif','code_id',p->>'code_id','membre_id',p->>'membre_id','archive_id',p->>'archive_id'));
 return jsonb_build_object('id',i);
end $$;

-- Nourrir automatiquement le circuit uniquement pour les archives reçues après rattachement actif.
create function asp_org.rapport_archive() returns trigger language plpgsql security definer set search_path='' as $$
declare m asp_org.membres%rowtype; v asp_org.dossiers%rowtype;
begin
 if not asp_org.module_actif(new.entreprise_id,'rapport') then return new;end if;
 select mm.* into m from asp_org.membres mm join asp_org.liens_terrain l on l.entreprise_id=mm.entreprise_id and l.user_id=mm.user_id
   where l.code_id=new.code_id and l.actif and new.recu_le>=l.lie_le and mm.actif and mm.role='agent' and mm.entreprise_id=new.entreprise_id;
 if found then
   insert into asp_org.dossiers(entreprise_id,agence_id,equipe_id,agent_id,agent_nom,type,titre,jour,donnees,archive_id,statut)
     values(new.entreprise_id,m.agence_id,m.equipe_id,m.user_id,m.nom,'rapport',new.titre,coalesce(new.date_mission,new.cloture_le::date),
       jsonb_build_object('mission',new.type,'source','clôture terrain'),new.id,'soumis') on conflict(archive_id) do nothing returning * into v;
   if found then perform asp_org.journaliser(v,'rapport_recu','PDF de clôture original, en attente de contrôle administratif.',null);end if;
 end if;
 return new;
exception when others then
 -- L'archive terrain reste prioritaire ; le rapport non lié sera visible dans la file d'import admin.
 raise warning 'ASP Rail : rapport de clôture à rattacher manuellement';return new;
end $$;
create trigger asp_org_archive_recue after insert on public.asp_archives for each row execute function asp_org.rapport_archive();

-- Champs normalisés côté serveur. Les heures sont calculées sur les instants déclarés et la pause.
create function asp_org.normaliser(t text,p jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare b timestamptz; f timestamptz; pause integer; duree integer; choix text; lib text; date_fin date;
begin
 case t
 when 'planning','heures' then
  b:=(p->>'debut')::timestamptz;f:=(p->>'fin')::timestamptz;
  pause:=case when t='heures' then coalesce((p->>'pause_min')::integer,0) else 0 end;
  if b is null or f is null or f<=b or f>b+interval '24 hours' or pause<0 then raise exception 'Horaires invalides' using errcode='22023';end if;
  duree:=floor(extract(epoch from f-b)/60)::int-pause;
  if duree<=0 then raise exception 'Durée nette invalide' using errcode='22023';end if;
  choix:=coalesce(p->>'mission','autre');
  if choix not in ('asp','pn','lam','s9','rso','chaine','autre') then raise exception 'Mission invalide' using errcode='22023';end if;
  return jsonb_build_object('debut',b,'fin',f,'pause_min',pause,'minutes',duree,'mission',choix,'note',left(coalesce(p->>'note',''),500));
 when 'incident' then
  choix:=p->>'gravite';lib:=btrim(p->>'description');
  if choix is null or choix not in ('information','anomalie','danger') or lib is null or length(lib) not between 1 and 2000 then raise exception 'Signalement incomplet' using errcode='22023';end if;
  return jsonb_build_object('gravite',choix,'description',lib);
 when 'habilitation' then
  lib:=btrim(p->>'qualification');date_fin:=(p->>'validite')::date;
  if lib is null or length(lib) not between 1 and 120 or date_fin is null then raise exception 'Qualification et échéance requises' using errcode='22023';end if;
  return jsonb_build_object('qualification',lib,'validite',date_fin,'organisme',left(coalesce(p->>'organisme',''),160));
 when 'materiel' then
  choix:=p->>'demande';lib:=btrim(p->>'article');
  if choix is null or choix not in ('attribution','retour','anomalie') or lib is null or length(lib) not between 1 and 160 then raise exception 'Demande matériel incomplète' using errcode='22023';end if;
  return jsonb_build_object('demande',choix,'article',lib,'note',left(coalesce(p->>'note',''),500));
 else raise exception 'Type non saisissable' using errcode='22023';end case;
end $$;

-- Une machine d'états commune, avec transitions différentes selon le type et le périmètre.
create function asp_org.metier_action(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite();v asp_org.dossiers%rowtype;m asp_org.membres%rowtype;
 i uuid:=(p->>'id')::uuid;t text:=p->>'type';co text:=coalesce(btrim(p->>'commentaire'),'');d jsonb; e uuid; a uuid; q uuid;
begin
 if u is null then raise exception 'Connexion nominative requise' using errcode='42501';end if;
 if length(co)>1000 then raise exception 'Commentaire trop long' using errcode='22023';end if;
 if action='creer' then
   select * into m from asp_org.membres where id=(p->>'membre_id')::uuid and actif and role='agent';
   if not found then raise exception 'Affectation requise' using errcode='42501';end if;
   if t='planning' then
     if not asp_org.droit(m.entreprise_id,m.agence_id,m.equipe_id,'exploitation') then raise exception 'Planification interdite' using errcode='42501';end if;
   elsif m.user_id<>u or t is null or t not in ('heures','incident','habilitation','materiel') then raise exception 'Création interdite' using errcode='42501';end if;
   if not asp_org.module_actif(m.entreprise_id,t) then raise exception 'Module désactivé' using errcode='42501';end if;
   d:=asp_org.normaliser(t,p);
   insert into asp_org.dossiers(id,entreprise_id,agence_id,equipe_id,agent_id,agent_nom,type,titre,chantier,jour,donnees,statut,cree_par)
    values(i,m.entreprise_id,m.agence_id,m.equipe_id,m.user_id,m.nom,t,btrim(p->>'titre'),left(coalesce(p->>'chantier',''),160),
     case when t in ('planning','heures') then ((d->>'debut')::timestamptz at time zone 'Europe/Paris')::date else (p->>'jour')::date end,d,
     case when t='planning' then 'planifie' else 'brouillon' end,u) returning * into v;
 else
   select * into v from asp_org.dossiers where id=i for update;
   if not found or not asp_org.voir_dossier(v) then raise exception 'Dossier inaccessible' using errcode='42501';end if;
   if (p->>'revision')::int is distinct from v.revision then raise exception 'Révision obsolète' using errcode='40001';end if;
   t:=v.type;e:=v.entreprise_id;a:=v.agence_id;q:=v.equipe_id;
   if action='modifier' then
     if t='planning' then
       if v.statut<>'planifie' or not asp_org.droit(e,a,q,'exploitation') then raise exception 'Planification interdite' using errcode='42501';end if;
     elsif v.agent_id<>u or not asp_org.droit(e,a,q,'agent') or v.statut not in ('brouillon','a_corriger') or t='rapport' then raise exception 'Modification interdite' using errcode='42501';end if;
     d:=asp_org.normaliser(t,p);
     update asp_org.dossiers set titre=btrim(p->>'titre'),chantier=left(coalesce(p->>'chantier',''),160),jour=
       case when t in ('planning','heures') then ((d->>'debut')::timestamptz at time zone 'Europe/Paris')::date else (p->>'jour')::date end,donnees=d where id=i;
   elsif action='annuler_planning' then
     if t<>'planning' or v.statut<>'planifie' or not asp_org.droit(e,a,q,'exploitation') or co='' then raise exception 'Annulation interdite ou motif manquant' using errcode='42501';end if;
     update asp_org.dossiers set statut='annule' where id=i;
   elsif action='soumettre' then
     if t='planning' or v.agent_id<>u or not asp_org.droit(e,a,q,'agent') or v.statut not in ('brouillon','a_corriger') or p->>'confirme' is distinct from 'true' then raise exception 'Soumission interdite ou confirmation manquante' using errcode='42501';end if;
     if t='rapport' and co='' then raise exception 'Ajouter un avenant sans altérer le PDF original' using errcode='22023';end if;
     if t='habilitation' and not exists(select 1 from asp_org.pieces where dossier_id=i and etat='prete') then raise exception 'Justificatif requis' using errcode='22023';end if;
     update asp_org.dossiers set statut='soumis',controle_par=null,valide_par=null where id=i;
   elsif action='controler' then
     if t not in ('rapport','heures','materiel') or v.statut<>'soumis' or v.agent_id=u or not asp_org.droit(e,a,q,'chef') then raise exception 'Contrôle interdit' using errcode='42501';end if;
     update asp_org.dossiers set statut='controle',controle_par=u where id=i;
   elsif action='valider' then
     if v.agent_id=u or v.controle_par=u or not ((t in ('rapport','heures','materiel') and v.statut='controle' and v.controle_par is not null and asp_org.droit(e,a,q,'exploitation'))
      or (t='habilitation' and v.statut='soumis' and asp_org.droit(e,a,q,'qse') and co<>'')) then raise exception 'Validation interdite ou vérification documentaire requise' using errcode='42501';end if;
     update asp_org.dossiers set statut='valide',valide_par=u where id=i;
   elsif action='corriger' then
     if v.agent_id=u or co='' or not ((t in ('rapport','heures','materiel') and ((v.statut='soumis' and asp_org.droit(e,a,q,'chef')) or (v.statut='controle' and v.controle_par<>u and asp_org.droit(e,a,q,'exploitation'))))
        or (t='habilitation' and v.statut='soumis' and asp_org.droit(e,a,q,'qse'))) then raise exception 'Retour interdit ou motif manquant' using errcode='42501';end if;
     update asp_org.dossiers set statut='a_corriger',controle_par=null,valide_par=null where id=i;
   elsif action='prendre_qse' then
     if t<>'incident' or v.statut<>'soumis' or v.agent_id=u or not asp_org.droit(e,a,q,'qse') then raise exception 'Traitement QSE interdit' using errcode='42501';end if;
     update asp_org.dossiers set statut='en_traitement',controle_par=u where id=i;
   elsif action='traiter_qse' then
     if t<>'incident' or v.statut<>'en_traitement' or v.agent_id=u or co='' or not asp_org.droit(e,a,q,'qse') then raise exception 'Action corrective et accès QSE requis' using errcode='42501';end if;
     -- QSE peut clôturer son traitement, ce n'est pas le double visa chef/exploitation.
     update asp_org.dossiers set statut='traite' where id=i;
   elsif action='transmettre' then
     if t<>'heures' or v.statut<>'valide' or v.agent_id=u or v.controle_par=u or v.valide_par=u or not asp_org.droit(e,a,q,'paie') then raise exception 'Transmission paie interdite' using errcode='42501';end if;
     update asp_org.dossiers set statut='transmis' where id=i;
   else raise exception 'Action inconnue' using errcode='22023';end if;
   update asp_org.dossiers set revision=revision+1,maj_le=now() where id=i returning * into v;
 end if;
 perform asp_org.journaliser(v,action,co,u);
 return jsonb_build_object('id',v.id,'statut',v.statut,'revision',v.revision);
end $$;

create function asp_org.piece_action(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite();v asp_org.dossiers%rowtype;f asp_org.pieces%rowtype;i uuid;mime text:=p->>'mime';nom text:=btrim(p->>'nom');
begin
 if u is null then raise exception 'Connexion requise' using errcode='42501';end if;
 if action='reserver' then
   select * into v from asp_org.dossiers where id=(p->>'dossier_id')::uuid for update;
   if not found or v.agent_id<>u or v.statut not in ('brouillon','a_corriger') or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'agent') then raise exception 'Dépôt interdit' using errcode='42501';end if;
   if (select count(*) from asp_org.pieces where dossier_id=v.id)>=10 then raise exception 'Dix justificatifs maximum' using errcode='22023';end if;
   i:=gen_random_uuid();
   insert into asp_org.pieces(id,dossier_id,auteur,nom,mime,chemin)
     values(i,v.id,u,nom,mime,v.entreprise_id||'/'||v.id||'/'||i||case mime when 'application/pdf' then '.pdf' when 'image/png' then '.png' when 'image/jpeg' then '.jpg' else '' end) returning * into f;
 elsif action='confirmer' then
   select * into f from asp_org.pieces where id=(p->>'id')::uuid for update;
   if not found or f.auteur<>u or not asp_org.piece_ecrire(f.chemin) then raise exception 'Dépôt inaccessible' using errcode='42501';end if;
   select * into v from asp_org.dossiers where id=f.dossier_id for update;
   if v.statut not in ('brouillon','a_corriger') then raise exception 'Dossier verrouillé' using errcode='42501';end if;
   if not exists(select 1 from storage.objects where bucket_id='asp-org-pieces' and name=f.chemin and (metadata->>'size')::bigint between 1 and 10485760 and metadata->>'mimetype'=f.mime) then raise exception 'Fichier non reçu ou non conforme' using errcode='22023';end if;
   update asp_org.pieces set etat='prete' where id=f.id returning * into f;
   perform asp_org.journaliser(v,'piece_jointe',f.nom,u);
 else raise exception 'Action inconnue' using errcode='22023';end if;
 return jsonb_build_object('id',f.id,'chemin',f.chemin,'etat',f.etat);
end $$;

-- Lecture par entreprise, période et périmètre ; aucune clé d'accès, aucun secret.
create function asp_org.metiers(e uuid,mois date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=asp_org.identite();j jsonb;
begin
 if u is null or mois is null or not (asp_org.admin(e) or public.asp_est_super() or exists(select 1 from asp_org.membres where user_id=u and entreprise_id=e and actif)) then raise exception 'Accès refusé' using errcode='42501';end if;
 select jsonb_build_object(
 'entreprise_id',e,'plateforme',public.asp_est_super(),
 'modules', (select jsonb_object_agg(t,asp_org.module_actif(e,t)) from unnest(array['rapport','planning','heures','incident','habilitation','materiel']) t),
 'module_config',(select jsonb_object_agg(t,jsonb_build_object('actif',coalesce(m.actif,true),'autorise',coalesce(m.autorise,true))) from unnest(array['rapport','planning','heures','incident','habilitation','materiel']) t left join asp_org.modules_metiers m on m.entreprise_id=e and m.module=t),
 'plateforme_entreprises',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'nom',x.nom,'modules',(select jsonb_object_agg(t,asp_org.module_actif(x.id,t)) from unnest(array['rapport','planning','heures','incident','habilitation','materiel']) t)) order by x.nom)
    from public.asp_entreprises x where public.asp_est_super()),'[]'::jsonb),
 'agents',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'nom',m.nom,'agence_id',m.agence_id,'equipe_id',m.equipe_id,'user_id',m.user_id) order by m.nom) from asp_org.membres m
    where m.entreprise_id=e and m.actif and m.role='agent' and (asp_org.admin(e) or asp_org.droit(e,m.agence_id,m.equipe_id,'exploitation'))),'[]'::jsonb),
 'codes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'nom',c.nom,'actif',c.coupe_le is null and(c.expire_le is null or c.expire_le>now()),'user_id',l.user_id,'lie',coalesce(l.actif,false)) order by c.nom)
    from public.asp_codes c left join asp_org.liens_terrain l on l.code_id=c.id where c.entreprise_id=e and not c.demo and asp_org.admin(e)),'[]'::jsonb),
 'archives_a_rattacher',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'titre',a.titre,'nom',a.agent,'type',a.type,'date',a.date_mission,'code_id',a.code_id) order by a.recu_le desc)
    from (select aa.* from public.asp_archives aa where aa.entreprise_id=e and asp_org.admin(e) and not exists(select 1 from asp_org.dossiers d where d.archive_id=aa.id) order by aa.recu_le desc limit 200) a),'[]'::jsonb),
 'materiel',coalesce((select jsonb_agg(jsonb_build_object('id',mt.id,'nom',mt.nom,'genre',mt.genre,'numero',mt.numero,'echeance',mt.echeance,'remis_le',mt.remis_le,'rendu_le',mt.rendu_le,'agent',m.nom) order by mt.nom)
    from public.asp_materiel mt join asp_org.liens_terrain l on l.code_id=mt.code_id and l.actif
    join asp_org.membres m on m.entreprise_id=l.entreprise_id and m.user_id=l.user_id and m.actif and m.role='agent'
    where mt.entreprise_id=e and mt.rendu_le is null and (m.user_id=u or asp_org.droit(e,m.agence_id,m.equipe_id,'chef') or asp_org.droit(e,m.agence_id,m.equipe_id,'exploitation'))),'[]'::jsonb),
 'dossiers',coalesce((select jsonb_agg((to_jsonb(v)-'cree_par')||jsonb_build_object(
     'archive',case when a.id is not null then jsonb_build_object('nom',a.nom_fichier,'chemin',a.chemin) else null end,
     'journal',coalesce((select jsonb_agg(jsonb_build_object('action',j.action,'acteur',j.acteur_nom,'commentaire',j.commentaire,'instant',j.instant) order by j.id) from asp_org.dossiers_journal j where j.dossier_id=v.id),'[]'::jsonb),
     'pieces',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'nom',f.nom,'mime',f.mime,'chemin',f.chemin) order by f.cree_le) from asp_org.pieces f where f.dossier_id=v.id and f.etat='prete'),'[]'::jsonb))
     order by v.jour desc,v.cree_le desc)
     from asp_org.dossiers v left join public.asp_archives a on a.id=v.archive_id
     where v.entreprise_id=e and (v.type='habilitation' or (v.jour>=date_trunc('month',mois)::date and v.jour<(date_trunc('month',mois)+interval '1 month')::date) or v.statut in ('soumis','controle','en_traitement','a_corriger')) and asp_org.voir_dossier(v)),'[]'::jsonb)
 ) into j;
 return j;
end $$;

-- Révoquer les nouveaux helpers par défaut, sans toucher les droits déjà attribués aux RPC VD.
revoke all on function asp_org.module_actif(uuid,text),asp_org.agent_entreprise(uuid),asp_org.voir_dossier(asp_org.dossiers),
 asp_org.archive_lisible(text),asp_org.archive_retenue(text),asp_org.piece_ecrire(text),asp_org.piece_lire(text),
 asp_org.journaliser(asp_org.dossiers,text,text,uuid),asp_org.config_metiers(text,jsonb),asp_org.rapport_archive(),
 asp_org.normaliser(text,jsonb),asp_org.metier_action(text,jsonb),asp_org.piece_action(text,jsonb),asp_org.metiers(uuid,date)
 from public,anon,authenticated;
grant execute on function asp_org.archive_lisible(text),asp_org.archive_retenue(text),asp_org.piece_ecrire(text),asp_org.piece_lire(text),
 asp_org.config_metiers(text,jsonb),asp_org.metier_action(text,jsonb),asp_org.piece_action(text,jsonb),asp_org.metiers(uuid,date) to authenticated;
create function public.asp_org_metiers(entreprise uuid,mois date) returns jsonb language sql stable security invoker set search_path='' as $$select asp_org.metiers(entreprise,mois)$$;
create function public.asp_org_config_metiers(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select asp_org.config_metiers(action,p)$$;
create function public.asp_org_metier_action(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select asp_org.metier_action(action,p)$$;
create function public.asp_org_piece_action(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select asp_org.piece_action(action,p)$$;
revoke all on function public.asp_org_metiers(uuid,date),public.asp_org_config_metiers(text,jsonb),public.asp_org_metier_action(text,jsonb),public.asp_org_piece_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.asp_org_metiers(uuid,date),public.asp_org_config_metiers(text,jsonb),public.asp_org_metier_action(text,jsonb),public.asp_org_piece_action(text,jsonb) to authenticated;

-- Le super-admin a un sélecteur d’entreprises pour les options de plateforme, jamais les dossiers nominatifs par ce seul rôle.
create or replace function asp_org.espace(mois date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); result jsonb;
begin
  if u is null then raise exception 'Connexion nominative requise' using errcode='42501'; end if;
  if mois is null then raise exception 'Mois requis' using errcode='22023'; end if;
  select jsonb_build_object(
    'user_id',u,
    'entreprises',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'nom',e.nom,'admin',asp_org.admin(e.id),'taux',case when asp_org.admin(e.id) or exists(select 1 from asp_org.membres m where m.entreprise_id=e.id and m.user_id=u and m.actif) then b.euro_km else null end,'plateforme',public.asp_est_super()) order by e.nom)
       from public.asp_entreprises e left join asp_org.baremes b on b.entreprise_id=e.id
       where public.asp_est_super() or asp_org.admin(e.id) or exists(select 1 from asp_org.membres m where m.entreprise_id=e.id and m.user_id=u and m.actif)),'[]'::jsonb),
    'roles',coalesce((select jsonb_agg(to_jsonb(m) - 'user_id' order by m.role) from asp_org.membres m where m.user_id=u and m.actif),'[]'::jsonb),
    'agences',coalesce((select jsonb_agg(to_jsonb(a) order by a.nom) from asp_org.agences a where
       asp_org.admin(a.entreprise_id) or exists(select 1 from asp_org.membres m where m.agence_id=a.id and m.user_id=u and m.actif)),'[]'::jsonb),
    'equipes',coalesce((select jsonb_agg(to_jsonb(q) order by q.nom) from asp_org.equipes q where
       asp_org.admin(q.entreprise_id) or exists(select 1 from asp_org.membres m where m.agence_id=q.agence_id and (m.equipe_id is null or m.equipe_id=q.id) and m.user_id=u and m.actif)),'[]'::jsonb),
    'membres',coalesce((select jsonb_agg((to_jsonb(m)-'user_id')||jsonb_build_object('email',au.email) order by m.nom) from asp_org.membres m
       join auth.users au on au.id=m.user_id where asp_org.admin(m.entreprise_id)),'[]'::jsonb),
    'journal_org',coalesce((select jsonb_agg(jsonb_build_object('entreprise_id',j.entreprise_id,'action',j.action,'instant',j.instant,'cible',j.cible,'acteur',u2.email) order by j.instant desc)
      from (select * from asp_org.organisation_journal j0 where asp_org.admin(j0.entreprise_id) order by instant desc limit 200) j
      join auth.users u2 on u2.id=j.acteur_id),'[]'::jsonb),
    'vd',coalesce((select jsonb_agg(to_jsonb(v)||jsonb_build_object('journal',coalesce(
       (select jsonb_agg(jsonb_build_object('action',j.action,'acteur',j.acteur_nom,'commentaire',j.commentaire,'instant',j.instant,'revision',j.revision)
       order by j.id) from asp_org.vd_journal j where j.vd_id=v.id),'[]'::jsonb)) order by v.jour desc,v.cree_le desc)
       from asp_org.vd v where v.jour >= date_trunc('month',mois)::date and v.jour < (date_trunc('month',mois)+interval '1 month')::date and asp_org.voir(v)), '[]'::jsonb)
  ) into result;
  return result;
end $$;

