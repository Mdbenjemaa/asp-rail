-- ASP Rail : socle du serveur (projet Supabase « asp-rail », propre à ASP Rail).
-- Entreprises et leurs administrateurs, invitations, codes d'accès et téléphones, chantiers partagés (partages,
-- présences, journal), archives de fin de mission. Les migrations suivantes (matériel, équipes, CADA, documents,
-- sauvegardes) s'appuient sur ce socle. Toutes les fonctions sont « security definer » avec search_path vide.

create extension if not exists pgcrypto with schema extensions;

/* ---------------------------------------------------------------- Tables */

-- Administrateurs d'ASP Rail (toutes les entreprises).
create table if not exists public.asp_admins (
  email text primary key check (email = lower(btrim(email)) and position('@' in email) > 1),
  ajoute_le timestamptz not null default now()
);

create table if not exists public.asp_entreprises (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(btrim(nom)) between 1 and 60),
  logo text check (logo is null or (char_length(logo) <= 140000 and logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')),
  logo_v integer not null default 0,
  modules jsonb not null default '{"memo": false, "quiz": false, "planning": false}'::jsonb check (jsonb_typeof(modules) = 'object'),
  cree_le timestamptz not null default now()
);

create table if not exists public.asp_entreprise_admins (
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and position('@' in email) > 1 and char_length(email) <= 254),
  ajoute_le timestamptz not null default now(),
  primary key (entreprise_id, email)
);
create index if not exists asp_entreprise_admins_email_idx on public.asp_entreprise_admins (email);

-- Invitation d'un administrateur d'entreprise : lien à usage unique, 7 jours ; seule l'empreinte du jeton est gardée.
create table if not exists public.asp_invitations (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and position('@' in email) > 1 and char_length(email) <= 254),
  jeton bytea not null unique,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default (now() + interval '7 days'),
  utilise_le timestamptz
);
create index if not exists asp_invitations_entreprise_idx on public.asp_invitations (entreprise_id);

-- Un code par personne : 8 signes faciles à lire et à dicter (pas de 0/O, 1/I/L).
create table if not exists public.asp_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJKMNP-Z2-9]{8}$'),
  nom text not null check (char_length(btrim(nom)) between 1 and 60),
  cree_le timestamptz not null default now(),
  coupe_le timestamptz,
  derniere_utilisation timestamptz,
  expire_le timestamptz,
  hors_ligne_h integer not null default 720 check (hors_ligne_h between 0 and 720),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  chef boolean not null default false,
  demo boolean not null default false
);
create index if not exists asp_codes_entreprise_idx on public.asp_codes (entreprise_id);

-- Téléphones qui utilisent chaque code (identifiant tiré au hasard sur le téléphone ; 20 au plus par code).
create table if not exists public.asp_appareils (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.asp_codes(id) on delete cascade,
  appareil text not null check (char_length(appareil) between 8 and 40),
  agent text not null default '' check (char_length(agent) <= 60),
  premier timestamptz not null default now(),
  dernier timestamptz not null default now(),
  unique (code_id, appareil)
);
create index if not exists asp_appareils_code_idx on public.asp_appareils (code_id);

-- Chantiers partagés : un code chantier de 6 signes.
create table if not exists public.asp_sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  nom text not null check (char_length(nom) between 1 and 80),
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null,
  coupe_le timestamptz,
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade
);
create index if not exists asp_sessions_entreprise_idx on public.asp_sessions (entreprise_id);

create table if not exists public.asp_partages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.asp_sessions(id) on delete cascade,
  code_id uuid not null references public.asp_codes(id) on delete cascade,
  appareil text not null,
  activite text not null check (activite in ('asp', 'pn', 'lam', 'chaine')),
  nom text not null default '',
  tel text not null default '',
  donnees jsonb not null default '{}'::jsonb,
  maj timestamptz not null default now(),
  entreprise text not null default '' check (char_length(entreprise) <= 60),
  unique (session_id, appareil)
);
create index if not exists asp_partages_session on public.asp_partages (session_id);
create index if not exists asp_partages_code on public.asp_partages (code_id);

-- Présence de chaque téléphone sur un chantier partagé (envoyée d'office), et son journal.
create table if not exists public.asp_presences (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.asp_sessions(id) on delete cascade,
  code_id uuid references public.asp_codes(id) on delete set null,
  appareil text not null,
  nom text not null default '',
  tel text not null default '',
  entreprise text not null default '',
  activite text,
  titre text not null default '',
  etat text not null default '',
  niveau text not null default 'aucune' check (niveau in ('aucune', 'attente', 'en-place', 'fini')),
  details jsonb not null default '[]'::jsonb,
  rejoint_le timestamptz not null default now(),
  en_poste_depuis timestamptz,
  maj timestamptz not null default now(),
  unique (session_id, appareil)
);
create index if not exists asp_presences_code on public.asp_presences (code_id);

create table if not exists public.asp_presence_journal (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.asp_sessions(id) on delete cascade,
  code_id uuid references public.asp_codes(id) on delete set null,
  nom text not null default '',
  niveau text not null,
  etat text not null default '',
  t timestamptz not null default now()
);
create index if not exists asp_presence_journal_session on public.asp_presence_journal (session_id, t desc);
create index if not exists asp_presence_journal_code on public.asp_presence_journal (code_id, t desc);

-- Appel du chef d'équipe (retiré de l'appli ; tables gardées vides pour une reprise éventuelle).
create table if not exists public.asp_appels (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.asp_sessions(id) on delete cascade,
  par_code uuid references public.asp_codes(id) on delete set null,
  par_nom text not null default '',
  lance_le timestamptz not null default now(),
  fin_le timestamptz not null
);
create index if not exists asp_appels_session on public.asp_appels (session_id, lance_le desc);
create index if not exists asp_appels_par on public.asp_appels (par_code);
create table if not exists public.asp_appel_reponses (
  appel_id uuid not null references public.asp_appels(id) on delete cascade,
  appareil text not null,
  code_id uuid references public.asp_codes(id) on delete set null,
  nom text not null default '',
  repondu_le timestamptz not null default now(),
  primary key (appel_id, appareil)
);
create index if not exists asp_appel_reponses_code on public.asp_appel_reponses (code_id);

-- Dossiers PDF de fin de mission envoyés à l'entreprise (fichier dans le stockage « asp-archives »).
create table if not exists public.asp_archives (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  code_id uuid references public.asp_codes(id) on delete set null,
  ref text not null check (ref ~ '^[A-Za-z0-9_-]{6,60}$'),
  type text not null check (type in ('asp', 'pn', 'lam', 'chaine')),
  titre text not null check (char_length(titre) between 1 and 160),
  date_mission date,
  agent text not null default '' check (char_length(agent) <= 80),
  code_nom text not null default '' check (char_length(code_nom) <= 60),
  nom_fichier text not null check (char_length(nom_fichier) between 5 and 160),
  taille integer not null check (taille > 0 and taille <= 10485760),
  chemin text not null unique,
  cloture_le timestamptz not null,
  recu_le timestamptz not null default now(),
  unique (entreprise_id, ref)
);
create index if not exists asp_archives_entreprise_idx on public.asp_archives (entreprise_id, recu_le desc);
create index if not exists asp_archives_code_idx on public.asp_archives (code_id);

do $$
declare t text;
begin
  foreach t in array array['asp_admins', 'asp_entreprises', 'asp_entreprise_admins', 'asp_invitations', 'asp_codes', 'asp_appareils',
                           'asp_sessions', 'asp_partages', 'asp_presences', 'asp_presence_journal', 'asp_appels', 'asp_appel_reponses', 'asp_archives'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

/* ---------------------------------------------------------------- Droits du compte connecté */

create or replace function public.asp_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
$$;

-- Administrateur d'ASP Rail (toutes les entreprises).
create or replace function public.asp_est_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.asp_admins a where a.email = public.asp_email());
$$;

-- Administrateur d'ASP Rail ou d'au moins une entreprise.
create or replace function public.asp_est_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.asp_est_super() or exists (select 1 from public.asp_entreprise_admins a where a.email = public.asp_email());
$$;

-- Le compte connecté peut-il gérer cette entreprise ?
create or replace function public.asp_peut_gerer(p_entreprise uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_entreprise is not null and (
    public.asp_est_super()
    or exists (select 1 from public.asp_entreprise_admins a where a.entreprise_id = p_entreprise and a.email = public.asp_email()));
$$;

-- Texte → uuid, ou null s'il n'en est pas un (chemins du stockage).
create or replace function public.asp_uuid_ou_null(t text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return t::uuid;
exception when others then
  return null;
end;
$$;

-- Entreprise visée par une action d'administration : celle donnée (si le compte la gère), sinon la seule qu'il gère.
create or replace function public.asp_entreprise_par_defaut(p_entreprise uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare e uuid := p_entreprise;
begin
  if e is null then
    select x.id into e from public.asp_entreprises x where public.asp_peut_gerer(x.id) order by x.cree_le limit 1;
  end if;
  if e is null or not public.asp_peut_gerer(e) then
    raise exception 'Réservé à l''administrateur de l''entreprise' using errcode = '42501';
  end if;
  return e;
end;
$$;

-- Ce que gère le compte connecté.
create or replace function public.asp_mon_role() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'email', public.asp_email(),
    'super', public.asp_est_super(),
    'entreprises', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nom', e.nom) order by e.nom)
                             from public.asp_entreprises e where public.asp_peut_gerer(e.id)), '[]'::jsonb));
$$;

/* ---------------------------------------------------------------- Entreprises */

create or replace function public.asp_creer_entreprise(p_nom text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n text := btrim(coalesce(p_nom, ''));
  e public.asp_entreprises;
begin
  if not public.asp_est_super() then
    raise exception 'Réservé à l''administrateur d''ASP Rail' using errcode = '42501';
  end if;
  if n = '' or char_length(n) > 60 then
    raise exception 'Donne un nom à l''entreprise (60 signes au plus)' using errcode = '22023';
  end if;
  insert into public.asp_entreprises (nom) values (n) returning * into e;
  return jsonb_build_object('id', e.id, 'nom', e.nom);
end;
$$;

-- Nom et logo : l'administrateur de l'entreprise ; contenu (mémo, quiz, planning) : l'administrateur d'ASP Rail.
create or replace function public.asp_maj_entreprise(p_id uuid, p_nom text default null, p_logo text default null,
                                                     p_effacer_logo boolean default false, p_modules jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n text := btrim(coalesce(p_nom, ''));
  m jsonb;
begin
  if not public.asp_peut_gerer(p_id) then
    raise exception 'Réservé à l''administrateur de l''entreprise' using errcode = '42501';
  end if;
  if p_nom is not null then
    if n = '' or char_length(n) > 60 then
      raise exception 'Donne un nom à l''entreprise (60 signes au plus)' using errcode = '22023';
    end if;
    update public.asp_entreprises set nom = n where id = p_id;
  end if;
  if p_logo is not null then
    if char_length(p_logo) > 140000 or p_logo !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then
      raise exception 'Logo refusé : image PNG, JPEG ou WebP, 100 Ko au plus' using errcode = '22023';
    end if;
    update public.asp_entreprises set logo = p_logo, logo_v = logo_v + 1 where id = p_id;
  elsif coalesce(p_effacer_logo, false) then
    update public.asp_entreprises set logo = null, logo_v = logo_v + 1 where id = p_id;
  end if;
  if p_modules is not null then
    if not public.asp_est_super() then
      raise exception 'Le contenu est réglé par l''administrateur d''ASP Rail' using errcode = '42501';
    end if;
    if jsonb_typeof(p_modules) <> 'object' then
      raise exception 'Contenu mal formé' using errcode = '22023';
    end if;
    select modules into m from public.asp_entreprises where id = p_id;
    m := jsonb_build_object(
      'planning', coalesce((p_modules->>'planning')::boolean, (m->>'planning')::boolean, false),
      'memo', coalesce((p_modules->>'memo')::boolean, (m->>'memo')::boolean, false),
      'quiz', coalesce((p_modules->>'quiz')::boolean, (m->>'quiz')::boolean, false));
    update public.asp_entreprises set modules = m where id = p_id;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.asp_supprimer_entreprise(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.asp_est_super() then
    raise exception 'Réservé à l''administrateur d''ASP Rail' using errcode = '42501';
  end if;
  delete from public.asp_entreprises where id = p_id;
  if not found then
    raise exception 'Entreprise introuvable' using errcode = '22023';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Résumé des entreprises que gère le compte : codes, activité des agents, administrateurs, invitations en cours.
create or replace function public.asp_resume_entreprises() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'nom', e.nom,
    'modules', e.modules,
    'logo_v', e.logo_v,
    'codes_actifs', (select count(*) from public.asp_codes c
                     where c.entreprise_id = e.id and c.coupe_le is null and (c.expire_le is null or c.expire_le > now()) and not c.demo),
    'actifs_jour', (select count(*) from public.asp_codes c
                    where c.entreprise_id = e.id and not c.demo and c.derniere_utilisation >= date_trunc('day', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris'),
    'actifs_7j', (select count(*) from public.asp_codes c where c.entreprise_id = e.id and not c.demo and c.derniere_utilisation > now() - interval '7 days'),
    'actifs_30j', (select count(*) from public.asp_codes c where c.entreprise_id = e.id and not c.demo and c.derniere_utilisation > now() - interval '30 days'),
    'telephones_7j', (select count(*) from public.asp_appareils a join public.asp_codes c on c.id = a.code_id
                      where c.entreprise_id = e.id and not c.demo and a.dernier > now() - interval '7 days'),
    'agents', coalesce((select jsonb_agg(jsonb_build_object('nom', x.nom, 'vu', x.derniere_utilisation, 'telephones', x.tel) order by x.derniere_utilisation desc)
                        from (select c.nom, c.derniere_utilisation, (select count(*) from public.asp_appareils a where a.code_id = c.id) tel
                              from public.asp_codes c
                              where c.entreprise_id = e.id and not c.demo and c.derniere_utilisation > now() - interval '30 days'
                              order by c.derniere_utilisation desc limit 200) x), '[]'::jsonb),
    'admins', coalesce((select jsonb_agg(a.email order by a.email) from public.asp_entreprise_admins a where a.entreprise_id = e.id), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'expire_le', i.expire_le) order by i.cree_le desc)
                             from public.asp_invitations i where i.entreprise_id = e.id and i.utilise_le is null and i.expire_le > now()), '[]'::jsonb)
  ) order by e.nom), '[]'::jsonb)
  from public.asp_entreprises e
  where public.asp_peut_gerer(e.id);
$$;

/* ---------------------------------------------------------------- Invitations d'administrateurs */

create or replace function public.asp_inviter_admin(p_entreprise uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m text := lower(btrim(coalesce(p_email, '')));
  j text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not public.asp_peut_gerer(p_entreprise) then
    raise exception 'Réservé à l''administrateur de l''entreprise' using errcode = '42501';
  end if;
  if m !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(m) > 254 then
    raise exception 'Adresse e-mail incorrecte' using errcode = '22023';
  end if;
  delete from public.asp_invitations where entreprise_id = p_entreprise and email = m and utilise_le is null;
  insert into public.asp_invitations (entreprise_id, email, jeton) values (p_entreprise, m, extensions.digest(j, 'sha256'));
  return jsonb_build_object('jeton', j, 'email', m);
end;
$$;

create or replace function public.asp_invitation_trouver(p_jeton text) returns public.asp_invitations
language sql stable security definer set search_path = '' as $$
  select * from public.asp_invitations
  where jeton = extensions.digest(lower(btrim(coalesce(p_jeton, ''))), 'sha256');
$$;

-- Ce que le lien fera : créer le compte, changer le mot de passe d'un administrateur d'entreprise, ou demander de se
-- connecter (compte de l'administrateur d'ASP Rail : jamais modifié par un lien).
create or replace function public.asp_invitation_mode(p_email text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when u.id is null then jsonb_build_object('mode', 'creer', 'user_id', null)
    when exists (select 1 from public.asp_admins a where a.email = lower(p_email)) then jsonb_build_object('mode', 'connexion', 'user_id', u.id)
    else jsonb_build_object('mode', 'reinit', 'user_id', u.id)
  end
  from (select 1) x
  left join auth.users u on lower(u.email) = lower(p_email);
$$;

-- Vue publique d'un lien d'invitation (sans compte).
create or replace function public.asp_voir_invitation(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  i public.asp_invitations := public.asp_invitation_trouver(p_jeton);
begin
  if i.id is null then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if i.utilise_le is not null then return jsonb_build_object('ok', false, 'raison', 'utilise'); end if;
  if i.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'fin'); end if;
  return jsonb_build_object('ok', true, 'email', i.email, 'expire_le', i.expire_le,
    'entreprise', (select e.nom from public.asp_entreprises e where e.id = i.entreprise_id),
    'mode', public.asp_invitation_mode(i.email)->>'mode');
end;
$$;

-- Pour la fonction serveur asp-invitation (clé de service seulement).
create or replace function public.asp_svc_invitation(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  i public.asp_invitations := public.asp_invitation_trouver(p_jeton);
  m jsonb;
begin
  if i.id is null then return jsonb_build_object('ok', false, 'raison', 'inconnu'); end if;
  if i.utilise_le is not null then return jsonb_build_object('ok', false, 'raison', 'utilise'); end if;
  if i.expire_le <= now() then return jsonb_build_object('ok', false, 'raison', 'fin'); end if;
  m := public.asp_invitation_mode(i.email);
  return jsonb_build_object('ok', true, 'id', i.id, 'email', i.email, 'mode', m->>'mode', 'user_id', m->>'user_id');
end;
$$;

create or replace function public.asp_svc_terminer(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.asp_invitations;
begin
  update public.asp_invitations set utilise_le = now() where id = p_id and utilise_le is null and expire_le > now() returning * into i;
  if i.id is null then return jsonb_build_object('ok', false); end if;
  insert into public.asp_entreprise_admins (entreprise_id, email) values (i.entreprise_id, i.email) on conflict do nothing;
  return jsonb_build_object('ok', true, 'entreprise', (select e.nom from public.asp_entreprises e where e.id = i.entreprise_id));
end;
$$;

-- La personne invitée a déjà un compte : elle se connecte, puis accepte.
create or replace function public.asp_accepter_invitation(p_jeton text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  i public.asp_invitations := public.asp_invitation_trouver(p_jeton);
  m text := public.asp_email();
begin
  if i.id is null or i.utilise_le is not null or i.expire_le <= now() then
    return jsonb_build_object('ok', false, 'raison', 'invitation');
  end if;
  if m is null or m <> i.email then
    return jsonb_build_object('ok', false, 'raison', 'email');
  end if;
  insert into public.asp_entreprise_admins (entreprise_id, email) values (i.entreprise_id, i.email) on conflict do nothing;
  update public.asp_invitations set utilise_le = now() where id = i.id;
  return jsonb_build_object('ok', true, 'entreprise', (select e.nom from public.asp_entreprises e where e.id = i.entreprise_id));
end;
$$;

/* ---------------------------------------------------------------- Codes d'accès */

create or replace function public.asp_appareil_net(p text) returns text
language sql immutable set search_path = '' as $$
  select left(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9-]', '', 'g'), 40);
$$;

-- Code d'accès valable (ni coupé, ni arrivé à sa fin) : son id, sinon null. Interne.
create or replace function public.asp_code_valide(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.asp_codes
  where code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
    and coupe_le is null
    and (expire_le is null or expire_le > now());
$$;

-- Créer un code (administrateur de l'entreprise) : tiré au hasard côté serveur.
create or replace function public.asp_creer_code(p_nom text, p_duree_h integer default null, p_hors_ligne_h integer default 720,
                                                 p_entreprise uuid default null) returns public.asp_codes
language plpgsql security definer set search_path = '' as $$
declare
  signes constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  n text := btrim(coalesce(p_nom, ''));
  e uuid := public.asp_entreprise_par_defaut(p_entreprise);
  c text;
  octets bytea;
  r public.asp_codes;
begin
  if n = '' then
    raise exception 'Donne un nom au code' using errcode = '22023';
  end if;
  if p_duree_h is not null and (p_duree_h < 1 or p_duree_h > 8760) then
    raise exception 'Durée entre 1 heure et 1 an' using errcode = '22023';
  end if;
  if coalesce(p_hors_ligne_h, 720) < 0 or coalesce(p_hors_ligne_h, 720) > 720 then
    raise exception 'Hors ligne : entre 0 et 30 jours' using errcode = '22023';
  end if;
  loop
    octets := extensions.gen_random_bytes(8);
    c := '';
    for i in 0..7 loop
      c := c || substr(signes, 1 + (get_byte(octets, i) % 31), 1);
    end loop;
    begin
      insert into public.asp_codes (code, nom, expire_le, hors_ligne_h, entreprise_id)
        values (c, left(n, 60), case when p_duree_h is null then null else now() + make_interval(hours => p_duree_h) end, coalesce(p_hors_ligne_h, 720), e)
        returning * into r;
      return r;
    exception when unique_violation then
      -- Code déjà pris (rarissime) : on en tire un autre.
    end;
  end loop;
end;
$$;

-- Vérifier un code depuis l'appli (sans compte) : oui ou non, pourquoi, et ce que l'appli doit savoir ; note le téléphone.
create or replace function public.asp_verifier_code(p_code text, p_appareil text default null, p_agent text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  a text := public.asp_appareil_net(p_appareil);
  r public.asp_codes;
  e public.asp_entreprises;
begin
  if char_length(n) <> 8 then
    return jsonb_build_object('ok', false, 'raison', 'inconnu');
  end if;
  select * into r from public.asp_codes where code = n;
  if not found then
    return jsonb_build_object('ok', false, 'raison', 'inconnu');
  end if;
  if r.coupe_le is not null then
    return jsonb_build_object('ok', false, 'raison', 'coupe');
  end if;
  if r.expire_le is not null and r.expire_le <= now() then
    return jsonb_build_object('ok', false, 'raison', 'fin');
  end if;
  update public.asp_codes set derniere_utilisation = now()
    where id = r.id and (derniere_utilisation is null or derniere_utilisation < now() - interval '45 seconds');
  if char_length(a) >= 8 then
    if exists (select 1 from public.asp_appareils where code_id = r.id and appareil = a) then
      update public.asp_appareils set dernier = now(), agent = left(coalesce(p_agent, ''), 60)
        where code_id = r.id and appareil = a and dernier < now() - interval '45 seconds';
    elsif (select count(*) from public.asp_appareils where code_id = r.id) < 20 then
      insert into public.asp_appareils (code_id, appareil, agent) values (r.id, a, left(coalesce(p_agent, ''), 60))
        on conflict (code_id, appareil) do nothing;
    end if;
  end if;
  select * into e from public.asp_entreprises where id = r.entreprise_id;
  return jsonb_build_object('ok', true, 'nom', r.nom, 'hors_ligne_h', r.hors_ligne_h, 'expire_le', r.expire_le,
    'chef', r.chef, 'demo', r.demo,
    'entreprise', case when e.id is null then null else jsonb_build_object('id', e.id, 'nom', e.nom, 'modules', e.modules, 'logo_v', e.logo_v) end);
end;
$$;

-- Logo de l'entreprise du code (l'appli le garde et ne le redemande que s'il change).
create or replace function public.asp_logo(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('ok', true, 'logo', e.logo, 'v', e.logo_v)
                   from public.asp_codes c join public.asp_entreprises e on e.id = c.entreprise_id
                   where c.id = public.asp_code_valide(p_code)), jsonb_build_object('ok', false));
$$;

/* ---------------------------------------------------------------- Chantiers partagés */

create or replace function public.asp_session_ouverte(p_session text) returns public.asp_sessions
language sql stable security definer set search_path = '' as $$
  select * from public.asp_sessions
  where code = upper(regexp_replace(coalesce(p_session, ''), '[^A-Za-z0-9]', '', 'g'))
    and coupe_le is null
    and expire_le > now();
$$;

create or replace function public.asp_creer_session(p_nom text, p_duree_h integer default 24, p_entreprise uuid default null)
returns public.asp_sessions
language plpgsql security definer set search_path = '' as $$
declare
  signes constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  n text := btrim(coalesce(p_nom, ''));
  e uuid := public.asp_entreprise_par_defaut(p_entreprise);
  c text;
  octets bytea;
  r public.asp_sessions;
begin
  if n = '' then
    raise exception 'Donne un nom au chantier' using errcode = '22023';
  end if;
  if p_duree_h is null or p_duree_h < 1 or p_duree_h > 24 * 31 then
    raise exception 'Durée entre 1 heure et 31 jours' using errcode = '22023';
  end if;
  -- Ménage : chantiers finis depuis plus de 7 jours (et ce qui y était partagé).
  delete from public.asp_sessions where coalesce(coupe_le, expire_le) < now() - interval '7 days';
  loop
    octets := extensions.gen_random_bytes(6);
    c := '';
    for i in 0..5 loop
      c := c || substr(signes, 1 + (get_byte(octets, i) % 31), 1);
    end loop;
    begin
      insert into public.asp_sessions (code, nom, expire_le, entreprise_id)
        values (c, left(n, 80), now() + make_interval(hours => p_duree_h), e)
        returning * into r;
      return r;
    exception when unique_violation then
      -- Code déjà pris (rarissime) : on en tire un autre.
    end;
  end loop;
end;
$$;

create or replace function public.asp_rejoindre_session(p_code text, p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.asp_sessions;
begin
  if public.asp_code_valide(p_code) is null then
    return jsonb_build_object('ok', false, 'raison', 'acces');
  end if;
  s := public.asp_session_ouverte(p_session);
  if s.id is null then
    if exists (select 1 from public.asp_sessions where code = upper(regexp_replace(coalesce(p_session, ''), '[^A-Za-z0-9]', '', 'g'))) then
      return jsonb_build_object('ok', false, 'raison', 'fin');
    end if;
    return jsonb_build_object('ok', false, 'raison', 'inconnu');
  end if;
  return jsonb_build_object('ok', true, 'code', s.code, 'nom', s.nom, 'expire_le', s.expire_le);
end;
$$;

-- Partager (ou arrêter de partager, p_donnees null) ce que montre ce téléphone sur le chantier.
create or replace function public.asp_partager(p_code text, p_appareil text, p_session text, p_activite text, p_nom text, p_tel text, p_donnees jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := public.asp_code_valide(p_code);
  s public.asp_sessions;
  a text := public.asp_appareil_net(p_appareil);
  ent text;
begin
  if cid is null then
    return jsonb_build_object('ok', false, 'raison', 'acces');
  end if;
  s := public.asp_session_ouverte(p_session);
  if s.id is null then
    return jsonb_build_object('ok', false, 'raison', 'fin');
  end if;
  if char_length(a) < 8 then
    return jsonb_build_object('ok', false, 'raison', 'appareil');
  end if;
  if p_donnees is null then
    delete from public.asp_partages where session_id = s.id and appareil = a;
    return jsonb_build_object('ok', true);
  end if;
  if coalesce(p_activite, '') not in ('asp', 'pn', 'lam', 'chaine') or jsonb_typeof(p_donnees) is distinct from 'object' or pg_column_size(p_donnees) > 24000 then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  if (select count(*) from public.asp_partages where session_id = s.id) >= 40
     and not exists (select 1 from public.asp_partages where session_id = s.id and appareil = a) then
    return jsonb_build_object('ok', false, 'raison', 'plein');
  end if;
  select left(e.nom, 60) into ent from public.asp_codes c join public.asp_entreprises e on e.id = c.entreprise_id where c.id = cid;
  insert into public.asp_partages (session_id, code_id, appareil, activite, nom, tel, donnees, maj, entreprise)
    values (s.id, cid, a, p_activite, left(btrim(coalesce(p_nom, '')), 60), left(regexp_replace(coalesce(p_tel, ''), '[^0-9+ .]', '', 'g'), 20),
            p_donnees, now(), coalesce(ent, ''))
    on conflict (session_id, appareil) do update
      set code_id = excluded.code_id, activite = excluded.activite, nom = excluded.nom, tel = excluded.tel,
          donnees = excluded.donnees, maj = now(), entreprise = excluded.entreprise;
  return jsonb_build_object('ok', true);
end;
$$;

-- Ce que partagent les intervenants du chantier (mis à jour dans les 12 dernières heures).
create or replace function public.asp_voir_session(p_code text, p_session text, p_appareil text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.asp_sessions;
begin
  if public.asp_code_valide(p_code) is null then
    return jsonb_build_object('ok', false, 'raison', 'acces');
  end if;
  s := public.asp_session_ouverte(p_session);
  if s.id is null then
    return jsonb_build_object('ok', false, 'raison', 'fin');
  end if;
  return jsonb_build_object(
    'ok', true,
    'nom', s.nom,
    'expire_le', s.expire_le,
    'partages', coalesce((
      select jsonb_agg(jsonb_build_object('appareil', p.appareil, 'activite', p.activite, 'nom', p.nom, 'tel', p.tel,
                                          'entreprise', p.entreprise, 'donnees', p.donnees, 'maj', p.maj) order by p.maj desc)
      from public.asp_partages p
      where p.session_id = s.id and p.maj > now() - interval '12 hours'
    ), '[]'::jsonb)
  );
end;
$$;

-- Présence de ce téléphone sur le chantier (null : il le quitte). Note dans le journal chaque changement d'état.
create or replace function public.asp_presence(p_code text, p_appareil text, p_session text, p_nom text, p_tel text, p_presence jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.asp_codes;
  s public.asp_sessions;
  a text := public.asp_appareil_net(p_appareil);
  avant public.asp_presences;
  n text := left(btrim(coalesce(p_nom, '')), 60);
  act text := nullif(p_presence->>'activite', '');
  niv text := coalesce(p_presence->>'niveau', 'aucune');
  eta text := left(coalesce(p_presence->>'etat', ''), 120);
  tit text := left(coalesce(p_presence->>'titre', ''), 120);
  det jsonb := coalesce(p_presence->'details', '[]'::jsonb);
  ent text;
begin
  select * into c from public.asp_codes where id = public.asp_code_valide(p_code);
  if c.id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  s := public.asp_session_ouverte(p_session);
  if s.id is null then return jsonb_build_object('ok', false, 'raison', 'fin'); end if;
  if char_length(a) < 8 then return jsonb_build_object('ok', false, 'raison', 'appareil'); end if;
  if n = '' then n := c.nom; end if;
  select * into avant from public.asp_presences where session_id = s.id and appareil = a;
  if p_presence is null then
    if avant.id is not null then
      delete from public.asp_presences where id = avant.id;
      insert into public.asp_presence_journal (session_id, code_id, nom, niveau, etat) values (s.id, c.id, n, 'parti', 'A quitté le chantier');
    end if;
    return jsonb_build_object('ok', true, 'chef', c.chef);
  end if;
  if jsonb_typeof(p_presence) <> 'object' or niv not in ('aucune', 'attente', 'en-place', 'fini')
     or (act is not null and act not in ('asp', 'pn', 'lam', 'chaine'))
     or jsonb_typeof(det) <> 'array' or jsonb_array_length(det) > 12 or pg_column_size(det) > 4000 then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  if avant.id is null and (select count(*) from public.asp_presences where session_id = s.id) >= 60 then
    return jsonb_build_object('ok', false, 'raison', 'plein');
  end if;
  select left(e.nom, 60) into ent from public.asp_entreprises e where e.id = c.entreprise_id;
  insert into public.asp_presences as x (session_id, code_id, appareil, nom, tel, entreprise, activite, titre, etat, niveau, details, en_poste_depuis, maj)
    values (s.id, c.id, a, n, left(regexp_replace(coalesce(p_tel, ''), '[^0-9+ .]', '', 'g'), 20), coalesce(ent, ''), act, tit, eta, niv, det,
            case when niv = 'en-place' then now() end, now())
    on conflict (session_id, appareil) do update
      set code_id = excluded.code_id, nom = excluded.nom, tel = excluded.tel, entreprise = excluded.entreprise, activite = excluded.activite,
          titre = excluded.titre, etat = excluded.etat, niveau = excluded.niveau, details = excluded.details, maj = now(),
          en_poste_depuis = case when excluded.niveau = 'en-place' then coalesce(x.en_poste_depuis, now()) end;
  if avant.id is null or avant.niveau is distinct from niv or avant.etat is distinct from eta then
    insert into public.asp_presence_journal (session_id, code_id, nom, niveau, etat) values (s.id, c.id, n, niv, eta);
  end if;
  return jsonb_build_object('ok', true, 'chef', c.chef);
end;
$$;

-- Chef d'équipe : les agents présents sur le chantier et le journal du jour.
create or replace function public.asp_equipe(p_code text, p_appareil text, p_session text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.asp_codes;
  s public.asp_sessions;
begin
  select * into c from public.asp_codes where id = public.asp_code_valide(p_code);
  if c.id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if not c.chef then return jsonb_build_object('ok', false, 'raison', 'chef'); end if;
  s := public.asp_session_ouverte(p_session);
  if s.id is null then return jsonb_build_object('ok', false, 'raison', 'fin'); end if;
  return jsonb_build_object('ok', true,
    'presences', coalesce((select jsonb_agg(jsonb_build_object(
        'appareil', p.appareil, 'nom', p.nom, 'tel', p.tel, 'entreprise', p.entreprise, 'activite', p.activite, 'titre', p.titre,
        'etat', p.etat, 'niveau', p.niveau, 'details', p.details, 'rejoint_le', p.rejoint_le, 'en_poste_depuis', p.en_poste_depuis, 'maj', p.maj)
        order by p.nom)
      from public.asp_presences p where p.session_id = s.id and p.maj > now() - interval '12 hours'), '[]'::jsonb),
    'journal', coalesce((select jsonb_agg(jsonb_build_object('nom', j.nom, 'niveau', j.niveau, 'etat', j.etat, 't', j.t) order by j.t desc)
      from (select * from public.asp_presence_journal j where j.session_id = s.id and j.t > now() - interval '24 hours'
            order by j.t desc limit 200) j), '[]'::jsonb));
end;
$$;

/* ---------------------------------------------------------------- Archives de fin de mission */

-- Pour la fonction serveur asp-archive (clé de service seulement) : à quelle entreprise va le dossier.
create or replace function public.asp_svc_archive(p_code text, p_ref text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.asp_codes;
  e public.asp_entreprises;
begin
  select * into c from public.asp_codes where id = public.asp_code_valide(p_code);
  if c.id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if c.demo then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  select * into e from public.asp_entreprises where id = c.entreprise_id;
  if exists (select 1 from public.asp_archives where entreprise_id = e.id and ref = p_ref) then
    return jsonb_build_object('ok', true, 'deja', true);
  end if;
  if (select count(*) from public.asp_archives where code_id = c.id and recu_le > now() - interval '24 hours') >= 60 then
    return jsonb_build_object('ok', false, 'raison', 'trop');
  end if;
  return jsonb_build_object('ok', true, 'deja', false, 'entreprise_id', e.id, 'entreprise', e.nom, 'code_id', c.id, 'code_nom', c.nom);
end;
$$;

create or replace function public.asp_archives_compte(p_entreprise uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when public.asp_peut_gerer(p_entreprise)
    then (select count(*)::integer from public.asp_archives where entreprise_id = p_entreprise) else 0 end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('asp-archives', 'asp-archives', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

/* ---------------------------------------------------------------- Règles d'accès (administrateurs connectés) */

grant select, update, delete on public.asp_codes to authenticated;
grant select, delete on public.asp_appareils to authenticated;
grant select on public.asp_entreprises to authenticated;
grant select, delete on public.asp_entreprise_admins to authenticated;
grant select, delete on public.asp_invitations to authenticated;
grant select, update, delete on public.asp_sessions to authenticated;
grant select, delete on public.asp_partages to authenticated;
grant select on public.asp_presences, public.asp_presence_journal, public.asp_appels, public.asp_appel_reponses to authenticated;
grant select, delete on public.asp_archives to authenticated;

create policy asp_entreprises_lire on public.asp_entreprises for select to authenticated using ((select public.asp_peut_gerer(id)));
create policy asp_entreprise_admins_lire on public.asp_entreprise_admins for select to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_entreprise_admins_supprimer on public.asp_entreprise_admins for delete to authenticated using ((select public.asp_est_super()));
create policy asp_invitations_lire on public.asp_invitations for select to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_invitations_supprimer on public.asp_invitations for delete to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_codes_lire on public.asp_codes for select to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_codes_modifier on public.asp_codes for update to authenticated
  using ((select public.asp_peut_gerer(entreprise_id))) with check ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_codes_supprimer on public.asp_codes for delete to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_appareils_lire on public.asp_appareils for select to authenticated
  using (exists (select 1 from public.asp_codes c where c.id = code_id and public.asp_peut_gerer(c.entreprise_id)));
create policy asp_appareils_supprimer on public.asp_appareils for delete to authenticated
  using (exists (select 1 from public.asp_codes c where c.id = code_id and public.asp_peut_gerer(c.entreprise_id)));
create policy asp_sessions_lire on public.asp_sessions for select to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_sessions_modifier on public.asp_sessions for update to authenticated
  using ((select public.asp_peut_gerer(entreprise_id))) with check ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_sessions_supprimer on public.asp_sessions for delete to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_partages_lire on public.asp_partages for select to authenticated
  using (exists (select 1 from public.asp_sessions s where s.id = session_id and public.asp_peut_gerer(s.entreprise_id)));
create policy asp_partages_supprimer on public.asp_partages for delete to authenticated
  using (exists (select 1 from public.asp_sessions s where s.id = session_id and public.asp_peut_gerer(s.entreprise_id)));
create policy asp_presences_lire on public.asp_presences for select to authenticated
  using (exists (select 1 from public.asp_sessions s where s.id = session_id and public.asp_peut_gerer(s.entreprise_id)));
create policy asp_presence_journal_lire on public.asp_presence_journal for select to authenticated
  using (exists (select 1 from public.asp_sessions s where s.id = session_id and public.asp_peut_gerer(s.entreprise_id)));
create policy asp_appels_lire on public.asp_appels for select to authenticated
  using (exists (select 1 from public.asp_sessions s where s.id = session_id and public.asp_peut_gerer(s.entreprise_id)));
create policy asp_appel_reponses_lire on public.asp_appel_reponses for select to authenticated
  using (exists (select 1 from public.asp_appels a join public.asp_sessions s on s.id = a.session_id
                 where a.id = appel_id and public.asp_peut_gerer(s.entreprise_id)));
create policy asp_archives_lire on public.asp_archives for select to authenticated using ((select public.asp_peut_gerer(entreprise_id)));
create policy asp_archives_supprimer on public.asp_archives for delete to authenticated using ((select public.asp_peut_gerer(entreprise_id)));

create policy asp_archives_fichiers_lire on storage.objects for select to authenticated
  using (bucket_id = 'asp-archives' and public.asp_peut_gerer(public.asp_uuid_ou_null((storage.foldername(name))[1])));
create policy asp_archives_fichiers_supprimer on storage.objects for delete to authenticated
  using (bucket_id = 'asp-archives' and public.asp_peut_gerer(public.asp_uuid_ou_null((storage.foldername(name))[1])));

/* ---------------------------------------------------------------- Droits d'exécution des fonctions */

do $$
declare f record;
begin
  -- On repart de zéro pour chaque fonction du socle, puis on ouvre seulement ce qu'il faut.
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'asp\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- Sans compte (l'appli des agents, avec leur code).
grant execute on function public.asp_verifier_code(text, text, text) to anon, authenticated;
grant execute on function public.asp_logo(text) to anon, authenticated;
grant execute on function public.asp_rejoindre_session(text, text) to anon, authenticated;
grant execute on function public.asp_partager(text, text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.asp_voir_session(text, text, text) to anon, authenticated;
grant execute on function public.asp_presence(text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.asp_equipe(text, text, text) to anon, authenticated;
grant execute on function public.asp_voir_invitation(text) to anon, authenticated;

-- Administrateurs connectés.
grant execute on function public.asp_est_admin() to authenticated;
grant execute on function public.asp_est_super() to authenticated;
grant execute on function public.asp_peut_gerer(uuid) to authenticated;
grant execute on function public.asp_uuid_ou_null(text) to authenticated;
grant execute on function public.asp_mon_role() to authenticated;
grant execute on function public.asp_resume_entreprises() to authenticated;
grant execute on function public.asp_creer_entreprise(text) to authenticated;
grant execute on function public.asp_maj_entreprise(uuid, text, text, boolean, jsonb) to authenticated;
grant execute on function public.asp_supprimer_entreprise(uuid) to authenticated;
grant execute on function public.asp_inviter_admin(uuid, text) to authenticated;
grant execute on function public.asp_accepter_invitation(text) to authenticated;
grant execute on function public.asp_creer_code(text, integer, integer, uuid) to authenticated;
grant execute on function public.asp_creer_session(text, integer, uuid) to authenticated;
grant execute on function public.asp_archives_compte(uuid) to authenticated;
-- Les fonctions asp_svc_* restent réservées à la clé de service (fonctions serveur asp-archive, asp-invitation).
