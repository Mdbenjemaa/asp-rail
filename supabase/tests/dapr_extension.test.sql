begin;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
select no_plan();
insert into public.asp_entreprises(id,nom) values ('da000000-0000-0000-0000-000000000001','DAPR Test A'),('da000000-0000-0000-0000-000000000002','DAPR Test B');
insert into auth.users(id,email,email_confirmed_at,phone,phone_confirmed_at,aud,role) values
 ('da100000-0000-0000-0000-000000000001','dapr-admin@test.invalid',now(),null,null,'authenticated','authenticated'),
 ('da100000-0000-0000-0000-000000000002','dapr-agent@test.invalid',now(),'+33600000011',now(),'authenticated','authenticated'),
 ('da100000-0000-0000-0000-000000000003','dapr-chef@test.invalid',now(),null,null,'authenticated','authenticated'),
 ('da100000-0000-0000-0000-000000000004','dapr-exploit@test.invalid',now(),null,null,'authenticated','authenticated'),
 ('da100000-0000-0000-0000-000000000005','dapr-extern@test.invalid',now(),null,null,'authenticated','authenticated'),
 ('da100000-0000-0000-0000-000000000006','dapr-super@test.invalid',now(),null,null,'authenticated','authenticated'),
 ('da100000-0000-0000-0000-000000000007','dapr-sans-tel@test.invalid',now(),null,null,'authenticated','authenticated');
insert into public.asp_entreprise_admins(entreprise_id,email) values ('da000000-0000-0000-0000-000000000001','dapr-admin@test.invalid');
insert into public.asp_admins(email) values ('dapr-super@test.invalid');
insert into asp_org.agences(id,entreprise_id,nom) values
 ('da200000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','Agence A'),
 ('da200000-0000-0000-0000-000000000002','da000000-0000-0000-0000-000000000002','Agence B');
insert into asp_org.equipes(id,entreprise_id,agence_id,nom) values
 ('da300000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','Groupe A'),
 ('da300000-0000-0000-0000-000000000002','da000000-0000-0000-0000-000000000002','da200000-0000-0000-0000-000000000002','Groupe B');
insert into asp_org.membres(id,entreprise_id,agence_id,equipe_id,user_id,nom,role) values
 ('da400000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','da300000-0000-0000-0000-000000000001','da100000-0000-0000-0000-000000000002','Agent','agent'),
 ('da400000-0000-0000-0000-000000000002','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','da300000-0000-0000-0000-000000000001','da100000-0000-0000-0000-000000000003','Chef','chef'),
 ('da400000-0000-0000-0000-000000000003','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001',null,'da100000-0000-0000-0000-000000000004','Exploit','exploitation'),
 ('da400000-0000-0000-0000-000000000004','da000000-0000-0000-0000-000000000002','da200000-0000-0000-0000-000000000002','da300000-0000-0000-0000-000000000002','da100000-0000-0000-0000-000000000005','Externe','chef'),
 ('da400000-0000-0000-0000-000000000005','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','da300000-0000-0000-0000-000000000001','da100000-0000-0000-0000-000000000007','Agent sans téléphone','agent');
create function pg_temp.connecter(p_id uuid) returns void language plpgsql as $$begin perform set_config('request.jwt.claims',json_build_object('sub',p_id,'role','authenticated')::text,true);perform set_config('role','authenticated',true);end$$;
create function pg_temp.deconnecter() returns void language plpgsql as $$begin perform set_config('role','postgres',true);perform set_config('request.jwt.claims','',true);end$$;
create function pg_temp.lire() returns jsonb language sql as $$select public.asp_org_dapr('da000000-0000-0000-0000-000000000001','2026-12-29')$$;
create function pg_temp.cfg(a text) returns jsonb language sql as $$select public.asp_org_dapr_action(a,'{"entreprise_id":"da000000-0000-0000-0000-000000000001","actif":true}')$$;
create function pg_temp.m(a text,r int,extra jsonb default '{}') returns jsonb language sql as $$select public.asp_org_dapr_action(a,jsonb_build_object('id','da600000-0000-0000-0000-000000000001','revision',r)||extra)$$;
select ok(not has_table_privilege('authenticated','asp_org.dapr_mission','select'),'tables privées');
select ok(not has_function_privilege('anon','public.asp_org_dapr(uuid,date)','execute'),'aucun accès anonyme');
select pg_temp.connecter('da100000-0000-0000-0000-000000000001');
select is(pg_temp.lire()->>'actif','false','extension désactivée par défaut');
select throws_ok($$select pg_temp.cfg('activer')$$,'42501',null,'admin ne peut ouvrir avant autorisation');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000006');
select lives_ok($$select pg_temp.cfg('autoriser')$$,'plateforme autorise extension');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.cfg('activer')$$,'administrateur active extension');
select is(jsonb_array_length(pg_temp.lire()->'agents'),0,'admin seul n’accède pas aux agents de dispatch');
select pg_temp.deconnecter();
insert into asp_org.dapr_boitier(id,entreprise_id,agence_id,numero,type) values
 ('da500000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-001','Test'),
 ('da500000-0000-0000-0000-000000000002','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-002','Test');
insert into asp_org.dapr_mission(id,entreprise_id,agence_id,equipe_id,agent_id,agent_nom,boitier_id,jour,chantier,ligne,voie,pk_depart,pk_cible,mouvement,cree_par)
values ('da600000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','da300000-0000-0000-0000-000000000001','da100000-0000-0000-0000-000000000002','Agent','da500000-0000-0000-0000-000000000001','2026-12-29','Exercice','123456','Zone','Dépôt','1+000','installer','da100000-0000-0000-0000-000000000004');
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select is(public.asp_org_dapr_action('affecter','{"entreprise_id":"da000000-0000-0000-0000-000000000001","jour":"2026-12-29","chantier":"Exercice","ligne":"123456","voie":"Zone","groupe_dispatch":"Fictif","items":[{"membre_id":"da400000-0000-0000-0000-000000000005","boitier_id":"da500000-0000-0000-0000-000000000002","pk_depart":"Dépôt","pk_cible":"1+050","mouvement":"installer"}]}')->>'nombre','1','exploitation affecte un mouvement via le répertoire ASP');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000002');
select is(jsonb_array_length(pg_temp.lire()->'missions'),1,'agent vérifié voit sa mission');
select is(pg_temp.m('demarrer',1)->>'statut','en_cours','agent démarre sa mission');
select throws_ok($$select pg_temp.m('demarrer',1)$$,'40001',null,'version périmée refusée');
select lives_ok($$select pg_temp.m('reserver_photo',2)$$,'réserve preuve privée');
select pg_temp.deconnecter();
insert into storage.objects(bucket_id,name,metadata) select 'asp-dapr-photos',chemin,'{"size":200,"mimetype":"image/jpeg"}'::jsonb from asp_org.dapr_photo;
create function pg_temp.photo_id() returns uuid language sql security definer set search_path='' as $$select id from asp_org.dapr_photo where mission_id='da600000-0000-0000-0000-000000000001'$$;
select pg_temp.connecter('da100000-0000-0000-0000-000000000002');
select is(pg_temp.m('transmettre',2,jsonb_build_object('photo_id',pg_temp.photo_id(),'confirme',true,'numero_lu','FICT-001','pk_constate','1+000','anomalie',true,'note','Test fictif'))->>'statut','anomalie','preuve et anomalie transmises');
select throws_ok($$select pg_temp.m('controler',3)$$,'42501',null,'pas d’auto-contrôle');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000007');
select is(jsonb_array_length(pg_temp.lire()->'missions'),0,'agent sans téléphone ne voit aucune mission');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000005');
select throws_ok($$ select pg_temp.lire() $$,'42501',null,'entreprise extérieure bloquée');
select throws_ok($$ select pg_temp.m('controler',3) $$,'42501',null,'mission extérieure inaccessible');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000003');
select is(pg_temp.m('controler',3)->>'statut','controle','chef contrôle administrativement');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select is(pg_temp.m('cloturer',4)->>'statut','cloture','exploitation clôture administrativement');
select pg_temp.deconnecter();
select is((select etat from asp_org.dapr_boitier where id='da500000-0000-0000-0000-000000000001'),'anomalie','clôture ne remet pas en service un boîtier signalé');

-- Situations multi-voies : seul exploitation peut créer les fiches ; l'agent voit ensuite son mouvement.
create function pg_temp.situation(rev int, conf boolean) returns jsonb language sql as $$
 select jsonb_build_object('entreprise_id','da000000-0000-0000-0000-000000000001','agence_id','da200000-0000-0000-0000-000000000001',
 'situation',jsonb_build_object('id','da700000-0000-0000-0000-000000000001','agence_id','da200000-0000-0000-0000-000000000001','jour','2026-12-30','chantier','Exercice fictif','reference','TEST sans usage terrain','revision',rev,'etat','brouillon',
 'voies',jsonb_build_array(jsonb_build_object('id','da800000-0000-0000-0000-000000000001','nom','Voie test','ligne','123456','sens','croissant','role','annoncee','debut','1+000','fin','1+100','longueur','100','poa','0+990','rearmement','')),
 'placements',jsonb_build_array(jsonb_build_object('id','da900000-0000-0000-0000-000000000001','voie_id','da800000-0000-0000-0000-000000000001','type','Test','numero','FICT-002','boitier_id','da500000-0000-0000-0000-000000000002','pk','1+050','pk_depart','Dépôt','mouvement','installer','membre_id','da400000-0000-0000-0000-000000000001','groupe','Fictif','consigne','Exercice','confirme',conf))));
$$;
select ok(not has_table_privilege('authenticated','asp_org.dapr_situation','select'),'situations privées');
select ok(not has_function_privilege('anon','public.asp_org_dapr_situation(text,jsonb)','execute'),'situation anonyme interdite');
select pg_temp.connecter('da100000-0000-0000-0000-000000000003');
select throws_ok($$ select public.asp_org_dapr_situation('sauver',pg_temp.situation(0,false)) $$,'42501',null,'chef ne prépare pas la situation');
select throws_ok($$select public.asp_org_dapr_action('affecter','{"entreprise_id":"da000000-0000-0000-0000-000000000001","jour":"2026-12-30","chantier":"Exercice","ligne":"123456","voie":"Zone","items":[{"membre_id":"da400000-0000-0000-0000-000000000001","boitier_id":"da500000-0000-0000-0000-000000000002","pk_depart":"Dépôt","pk_cible":"1+050","mouvement":"installer"}]}')$$,'42501',null,'chef ne crée plus de mouvements');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select is(public.asp_org_dapr_situation('sauver',pg_temp.situation(0,false))->>'revision','1','brouillon enregistré');
select throws_ok($$select public.asp_org_dapr_situation('affecter',pg_temp.situation(1,false))$$,'22023',null,'aucune affectation sans PK confirmé');
select throws_ok($$select public.asp_org_dapr_situation('sauver',pg_temp.situation(0,true))$$,'40001',null,'révision dépassée bloquée');
select is(public.asp_org_dapr_situation('affecter',pg_temp.situation(1,true))->>'etat','affecte','matériel confirmé génère une mission');
select throws_ok($$select public.asp_org_dapr_situation('affecter',pg_temp.situation(2,true))$$,'40001',null,'impossible de recréer les fiches');
select is(jsonb_array_length(public.asp_org_dapr('da000000-0000-0000-0000-000000000001','2026-12-30')->'missions'),1,'un seul mouvement créé');
select is(jsonb_array_length(public.asp_org_dapr_situation('lire','{"entreprise_id":"da000000-0000-0000-0000-000000000001","agence_id":"da200000-0000-0000-0000-000000000001","jour":"2026-12-30"}')),1,'exploitation relit la situation du jour');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000002');
select is(jsonb_array_length(public.asp_org_dapr('da000000-0000-0000-0000-000000000001','2026-12-30')->'missions'),1,'agent vérifié voit la nouvelle fiche');
select throws_ok($$select public.asp_org_dapr_situation('lire','{"entreprise_id":"da000000-0000-0000-0000-000000000001","agence_id":"da200000-0000-0000-0000-000000000001","jour":"2026-12-30"}')$$,'42501',null,'agent ne lit pas la planification interne exploitation');
select pg_temp.deconnecter();
select * from finish();
rollback;
