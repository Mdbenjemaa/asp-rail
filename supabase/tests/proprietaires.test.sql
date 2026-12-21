-- Données fictives, uniquement sur une base de test isolée après migration v2.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(12);
insert into public.asp_entreprises(id,nom) values ('aaaaaaaa-1111-4000-8000-000000000001','Test attribution');
insert into public.asp_codes(id,entreprise_id,nom,code) values
 ('aaaaaaaa-1111-4000-8000-000000000002','aaaaaaaa-1111-4000-8000-000000000001','Homonyme','TESTAAAA'),
 ('bbbbbbbb-1111-4000-8000-000000000002','aaaaaaaa-1111-4000-8000-000000000001','Homonyme','TESTBBBB');
insert into public.asp_doc_chantiers(id,nom,entreprise_id)
 values ('aaaaaaaa-1111-4000-8000-000000000003','Test attribution','aaaaaaaa-1111-4000-8000-000000000001');
insert into public.asp_doc_membres(chantier_id,code_id,entreprise_id)
 select 'aaaaaaaa-1111-4000-8000-000000000003',id,entreprise_id from public.asp_codes where code in ('TESTAAAA','TESTBBBB');
insert into public.asp_documents(id,entreprise_id,chantier_id,titre,categorie,chemin,nom_fichier,type,taille,ajoute_par,a_signer) values
 ('aaaaaaaa-1111-4000-8000-000000000004','aaaaaaaa-1111-4000-8000-000000000001','aaaaaaaa-1111-4000-8000-000000000003','Test','autre','test-p003/test.pdf','test.pdf','application/pdf',150,'Test',true);

select set_config('test.auteur',public.asp_verifier_code('TESTAAAA')->>'proprietaire',true);
select set_config('test.doc','aaaaaaaa-1111-4000-8000-000000000004',true);
select is(current_setting('test.auteur'),'aaaaaaaa-1111-4000-8000-000000000001/aaaaaaaa-1111-4000-8000-000000000002','identité issue du code vérifié');
set local role anon;
select is(public.asp_doc_lu_v2('TESTBBBB',current_setting('test.doc')::uuid,current_setting('test.auteur'))->>'raison','identite','lecture de A bloquée sous B');
select is(public.asp_doc_signer_v2('TESTBBBB',current_setting('test.doc')::uuid,'data:image/png;base64,QUJD',current_setting('test.auteur'))->>'raison','identite','signature de A bloquée sous B sur le même document');
select is(public.asp_doc_signer_v2('TESTAAAA',current_setting('test.doc')::uuid,'data:image/png;base64,QUJD',null)->>'raison','identite','signature sans propriétaire suspendue');
select is(public.asp_doc_lu_v2('TESTAAAA',current_setting('test.doc')::uuid,current_setting('test.auteur'))->>'ok','true','lecture de A');
select is(public.asp_doc_signer_v2('TESTAAAA',current_setting('test.doc')::uuid,'data:image/png;base64,QUJD',current_setting('test.auteur'))->>'ok','true','signature de A');
select is(public.asp_doc_signer_v2('TESTAAAA',current_setting('test.doc')::uuid,'data:image/png;base64,QUJD',current_setting('test.auteur'))->>'ok','true','reprise idempotente');
reset role;
select is((select count(*)::int from public.asp_doc_signatures where document_id=current_setting('test.doc')::uuid),1,'une signature conservée');
select is((select code_id::text from public.asp_doc_signatures where document_id=current_setting('test.doc')::uuid),'aaaaaaaa-1111-4000-8000-000000000002','signature attribuée à A');
select is(has_function_privilege('anon','public.asp_doc_signer(text,uuid,text)','execute'),false,'pas de reprise ancienne par le mobile');
set local role service_role;
select is(public.asp_svc_archive_v2('TESTBBBB','dossier-test',current_setting('test.auteur'))->>'raison','identite','archive de A bloquée sous B');
select is(public.asp_svc_archive_v2('TESTAAAA','dossier-test',current_setting('test.auteur'))->>'code_id','aaaaaaaa-1111-4000-8000-000000000002','archive rendue au code de A');
reset role;
select * from finish(true);
rollback;
