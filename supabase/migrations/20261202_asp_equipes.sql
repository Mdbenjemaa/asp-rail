-- Équipes d'annonce : la fiche « Équipes d'annonce » (une par chantier et par jour ou nuit) importée par l'admin
-- donne les équipes ; le planning ETF de la semaine donne noms complets et téléphones. L'ASP ajoute ou retire un
-- agent de son équipe (absent, oublié) ; chaque changement est noté pour l'admin. Un agent n'est que dans une
-- équipe par jour.

create table if not exists public.asp_eq_fiches (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  date date not null,
  nuit boolean not null default true,
  chantier text not null check (char_length(chantier) between 1 and 120),
  consignes text[] not null default '{}',
  fichier text,
  importe_le timestamptz not null default now(),
  importe_par text,
  unique (entreprise_id, date, chantier)
);

create table if not exists public.asp_equipes (
  id uuid primary key default gen_random_uuid(),
  fiche_id uuid not null references public.asp_eq_fiches(id) on delete cascade,
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  date date not null,
  nom text not null check (char_length(nom) between 1 and 120),
  rdv text,
  pk text,
  ordre integer not null default 0
);
create index if not exists asp_equipes_jour on public.asp_equipes (entreprise_id, date);

create table if not exists public.asp_equipe_membres (
  id uuid primary key default gen_random_uuid(),
  equipe_id uuid not null references public.asp_equipes(id) on delete cascade,
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  date date not null,
  code_id uuid references public.asp_codes(id) on delete set null,
  nom text not null check (char_length(nom) between 1 and 120),
  nom_fiche text,
  tel text check (tel is null or char_length(tel) <= 30),
  role text not null check (role in ('asp', 'annonceur', 'doublon', 'dispatch')),
  vl boolean not null default false,
  -- Sous-groupe de l'équipe (« ANGES P95 » : colonne d'annonceurs sous l'équipe de l'ASP).
  groupe text check (groupe is null or char_length(groupe) <= 80),
  ordre integer not null default 0,
  source text not null default 'fiche' check (source in ('fiche', 'ajout')),
  ajoute_par text,
  ajoute_le timestamptz,
  retire_le timestamptz,
  retire_motif text check (retire_motif in ('absent', 'malade', 'retard', 'autre')),
  retire_commentaire text check (retire_commentaire is null or char_length(retire_commentaire) <= 300),
  retire_par text,
  cree_le timestamptz not null default now()
);
create index if not exists asp_equipe_membres_equipe on public.asp_equipe_membres (equipe_id);
create index if not exists asp_equipe_membres_code on public.asp_equipe_membres (code_id, date);
-- Un agent n'est que dans une équipe par jour.
create unique index if not exists asp_equipe_membres_un_par_jour on public.asp_equipe_membres (entreprise_id, date, code_id)
  where code_id is not null and retire_le is null;

create table if not exists public.asp_equipe_journal (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  equipe_id uuid references public.asp_equipes(id) on delete set null,
  date date not null,
  chantier text,
  equipe text,
  action text not null check (action in ('ajout', 'retrait')),
  membre text not null,
  motif text,
  commentaire text,
  par text,
  par_code uuid,
  le timestamptz not null default now(),
  vu_le timestamptz
);
create index if not exists asp_equipe_journal_entreprise on public.asp_equipe_journal (entreprise_id, le desc);

create table if not exists public.asp_planning_agents (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.asp_entreprises(id) on delete cascade,
  lundi date not null,
  nom text not null check (char_length(nom) between 1 and 120),
  tel text check (tel is null or char_length(tel) <= 30),
  code_id uuid references public.asp_codes(id) on delete set null,
  -- Sept cases, du lundi au dimanche : les lignes de texte de chaque case.
  jours jsonb not null default '[]'::jsonb,
  importe_le timestamptz not null default now(),
  unique (entreprise_id, lundi, nom)
);

-- Accès : l'admin de l'entreprise seulement ; les agents passent par les fonctions ci-dessous (code d'accès).
do $$
declare t text;
begin
  foreach t in array array['asp_eq_fiches', 'asp_equipes', 'asp_equipe_membres', 'asp_equipe_journal', 'asp_planning_agents'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.asp_peut_gerer(entreprise_id))) with check ((select public.asp_peut_gerer(entreprise_id)))', t || '_admin', t);
  end loop;
end $$;

-- Mon équipe : les équipes où l'agent est (et n'a pas été retiré), du p_du au p_au (14 jours au plus).
create or replace function public.asp_mon_equipe(p_code text, p_du date, p_au date)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  cid uuid := public.asp_code_valide(p_code);
begin
  if cid is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if p_du is null or p_au is null or p_au < p_du or p_au - p_du > 14 then return jsonb_build_object('ok', false, 'raison', 'donnees'); end if;
  return jsonb_build_object('ok', true, 'equipes', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id, 'date', e.date, 'nom', e.nom, 'rdv', e.rdv, 'pk', e.pk,
      'chantier', f.chantier, 'nuit', f.nuit, 'consignes', to_jsonb(f.consignes),
      'mon_role', moi.role,
      'membres', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id, 'nom', m.nom, 'tel', m.tel, 'role', m.role, 'vl', m.vl, 'source', m.source,
          'ajoute_par', m.ajoute_par, 'moi', coalesce(m.code_id = cid, false), 'code', m.code_id is not null,
          'retire_le', m.retire_le, 'retire_motif', m.retire_motif, 'retire_commentaire', m.retire_commentaire, 'retire_par', m.retire_par)
          order by (m.role <> 'asp'), (m.role = 'dispatch') desc, m.ordre, m.cree_le), '[]'::jsonb)
        from public.asp_equipe_membres m where m.equipe_id = e.id))
      order by e.date, f.chantier, e.ordre)
    from public.asp_equipe_membres moi
    join public.asp_equipes e on e.id = moi.equipe_id
    join public.asp_eq_fiches f on f.id = e.fiche_id
    where moi.code_id = cid and moi.retire_le is null and e.date between p_du and p_au), '[]'::jsonb));
end;
$function$;

-- L'ASP d'une équipe (encore dedans), avec son code et son nom ; null sinon.
create or replace function public.asp_equipe_asp(p_code text, p_equipe uuid)
 returns table (code_id uuid, nom text, entreprise_id uuid, demo boolean)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select c.id, coalesce(m.nom, c.nom), c.entreprise_id, coalesce(c.demo, false)
  from public.asp_codes c
  join public.asp_equipe_membres m on m.code_id = c.id and m.equipe_id = p_equipe and m.role = 'asp' and m.retire_le is null
  where c.id = public.asp_code_valide(p_code)
  limit 1;
$function$;

-- Agents que l'ASP peut ajouter : les agents de l'entreprise, ceux du planning de ce jour d'abord, avec l'équipe où
-- ils sont déjà (on ne peut pas les y prendre).
create or replace function public.asp_equipe_candidats(p_code text, p_equipe uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  moi record;
  e public.asp_equipes;
  v_lundi date;
begin
  select * into moi from public.asp_equipe_asp(p_code, p_equipe);
  if moi.code_id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  select * into e from public.asp_equipes where id = p_equipe;
  v_lundi := e.date - (extract(isodow from e.date)::int - 1);
  return jsonb_build_object('ok', true, 'agents', coalesce((
    select jsonb_agg(x order by (x->>'planning') is null, x->>'nom')
    from (
      select jsonb_build_object(
        'id', c.id,
        'nom', coalesce(p.nom, c.nom),
        'tel', p.tel,
        'planning', (select string_agg(l, ' · ') from jsonb_array_elements_text(p.jours -> (extract(isodow from e.date)::int - 1)) l),
        'equipe', (select ee.nom || coalesce(' (' || f.chantier || ')', '') from public.asp_equipe_membres mm
                     join public.asp_equipes ee on ee.id = mm.equipe_id join public.asp_eq_fiches f on f.id = ee.fiche_id
                     where mm.code_id = c.id and mm.date = e.date and mm.retire_le is null limit 1),
        'asp', (select string_agg(a.nom, ', ') from public.asp_equipe_membres mm
                  join public.asp_equipe_membres a on a.equipe_id = mm.equipe_id and a.role = 'asp' and a.retire_le is null
                  where mm.code_id = c.id and mm.date = e.date and mm.retire_le is null)
      ) x
      from public.asp_codes c
      left join public.asp_planning_agents p on p.code_id = c.id and p.lundi = v_lundi and p.entreprise_id = e.entreprise_id
      where c.entreprise_id = e.entreprise_id and c.coupe_le is null and not coalesce(c.demo, false) and c.id <> moi.code_id
    ) t), '[]'::jsonb));
end;
$function$;

-- L'ASP ajoute un agent à son équipe : refusé s'il est déjà dans une autre équipe ce jour-là.
create or replace function public.asp_equipe_ajouter(p_code text, p_equipe uuid, p_agent uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  moi record;
  e public.asp_equipes;
  f public.asp_eq_fiches;
  ag public.asp_codes;
  deja record;
  p record;
  ancien uuid;
  nom_agent text;
begin
  select * into moi from public.asp_equipe_asp(p_code, p_equipe);
  if moi.code_id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if moi.demo then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  select * into e from public.asp_equipes where id = p_equipe;
  select * into f from public.asp_eq_fiches where id = e.fiche_id;
  select * into ag from public.asp_codes where id = p_agent and entreprise_id = e.entreprise_id and coupe_le is null;
  if ag.id is null then return jsonb_build_object('ok', false, 'raison', 'donnees'); end if;
  select ee.nom as equipe, (select string_agg(a.nom, ', ') from public.asp_equipe_membres a where a.equipe_id = ee.id and a.role = 'asp' and a.retire_le is null) as asp
    into deja
    from public.asp_equipe_membres mm join public.asp_equipes ee on ee.id = mm.equipe_id
    where mm.code_id = p_agent and mm.date = e.date and mm.retire_le is null limit 1;
  if deja.equipe is not null then
    return jsonb_build_object('ok', false, 'raison', 'deja', 'equipe', deja.equipe, 'asp', deja.asp);
  end if;
  select pa.nom, pa.tel into p from public.asp_planning_agents pa
    where pa.code_id = p_agent and pa.entreprise_id = e.entreprise_id and pa.lundi = e.date - (extract(isodow from e.date)::int - 1) limit 1;
  nom_agent := coalesce(p.nom, ag.nom);
  begin
    -- Retiré plus tôt de cette équipe : il revient (sa ligne garde l'historique du retrait dans le journal).
    update public.asp_equipe_membres set retire_le = null, retire_motif = null, retire_commentaire = null, retire_par = null,
        ajoute_par = moi.nom, ajoute_le = now()
      where id = (select id from public.asp_equipe_membres where equipe_id = p_equipe and code_id = p_agent and retire_le is not null order by retire_le desc limit 1)
      returning id into ancien;
    if ancien is null then
      insert into public.asp_equipe_membres (equipe_id, entreprise_id, date, code_id, nom, tel, role, source, ajoute_par, ajoute_le, ordre)
        values (p_equipe, e.entreprise_id, e.date, p_agent, nom_agent, p.tel, 'annonceur', 'ajout', moi.nom, now(),
                (select coalesce(max(ordre), 0) + 1 from public.asp_equipe_membres where equipe_id = p_equipe));
    end if;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'raison', 'deja', 'equipe', null, 'asp', null);
  end;
  insert into public.asp_equipe_journal (entreprise_id, equipe_id, date, chantier, equipe, action, membre, par, par_code)
    values (e.entreprise_id, e.id, e.date, f.chantier, e.nom, 'ajout', nom_agent, moi.nom, moi.code_id);
  return jsonb_build_object('ok', true);
end;
$function$;

-- L'ASP retire un agent de son équipe (absent, malade, en retard…), avec le motif.
create or replace function public.asp_equipe_retirer(p_code text, p_membre uuid, p_motif text, p_commentaire text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  m public.asp_equipe_membres;
  moi record;
  e public.asp_equipes;
  f public.asp_eq_fiches;
  com text := nullif(btrim(coalesce(p_commentaire, '')), '');
begin
  select * into m from public.asp_equipe_membres where id = p_membre;
  if m.id is null then return jsonb_build_object('ok', false, 'raison', 'donnees'); end if;
  select * into moi from public.asp_equipe_asp(p_code, m.equipe_id);
  if moi.code_id is null then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if moi.demo then return jsonb_build_object('ok', false, 'raison', 'demo'); end if;
  if m.code_id = moi.code_id then return jsonb_build_object('ok', false, 'raison', 'soi'); end if;
  if p_motif not in ('absent', 'malade', 'retard', 'autre') or (p_motif = 'autre' and com is null) or char_length(coalesce(com, '')) > 300 then
    return jsonb_build_object('ok', false, 'raison', 'motif');
  end if;
  update public.asp_equipe_membres set retire_le = now(), retire_motif = p_motif, retire_commentaire = com, retire_par = moi.nom
    where id = p_membre and retire_le is null returning * into m;
  if m.id is null then return jsonb_build_object('ok', false, 'raison', 'deja'); end if;
  select * into e from public.asp_equipes where id = m.equipe_id;
  select * into f from public.asp_eq_fiches where id = e.fiche_id;
  insert into public.asp_equipe_journal (entreprise_id, equipe_id, date, chantier, equipe, action, membre, motif, commentaire, par, par_code)
    values (e.entreprise_id, e.id, e.date, f.chantier, e.nom, 'retrait', m.nom, p_motif, com, moi.nom, moi.code_id);
  return jsonb_build_object('ok', true);
end;
$function$;

-- Import d'une fiche par l'admin : remplace la fiche du même chantier ce jour-là (le journal reste).
-- Refusé si un agent y est deux fois, ou déjà dans l'équipe d'une autre fiche ce jour-là.
create or replace function public.asp_importer_fiche(p_entreprise uuid, p_fiche jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  d date := (p_fiche->>'date')::date;
  ch text := btrim(coalesce(p_fiche->>'chantier', ''));
  fid uuid;
  eid uuid;
  eq jsonb;
  mb jsonb;
  i int := 0;
  j int;
  doubles text[];
begin
  if not public.asp_peut_gerer(p_entreprise) then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if d is null or ch = '' or jsonb_typeof(p_fiche->'equipes') <> 'array' then return jsonb_build_object('ok', false, 'raison', 'donnees'); end if;
  -- Codes d'une autre entreprise : refusés.
  if exists (select 1 from jsonb_array_elements(p_fiche->'equipes') q, jsonb_array_elements(q->'membres') x
             where nullif(x->>'code_id', '') is not null
               and not exists (select 1 from public.asp_codes c where c.id = (x->>'code_id')::uuid and c.entreprise_id = p_entreprise)) then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  -- Un agent deux fois sur la fiche.
  select array_agg(distinct n) into doubles from (
    select x->>'nom' n, x->>'code_id' c from jsonb_array_elements(p_fiche->'equipes') q, jsonb_array_elements(q->'membres') x
    where nullif(x->>'code_id', '') is not null) t
    where c in (select x->>'code_id' from jsonb_array_elements(p_fiche->'equipes') q, jsonb_array_elements(q->'membres') x
                where nullif(x->>'code_id', '') is not null group by 1 having count(*) > 1);
  if doubles is not null then return jsonb_build_object('ok', false, 'raison', 'double', 'noms', to_jsonb(doubles)); end if;
  -- Déjà dans une équipe d'un autre chantier ce jour-là.
  select array_agg(distinct m.nom) into doubles
    from public.asp_equipe_membres m join public.asp_equipes e on e.id = m.equipe_id join public.asp_eq_fiches f on f.id = e.fiche_id
    where m.entreprise_id = p_entreprise and m.date = d and m.retire_le is null and f.chantier <> ch
      and m.code_id in (select (x->>'code_id')::uuid from jsonb_array_elements(p_fiche->'equipes') q, jsonb_array_elements(q->'membres') x
                        where nullif(x->>'code_id', '') is not null);
  if doubles is not null then return jsonb_build_object('ok', false, 'raison', 'ailleurs', 'noms', to_jsonb(doubles)); end if;

  delete from public.asp_eq_fiches where entreprise_id = p_entreprise and date = d and chantier = ch;
  insert into public.asp_eq_fiches (entreprise_id, date, nuit, chantier, consignes, fichier, importe_par)
    values (p_entreprise, d, coalesce((p_fiche->>'nuit')::boolean, true), ch,
            coalesce((select array_agg(c) from jsonb_array_elements_text(coalesce(p_fiche->'consignes', '[]'::jsonb)) c), '{}'),
            left(p_fiche->>'fichier', 200), (select email from auth.users where id = auth.uid()))
    returning id into fid;
  for eq in select * from jsonb_array_elements(p_fiche->'equipes') loop
    i := i + 1;
    insert into public.asp_equipes (fiche_id, entreprise_id, date, nom, rdv, pk, ordre)
      values (fid, p_entreprise, d, left(coalesce(nullif(btrim(eq->>'nom'), ''), 'Équipe ' || i), 120), left(eq->>'rdv', 60), left(eq->>'pk', 60), i)
      returning id into eid;
    j := 0;
    for mb in select * from jsonb_array_elements(eq->'membres') loop
      j := j + 1;
      insert into public.asp_equipe_membres (equipe_id, entreprise_id, date, code_id, nom, nom_fiche, tel, role, vl, ordre)
        values (eid, p_entreprise, d, nullif(mb->>'code_id', '')::uuid, left(mb->>'nom', 120), left(mb->>'nom_fiche', 120),
                left(nullif(mb->>'tel', ''), 30), mb->>'role', coalesce((mb->>'vl')::boolean, false), j);
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'id', fid);
end;
$function$;

-- Import du planning ETF de la semaine par l'admin : noms complets, téléphones et cases de chaque jour.
create or replace function public.asp_importer_planning(p_entreprise uuid, p_lundi date, p_agents jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not public.asp_peut_gerer(p_entreprise) then return jsonb_build_object('ok', false, 'raison', 'acces'); end if;
  if p_lundi is null or extract(isodow from p_lundi) <> 1 or jsonb_typeof(p_agents) <> 'array' then
    return jsonb_build_object('ok', false, 'raison', 'donnees');
  end if;
  delete from public.asp_planning_agents where entreprise_id = p_entreprise and lundi = p_lundi;
  insert into public.asp_planning_agents (entreprise_id, lundi, nom, tel, code_id, jours)
    select distinct on (btrim(a->>'nom')) p_entreprise, p_lundi, left(btrim(a->>'nom'), 120), left(nullif(a->>'tel', ''), 30),
           (select c.id from public.asp_codes c where c.id = nullif(a->>'code_id', '')::uuid and c.entreprise_id = p_entreprise),
           coalesce(a->'jours', '[]'::jsonb)
    from jsonb_array_elements(p_agents) a
    where btrim(coalesce(a->>'nom', '')) <> '';
  return jsonb_build_object('ok', true, 'agents', (select count(*) from public.asp_planning_agents where entreprise_id = p_entreprise and lundi = p_lundi));
end;
$function$;

revoke all on function public.asp_mon_equipe(text, date, date) from public;
revoke all on function public.asp_equipe_asp(text, uuid) from public, anon, authenticated;
revoke all on function public.asp_equipe_candidats(text, uuid) from public;
revoke all on function public.asp_equipe_ajouter(text, uuid, uuid) from public;
revoke all on function public.asp_equipe_retirer(text, uuid, text, text) from public;
revoke all on function public.asp_importer_fiche(uuid, jsonb) from public, anon;
revoke all on function public.asp_importer_planning(uuid, date, jsonb) from public, anon;
grant execute on function public.asp_mon_equipe(text, date, date) to anon, authenticated;
grant execute on function public.asp_equipe_candidats(text, uuid) to anon, authenticated;
grant execute on function public.asp_equipe_ajouter(text, uuid, uuid) to anon, authenticated;
grant execute on function public.asp_equipe_retirer(text, uuid, text, text) to anon, authenticated;
grant execute on function public.asp_importer_fiche(uuid, jsonb) to authenticated;
grant execute on function public.asp_importer_planning(uuid, date, jsonb) to authenticated;
