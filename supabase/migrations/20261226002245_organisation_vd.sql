-- Socle organisationnel et premier circuit : voyages de détente (VD).
-- Aucun droit historique n'est étendu. Les nouveaux droits reposent sur des comptes Auth nominatifs.
-- Les tables et fonctions privilégiées résident dans un schéma non exposé. Les RPC publiques sont invoker.
create schema if not exists asp_org;
revoke all on schema asp_org from public, anon, authenticated;
grant usage on schema asp_org to authenticated;

create table asp_org.agences (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete restrict,
  nom text not null check (length(btrim(nom)) between 1 and 80),
  unique (entreprise_id, id), unique (entreprise_id, nom)
);
create table asp_org.equipes (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null,
  agence_id uuid not null,
  nom text not null check (length(btrim(nom)) between 1 and 80),
  foreign key (entreprise_id, agence_id) references asp_org.agences(entreprise_id, id) on delete restrict,
  unique (entreprise_id, agence_id, id), unique (agence_id, nom)
);
create table asp_org.membres (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete restrict,
  agence_id uuid not null,
  equipe_id uuid,
  user_id uuid not null references auth.users(id) on delete restrict,
  nom text not null check (length(btrim(nom)) between 1 and 80),
  role text not null check (role in ('agent','chef','exploitation','qse','paie')),
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  foreign key (entreprise_id, agence_id) references asp_org.agences(entreprise_id, id) on delete restrict,
  foreign key (entreprise_id, agence_id, equipe_id) references asp_org.equipes(entreprise_id, agence_id, id) on delete restrict,
  check ((role in ('agent','chef')) = (equipe_id is not null)),
  unique nulls not distinct (entreprise_id, agence_id, equipe_id, user_id, role)
);
create index asp_org_membres_user_idx on asp_org.membres(user_id) where actif;
create unique index asp_org_agent_unique on asp_org.membres(entreprise_id, user_id) where actif and role='agent';
create table asp_org.baremes (
  entreprise_id uuid primary key references public.asp_entreprises(id) on delete restrict,
  euro_km numeric(8,4) not null check (euro_km between 0 and 10),
  modifie_le timestamptz not null default now()
);
create table asp_org.vd (
  id uuid primary key,
  entreprise_id uuid not null,
  agence_id uuid not null,
  equipe_id uuid not null,
  agent_id uuid not null references auth.users(id) on delete restrict,
  agent_nom text not null,
  jour date not null,
  retour date,
  chantier text not null check (length(btrim(chantier)) between 1 and 120),
  depart text not null check (length(btrim(depart)) between 1 and 120),
  destination text not null check (length(btrim(destination)) between 1 and 120),
  vehicule text not null check (length(btrim(vehicule)) between 1 and 80),
  km numeric(8,2) not null check (km > 0 and km <= 5000),
  note text not null default '' check (length(note) <= 500),
  taux numeric(8,4) check (taux between 0 and 10),
  montant numeric(10,2) generated always as (round(km*taux,2)) stored,
  statut text not null default 'brouillon' check (statut in ('brouillon','soumis','a_corriger','controle','valide','transmis','paye')),
  revision integer not null default 1,
  controle_par uuid references auth.users(id) on delete restrict,
  valide_par uuid references auth.users(id) on delete restrict,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  foreign key (entreprise_id, agence_id, equipe_id) references asp_org.equipes(entreprise_id, agence_id, id) on delete restrict,
  check (retour is null or retour>=jour),
  check (statut in ('brouillon','a_corriger') or taux is not null),
  check (controle_par is null or controle_par<>agent_id),
  check (valide_par is null or (valide_par<>agent_id and valide_par<>controle_par))
);
create index asp_org_vd_agent_idx on asp_org.vd(agent_id, jour desc);
create index asp_org_vd_scope_idx on asp_org.vd(entreprise_id, agence_id, equipe_id, statut, jour desc);
create table asp_org.vd_journal (
  id bigint generated always as identity primary key,
  vd_id uuid not null references asp_org.vd(id) on delete restrict,
  acteur_id uuid not null references auth.users(id) on delete restrict,
  acteur_nom text not null,
  action text not null,
  commentaire text not null default '',
  revision integer not null,
  instant timestamptz not null default now(),
  instantane jsonb not null
);
create index asp_org_vd_journal_idx on asp_org.vd_journal(vd_id,id);
create table asp_org.organisation_journal (
  id bigint generated always as identity primary key,
  entreprise_id uuid not null references public.asp_entreprises(id) on delete restrict,
  acteur_id uuid not null references auth.users(id) on delete restrict,
  action text not null,
  cible uuid not null,
  instant timestamptz not null default now(),
  detail jsonb not null
);
create index asp_org_journal_scope_idx on asp_org.organisation_journal(entreprise_id,instant desc);

-- Aucune table n'est directement accessible, y compris via le rôle authentifié.
alter table asp_org.agences enable row level security;
alter table asp_org.equipes enable row level security;
alter table asp_org.membres enable row level security;
alter table asp_org.baremes enable row level security;
alter table asp_org.vd enable row level security;
alter table asp_org.vd_journal enable row level security;
alter table asp_org.organisation_journal enable row level security;
revoke all on all tables in schema asp_org from public, anon, authenticated;
revoke all on all sequences in schema asp_org from public, anon, authenticated;

-- Un compte doit exister et avoir confirmé son e-mail, même pour lire.
create function asp_org.identite() returns uuid language sql stable security definer set search_path='' as $$
  select u.id from auth.users u where u.id=(select auth.uid()) and u.email_confirmed_at is not null
    and coalesce(u.is_anonymous,false)=false
    and (u.banned_until is null or u.banned_until<=now())
$$;
-- Le super-admin de la plateforme n'est pas automatiquement gestionnaire des VD.
create function asp_org.admin(e uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.asp_entreprise_admins a join auth.users u on lower(u.email)=a.email
    where a.entreprise_id=e and u.id=asp_org.identite())
$$;
create function asp_org.droit(e uuid,a uuid,q uuid,r text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from asp_org.membres m where m.user_id=asp_org.identite() and m.actif
    and m.entreprise_id=e and m.agence_id=a and m.role=r and (m.equipe_id is null or m.equipe_id=q))
$$;
create function asp_org.voir(v asp_org.vd) returns boolean language sql stable security definer set search_path='' as $$
  select (v.agent_id=asp_org.identite() and exists(select 1 from asp_org.membres m where m.user_id=asp_org.identite() and m.actif and m.entreprise_id=v.entreprise_id and m.role='agent'))
    or (v.statut<>'brouillon' and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef'))
    or (v.statut in ('controle','valide','transmis','paye') and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation'))
    or (v.statut in ('valide','transmis','paye') and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'paie'))
$$;

-- Administration nominative. Les rôles restent des attributions de périmètre et sont révocables.
create function asp_org.gerer(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e uuid := (p->>'entreprise_id')::uuid; a uuid := (p->>'agence_id')::uuid; q uuid := (p->>'equipe_id')::uuid;
  nom text := btrim(p->>'nom'); r text := p->>'role'; u uuid; i uuid; taux numeric;
begin
  if asp_org.identite() is null or not asp_org.admin(e) then raise exception 'Accès refusé' using errcode='42501'; end if;
  case action
    when 'agence' then
      insert into asp_org.agences(entreprise_id,nom) values(e,nom) returning id into i;
    when 'equipe' then
      insert into asp_org.equipes(entreprise_id,agence_id,nom) values(e,a,nom) returning id into i;
    when 'membre' then
      select id into u from auth.users where lower(email)=lower(btrim(p->>'email')) and email_confirmed_at is not null and not coalesce(is_anonymous,false);
      if u is null then raise exception 'Compte nominatif confirmé introuvable' using errcode='22023'; end if;
      insert into asp_org.membres(entreprise_id,agence_id,equipe_id,user_id,nom,role) values(e,a,q,u,nom,r)
        on conflict(entreprise_id,agence_id,equipe_id,user_id,role) do update set actif=true,nom=excluded.nom
        returning id into i;
    when 'revoquer' then
      update asp_org.membres set actif=false where entreprise_id=e and id=(p->>'id')::uuid returning id into i;
      if i is null then raise exception 'Attribution introuvable' using errcode='42501'; end if;
    when 'bareme' then
      taux := (p->>'euro_km')::numeric;
      if taux is null or taux<0 or taux>10 or scale(taux)>4 then raise exception 'Barème invalide' using errcode='22023'; end if;
      insert into asp_org.baremes(entreprise_id,euro_km) values(e,taux)
        on conflict(entreprise_id) do update set euro_km=excluded.euro_km,modifie_le=now();
      i:=e;
    else raise exception 'Action inconnue' using errcode='22023';
  end case;
  insert into asp_org.organisation_journal(entreprise_id,acteur_id,action,cible,detail) values(e,asp_org.identite(),action,i,jsonb_build_object('nom',nom,'role',r,'agence_id',a,'equipe_id',q,'user_id',u,'taux',taux));
  return jsonb_build_object('id',i);
end $$;

-- Snapshot de lecture limité aux rôles et aux périmètres du compte, sans codes/téléphones.
create function asp_org.espace(mois date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); result jsonb;
begin
  if u is null then raise exception 'Connexion nominative requise' using errcode='42501'; end if;
  if mois is null then raise exception 'Mois requis' using errcode='22023'; end if;
  select jsonb_build_object(
    'user_id',u,
    'entreprises',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'nom',e.nom,'admin',asp_org.admin(e.id),'taux',b.euro_km) order by e.nom)
       from public.asp_entreprises e left join asp_org.baremes b on b.entreprise_id=e.id
       where asp_org.admin(e.id) or exists(select 1 from asp_org.membres m where m.entreprise_id=e.id and m.user_id=u and m.actif)),'[]'::jsonb),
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

-- Toutes les écritures passent par cette machine d'états, sous verrou et avec contrôle de révision.
-- La déclaration et la confirmation de l'agent sont distinctes des visas hiérarchiques.
create function asp_org.deplacement(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=asp_org.identite(); v asp_org.vd%rowtype; m asp_org.membres%rowtype;
  i uuid:=(p->>'id')::uuid; commentaire text:=coalesce(btrim(p->>'commentaire'),''); t numeric;
begin
  if u is null then raise exception 'Connexion nominative requise' using errcode='42501'; end if;
  if length(commentaire)>500 then raise exception 'Commentaire trop long' using errcode='22023'; end if;
  if action='creer' then
    select * into m from asp_org.membres where id=(p->>'membre_id')::uuid and user_id=u and actif and role='agent';
    if not found then raise exception 'Affectation agent requise' using errcode='42501'; end if;
    insert into asp_org.vd(id,entreprise_id,agence_id,equipe_id,agent_id,agent_nom,jour,retour,chantier,depart,destination,vehicule,km,note)
      values(i,m.entreprise_id,m.agence_id,m.equipe_id,u,m.nom,(p->>'jour')::date,nullif(p->>'retour','')::date,btrim(p->>'chantier'),btrim(p->>'depart'),btrim(p->>'destination'),btrim(p->>'vehicule'),(p->>'km')::numeric,coalesce(p->>'note',''))
      returning * into v;
  else
    select * into v from asp_org.vd where id=i for update;
    if not found or not asp_org.voir(v) then raise exception 'Déclaration inaccessible' using errcode='42501'; end if;
    if (p->>'revision')::int is distinct from v.revision then raise exception 'Déclaration modifiée ; actualise la liste' using errcode='40001'; end if;
    if action in ('modifier','soumettre') then
      if v.agent_id<>u or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'agent') or v.statut not in ('brouillon','a_corriger')
        then raise exception 'Déclaration non modifiable' using errcode='42501'; end if;
      if action='modifier' then
        update asp_org.vd set jour=(p->>'jour')::date,retour=nullif(p->>'retour','')::date,chantier=btrim(p->>'chantier'),depart=btrim(p->>'depart'),
          destination=btrim(p->>'destination'),vehicule=btrim(p->>'vehicule'),km=(p->>'km')::numeric,note=coalesce(p->>'note',''),taux=null where id=i;
      else
        if p->>'confirme' is distinct from 'true' then raise exception 'Confirmation requise' using errcode='22023'; end if;
        select euro_km into t from asp_org.baremes where entreprise_id=v.entreprise_id;
        if t is null then raise exception 'Barème de l’entreprise non configuré' using errcode='22023'; end if;
        update asp_org.vd set statut='soumis',taux=t,controle_par=null,valide_par=null where id=i;
      end if;
    elsif action='controler' then
      if v.statut<>'soumis' or v.agent_id=u or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef') then raise exception 'Contrôle interdit' using errcode='42501'; end if;
      update asp_org.vd set statut='controle',controle_par=u where id=i;
    elsif action='valider' then
      if v.statut<>'controle' or v.agent_id=u or v.controle_par=u or v.controle_par is null
         or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation') then raise exception 'Validation interdite' using errcode='42501'; end if;
      update asp_org.vd set statut='valide',valide_par=u where id=i;
    elsif action='corriger' then
      if v.agent_id=u or not ((v.statut='soumis' and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'chef'))
        or (v.statut='controle' and v.controle_par<>u and asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'exploitation')))
        then raise exception 'Retour interdit' using errcode='42501'; end if;
      if commentaire='' then raise exception 'Motif de correction obligatoire' using errcode='22023'; end if;
      update asp_org.vd set statut='a_corriger',controle_par=null,valide_par=null,taux=null where id=i;
    elsif action in ('transmettre','payer') then
      if v.agent_id=u or v.valide_par=u or v.controle_par=u or not asp_org.droit(v.entreprise_id,v.agence_id,v.equipe_id,'paie')
        or (action='transmettre' and v.statut<>'valide') or (action='payer' and v.statut<>'transmis')
        then raise exception 'Traitement paie interdit' using errcode='42501'; end if;
      update asp_org.vd set statut=case when action='transmettre' then 'transmis' else 'paye' end where id=i;
    else raise exception 'Action inconnue' using errcode='22023'; end if;
    update asp_org.vd set revision=revision+1,maj_le=now() where id=i returning * into v;
  end if;
  insert into asp_org.vd_journal(vd_id,acteur_id,acteur_nom,action,commentaire,revision,instantane)
    values(v.id,u,coalesce((select mm.nom from asp_org.membres mm where mm.user_id=u and mm.actif and mm.entreprise_id=v.entreprise_id order by mm.role limit 1),'Compte désactivé'),action,commentaire,v.revision,to_jsonb(v));
  return jsonb_build_object('id',v.id,'statut',v.statut,'revision',v.revision);
end $$;

-- Ne donner aux utilisateurs que les trois fonctions métier contrôlées. Les helpers restent privés.
revoke all on all functions in schema asp_org from public,anon,authenticated;
grant execute on function asp_org.espace(date),asp_org.gerer(text,jsonb),asp_org.deplacement(text,jsonb) to authenticated;
create function public.asp_org_espace(mois date) returns jsonb language sql stable security invoker set search_path='' as $$select asp_org.espace(mois)$$;
create function public.asp_org_gerer(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select asp_org.gerer(action,p)$$;
create function public.asp_org_deplacement(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select asp_org.deplacement(action,p)$$;
revoke all on function public.asp_org_espace(date),public.asp_org_gerer(text,jsonb),public.asp_org_deplacement(text,jsonb) from public,anon,authenticated;
grant execute on function public.asp_org_espace(date),public.asp_org_gerer(text,jsonb),public.asp_org_deplacement(text,jsonb) to authenticated;
