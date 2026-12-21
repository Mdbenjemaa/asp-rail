-- État des droits réellement accordés. À exécuter sur le projet de préproduction identifié.
-- Aucune lecture des données des agents. Les fonctions de service ne sont pas appelées.
begin transaction read only;
set local statement_timeout = '10s';
set local search_path = pg_catalog;
with attendues(signature) as (
  values ('public.asp_svc_archive(text,text)'),
         ('public.asp_svc_invitation(text)'),
         ('public.asp_svc_terminer(uuid)'),
         ('public.asp_svc_doc_lien(text,uuid)'),
         ('public.asp_svc_doc_depot(text)'),
         ('public.asp_svc_doc_partage(text,uuid,uuid,uuid)'),
         ('public.asp_svc_doc_retirer(text,uuid)')
  union all
  select 'public.asp_svc_archive_v2(text,text,text)'
    where to_regprocedure('public.asp_proprietaire_concorde(text,text)') is not null
), droits(objet, conforme) as (
  select 'EXECUTE service_role ' || signature,
    coalesce(has_function_privilege('service_role',to_regprocedure(signature),'EXECUTE'),false)
  from attendues
  union all
  select 'aucun accès client aux fonctions de service', not exists (
    select 1 from pg_proc p where p.pronamespace='public'::regnamespace and left(p.proname,8)='asp_svc_'
      and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))
  )
  union all
  select 'RLS sur toutes les tables ASP', exists (
    select from pg_class where relnamespace='public'::regnamespace and relname='asp_codes' and relrowsecurity
  ) and not exists (
    select from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p')
      and left(relname,4)='asp_' and not relrowsecurity
  )
  union all
  select 'USAGE service_role public', has_schema_privilege('service_role','public','USAGE')
  union all
  select 'INSERT service_role archives', has_table_privilege('service_role',to_regclass('public.asp_archives'),'INSERT')
  union all
  select 'INSERT service_role documents', has_table_privilege('service_role',to_regclass('public.asp_documents'),'INSERT')
  union all
  select 'UPDATE service_role retrait', has_column_privilege('service_role',to_regclass('public.asp_documents'),'retire_le','UPDATE')
  union all
  select 'SELECT service_role filtres de retrait',
    has_column_privilege('service_role',to_regclass('public.asp_documents'),'id','SELECT') and
    has_column_privilege('service_role',to_regclass('public.asp_documents'),'retire_le','SELECT')
  union all
  select 'service_role effectif sous RLS (contrôler les politiques sinon)', exists (
    select from pg_roles where rolname='service_role' and rolbypassrls
  )
  union all
  select 'pgTAP installé', exists (select from pg_extension where extname='pgtap')
)
select objet, case when conforme then 'OK' else 'À VÉRIFIER' end as etat from droits order by objet;
rollback;
