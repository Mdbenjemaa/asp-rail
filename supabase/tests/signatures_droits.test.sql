-- Contrôle des privilèges du client, sans données réelles ni écriture de signatures.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(8);
select ok(has_table_privilege('authenticated','public.asp_doc_signatures','select'), 'admin authentifié peut lire sous RLS');
select ok(not has_table_privilege('authenticated','public.asp_doc_signatures','insert'), 'aucune insertion directe authentifiée');
select ok(not has_table_privilege('authenticated','public.asp_doc_signatures','update'), 'aucune modification directe authentifiée');
select ok(not has_table_privilege('authenticated','public.asp_doc_signatures','delete'), 'aucune suppression directe authentifiée');
select ok(not has_table_privilege('authenticated','public.asp_doc_signatures','truncate'), 'aucun TRUNCATE authentifié');
select ok(not has_table_privilege('anon','public.asp_doc_signatures','select'), 'anon ne lit pas la table des signatures');
select ok(not has_function_privilege('anon','public.asp_doc_signer(text,uuid,text)','execute'), 'ancienne signature interdite');
select ok(has_function_privilege('anon','public.asp_doc_signer_v2(text,uuid,text,text)','execute'), 'signature v2 conservée');
select * from finish(true);
rollback;
