-- Cloisonnement entre entreprises (règles RLS et fonctions d'administration).
-- Tourne sur une base recréée depuis supabase/migrations (jamais sur la production), dans une transaction annulée
-- à la fin. Lancé par scripts/tester_base.sh ; s'arrête en erreur au premier test raté.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

-- Structure : pas une table sans RLS, pas une règle ouverte à anon.
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'chaque table publique a la RLS activée');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and (roles && array['anon', 'public']::name[])),
  0, 'aucune règle RLS n''ouvre une table à anon');
select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'anon' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
     and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = table_name and 'anon' = any(p.roles))),
  0, 'anon n''écrit dans aucune table par une règle');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=%'),
  0, 'chaque fonction security definer fixe son search_path');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'asp_svc_%'
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0, 'les fonctions asp_svc_* restent réservées à la clé de service');

-- Données de test : deux entreprises, un administrateur chacune, un super-administrateur, un compte non confirmé.
insert into auth.users (id, email, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin-a@test.invalid', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'admin-b@test.invalid', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'super@test.invalid', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'admin-a2@test.invalid', null, 'authenticated', 'authenticated');
insert into public.asp_admins (email) values ('super@test.invalid');
insert into public.asp_entreprises (id, nom) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Entreprise A'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'Entreprise B');
insert into public.asp_entreprise_admins (entreprise_id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'admin-a@test.invalid'),
  ('aaaaaaaa-0000-0000-0000-000000000000', 'admin-a2@test.invalid'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'admin-b@test.invalid');

-- Se connecter comme un compte (le reste de la transaction tourne avec ses droits).
create function pg_temp.connecter(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.deconnecter() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Chaque administrateur crée un code et un chantier partagé dans son entreprise.
select pg_temp.connecter('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.asp_creer_code('Agent A', null, 24, 'aaaaaaaa-0000-0000-0000-000000000000') $$,
  'admin A crée un code dans A');
select lives_ok($$ select public.asp_creer_session('Chantier A', 24, 'aaaaaaaa-0000-0000-0000-000000000000') $$,
  'admin A crée un chantier dans A');
select throws_ok($$ select public.asp_creer_code('Intrus', null, 24, 'bbbbbbbb-0000-0000-0000-000000000000') $$,
  '42501', null, 'admin A ne peut pas créer de code dans B');
select throws_ok($$ select public.asp_creer_session('Intrus', 24, 'bbbbbbbb-0000-0000-0000-000000000000') $$,
  '42501', null, 'admin A ne peut pas créer de chantier dans B');
select throws_ok($$ select public.asp_creer_entreprise('Pirate') $$,
  '42501', null, 'un admin d''entreprise ne crée pas d''entreprise');
select pg_temp.deconnecter();

select pg_temp.connecter('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.asp_creer_code('Agent B', null, 24, 'bbbbbbbb-0000-0000-0000-000000000000') $$,
  'admin B crée un code dans B');
select lives_ok($$ select public.asp_creer_session('Chantier B', 24, 'bbbbbbbb-0000-0000-0000-000000000000') $$,
  'admin B crée un chantier dans B');
select pg_temp.deconnecter();

-- Fuites : pour chaque table qui porte entreprise_id, un admin ne voit aucune ligne d'une autre entreprise.
create function pg_temp.lignes_hors(p_entreprise uuid) returns int language plpgsql as $$
declare t record; n int; total int := 0;
begin
  for t in select c.table_name from information_schema.columns c
           join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
           where c.table_schema = 'public' and c.column_name = 'entreprise_id' and x.table_type = 'BASE TABLE'
  loop
    execute format('select count(*) from public.%I where entreprise_id is distinct from $1', t.table_name) into n using p_entreprise;
    if n > 0 then raise notice 'Fuite : % lignes de % visibles', n, t.table_name; end if;
    total := total + n;
  end loop;
  return total;
end $$;

select pg_temp.connecter('00000000-0000-0000-0000-00000000000a');
select is(pg_temp.lignes_hors('aaaaaaaa-0000-0000-0000-000000000000'), 0, 'admin A ne voit aucune ligne de B');
select is((select count(*)::int from public.asp_codes), 1, 'admin A voit son code');
select is((select count(*)::int from public.asp_sessions), 1, 'admin A voit son chantier');
select is((select count(*)::int from public.asp_entreprises), 1, 'admin A ne voit que son entreprise');
select is(jsonb_array_length(public.asp_resume_entreprises()), 1, 'le résumé d''admin A ne contient que A');
select throws_ok($$ select count(*) from public.asp_admins $$, '42501', null, 'admin A ne lit pas la liste des super-admins');
update public.asp_codes set nom = 'Volé' where entreprise_id = 'bbbbbbbb-0000-0000-0000-000000000000';
delete from public.asp_sessions where entreprise_id = 'bbbbbbbb-0000-0000-0000-000000000000';
select pg_temp.deconnecter();
select is((select nom from public.asp_codes where entreprise_id = 'bbbbbbbb-0000-0000-0000-000000000000'), 'Agent B',
  'admin A ne modifie pas un code de B');
select is((select count(*)::int from public.asp_sessions where entreprise_id = 'bbbbbbbb-0000-0000-0000-000000000000'), 1,
  'admin A ne supprime pas un chantier de B');

select pg_temp.connecter('00000000-0000-0000-0000-00000000000b');
select is(pg_temp.lignes_hors('bbbbbbbb-0000-0000-0000-000000000000'), 0, 'admin B ne voit aucune ligne de A');
select pg_temp.deconnecter();

-- Un e-mail non confirmé ne donne aucun droit, même inscrit comme admin.
select pg_temp.connecter('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.asp_codes), 0, 'compte non confirmé : aucun code visible');
select is(public.asp_est_admin(), false, 'compte non confirmé : pas administrateur');
select pg_temp.deconnecter();

-- Le super-administrateur voit les deux entreprises.
select pg_temp.connecter('00000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.asp_entreprises), 2, 'le super-admin voit les deux entreprises');
select pg_temp.deconnecter();

-- Sans compte (clé publique) : aucune table lisible, le code d'accès ne donne que sa propre entreprise.
set local role anon;
select throws_ok($$ select count(*) from public.asp_codes $$, '42501', null, 'anon ne lit pas les codes');
reset role;
select is(
  (public.asp_verifier_code((select code from public.asp_codes where nom = 'Agent A')) ->> 'ok')::boolean,
  true, 'le code de A est accepté');

select * from finish(true);
rollback;
