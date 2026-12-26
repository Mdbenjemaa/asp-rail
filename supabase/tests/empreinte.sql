-- Empreinte du schéma ASP Rail : une ligne par objet (tables, colonnes, contraintes, index, fonctions et leurs
-- droits, règles RLS, déclencheurs, espaces de stockage). Les mêmes lignes sur la base de production et sur une
-- base recréée depuis supabase/migrations veulent dire qu'il n'y a pas d'écart.
-- Lecture seule. Usage : scripts/ecart_schema.sh (compare la production et une base locale).
with objets as (
  select 'table ' || n.nspname || '.' || c.relname || ' rls=' || c.relrowsecurity as l
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public','asp_org') and c.relkind = 'r'
  union all
  select 'colonne ' || n.nspname || '.' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
         || case when a.attnotnull then ' not null' else '' end
         || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '')
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where n.nspname in ('public','asp_org') and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
  union all
  select 'contrainte ' || n.nspname || '.' || c.relname || '.' || k.conname || ' ' || pg_get_constraintdef(k.oid)
  from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public','asp_org')
  union all
  select 'index ' || pg_get_indexdef(i.indexrelid)
  from pg_index i join pg_class c on c.oid = i.indrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public','asp_org')
  union all
  select 'fonction ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
         || ' definer=' || p.prosecdef
         || ' config=' || coalesce(array_to_string(p.proconfig, ';'), '')
         || ' corps=' || md5(regexp_replace(p.prosrc, '\s+', ' ', 'g'))
         || ' droits=' || coalesce((select string_agg(distinct x.grantee::regrole::text, ',' order by x.grantee::regrole::text)
                                    from aclexplode(p.proacl) x where x.privilege_type = 'EXECUTE'), 'defaut')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public','asp_org')
  union all
  select 'regle ' || schemaname || '.' || tablename || '.' || policyname || ' ' || cmd || ' ' || array_to_string(roles, ',')
         || ' using=' || coalesce(qual, '') || ' check=' || coalesce(with_check, '')
  from pg_policies where schemaname in ('public','asp_org') or (schemaname = 'storage' and policyname like 'asp%')
  union all
  select 'declencheur ' || n.nspname || '.' || c.relname || '.' || t.tgname || ' ' || pg_get_triggerdef(t.oid)
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public','asp_org') and not t.tgisinternal
  union all
  select 'schema ' || n.nspname || ' droits=' || coalesce(n.nspacl::text,'defaut')
  from pg_namespace n where n.nspname='asp_org'
  union all
  select 'privileges ' || n.nspname || '.' || c.relname || ' droits=' || coalesce(c.relacl::text,'defaut')
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='asp_org' and c.relkind in ('r','S')
  union all
  select 'stockage ' || id || ' public=' || public || ' taille=' || coalesce(file_size_limit::text, '')
         || ' types=' || coalesce(array_to_string(allowed_mime_types, ','), '')
  from storage.buckets where id like 'asp-%'
)
select regexp_replace(l, '\s+', ' ', 'g') as l from objets order by 1;
