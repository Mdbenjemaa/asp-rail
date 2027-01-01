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
-- Les codes sont uniques par entreprise. Même code externe sans relation.
insert into asp_org.materiel_terrain(id,entreprise_id,agence_id,code,nom,genre,provenance,proprietaire,lieu,chantier) values
 ('da510000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-001','Boîtier fictif loué','DAPR','location','Loueur fictif','Dépôt A','Exercice'),
 ('da510000-0000-0000-0000-000000000002','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-002','Boîtier fictif','DAPR','propriete','','Dépôt A','Exercice'),
 ('da510000-0000-0000-0000-000000000003','da000000-0000-0000-0000-000000000002','da200000-0000-0000-0000-000000000002','FICT-001','Autre entreprise','DAPR','propriete','','Dépôt B','Exercice');
create function pg_temp.mat(a text,id uuid,r int,p jsonb default '{}') returns jsonb language sql as $$
 select public.asp_org_materiel_terrain_action(a,jsonb_build_object('entreprise_id','da000000-0000-0000-0000-000000000001','id',id,'revision',r,'requete_id',gen_random_uuid(),'acteur_attendu',auth.uid())||p)
$$;
create function pg_temp.mat_revision(i uuid) returns int language sql security definer set search_path='' as $$select revision from asp_org.materiel_terrain where id=i$$;
create function pg_temp.mat_remise(i uuid) returns uuid language sql security definer set search_path='' as $$select id from asp_org.materiel_terrain_remise where materiel_id=i and statut='attente'$$;
insert into asp_org.dapr_boitier(id,entreprise_id,agence_id,numero,type) values
 ('da500000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-001','Test'),
 ('da500000-0000-0000-0000-000000000002','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-002','Test');
insert into asp_org.dapr_mission(id,entreprise_id,agence_id,equipe_id,agent_id,agent_nom,boitier_id,jour,chantier,ligne,voie,pk_depart,pk_cible,mouvement,cree_par)
values ('da600000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','da300000-0000-0000-0000-000000000001','da100000-0000-0000-0000-000000000002','Agent','da500000-0000-0000-0000-000000000001','2026-12-29','Exercice','123456','Zone','Dépôt','1+000','installer','da100000-0000-0000-0000-000000000004');
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select is(public.asp_org_dapr_action('affecter','{"entreprise_id":"da000000-0000-0000-0000-000000000001","jour":"2026-12-29","chantier":"Exercice","ligne":"123456","voie":"Zone","groupe_dispatch":"Fictif","items":[{"membre_id":"da400000-0000-0000-0000-000000000005","boitier_id":"da500000-0000-0000-0000-000000000002","pk_depart":"Dépôt","pk_cible":"1+050","mouvement":"installer"}]}')->>'nombre','1','exploitation affecte un mouvement via le répertoire ASP');
select lives_ok($$ select pg_temp.mat('remise','da510000-0000-0000-0000-000000000001',pg_temp.mat_revision('da510000-0000-0000-0000-000000000001'),'{"membre_id":"da400000-0000-0000-0000-000000000001","lieu":"Dépôt A","chantier":"Exercice","note":"Remise nominative fictive","constat":"non_controle"}') $$,'remise en attente avant rapport DAPR');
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
select throws_ok($$select pg_temp.m('transmettre',2,jsonb_build_object('photo_id',pg_temp.photo_id(),'confirme',true,'numero_lu','FICT-001','pk_constate','1+000','anomalie',true,'note','Test fictif'))$$,'40001',null,'rejeu du rapport refusé');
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


select is((select etat from asp_org.materiel_terrain where id='da510000-0000-0000-0000-000000000001'),'anomalie','anomalie du même matériel dans le registre');
select is((select count(*)::int from asp_org.materiel_terrain_anomalie where materiel_id='da510000-0000-0000-0000-000000000001' and statut='ouverte'),1,'un signalement partagé');
select is((select count(*)::int from asp_org.materiel_terrain_journal where materiel_id='da510000-0000-0000-0000-000000000001' and evenement='anomalie_dapr'),1,'un événement partagé et tracé');
select ok((select detenteur is null from asp_org.materiel_terrain where id='da510000-0000-0000-0000-000000000001'),'rapport DAPR ne transfère pas la détention');
select is((select etat from asp_org.materiel_terrain where id='da510000-0000-0000-0000-000000000003'),'stock','même code autre entreprise intact');
select pg_temp.connecter('da100000-0000-0000-0000-000000000002');
select throws_ok($$select pg_temp.mat('confirmer','da510000-0000-0000-0000-000000000001',pg_temp.mat_revision('da510000-0000-0000-0000-000000000001'),jsonb_build_object('remise_id',pg_temp.mat_remise('da510000-0000-0000-0000-000000000001')))$$,'40001',null,'remise en attente devenue obsolète, même avec révision actualisée');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select lives_ok($$select pg_temp.mat('annuler','da510000-0000-0000-0000-000000000001',pg_temp.mat_revision('da510000-0000-0000-0000-000000000001'),jsonb_build_object('remise_id',pg_temp.mat_remise('da510000-0000-0000-0000-000000000001'),'note','Annulation administrative'))$$,'responsable annule la remise obsolète');
select throws_ok($$select pg_temp.mat('remise','da510000-0000-0000-0000-000000000001',pg_temp.mat_revision('da510000-0000-0000-0000-000000000001'),'{"membre_id":"da400000-0000-0000-0000-000000000001","lieu":"Dépôt A","chantier":"Exercice","note":"Nouvelle remise","constat":"non_controle"}')$$,'42501',null,'nouvelle remise refusée');
select lives_ok($$select pg_temp.mat('signaler','da510000-0000-0000-0000-000000000002',pg_temp.mat_revision('da510000-0000-0000-0000-000000000002'),'{"note":"Anomalie fictive registre"}')$$,'signalement depuis le registre');
select pg_temp.deconnecter();
select is((select etat from asp_org.dapr_boitier where id='da500000-0000-0000-0000-000000000002'),'anomalie','DAPR voit le signalement du registre');
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
create function pg_temp.dispatch(m text) returns jsonb language sql as $$
 select public.asp_org_dapr_action('affecter',jsonb_build_object('entreprise_id','da000000-0000-0000-0000-000000000001','jour','2026-12-30','chantier','Exercice','ligne','123456','voie','Zone','items',jsonb_build_array(jsonb_build_object('membre_id','da400000-0000-0000-0000-000000000001','boitier_id','da500000-0000-0000-0000-000000000002','pk_depart','Dépôt','pk_cible','1+050','mouvement',m))))
$$;
select throws_ok($$select pg_temp.dispatch('installer')$$,'22023',null,'un matériel signalé au registre ne peut recevoir un nouvel ordre de pose');
select lives_ok($$select pg_temp.dispatch('recuperer')$$,'constat de récupération logistique autorisé');
select pg_temp.deconnecter();
select is((select etat from asp_org.materiel_terrain where id='da510000-0000-0000-0000-000000000002'),'anomalie','récupération planifiée ne remet pas en stock');

-- Les identifiants sont stables et les fonctions de liaison ne sont pas exposées.
select ok(not has_function_privilege('authenticated','asp_org.dapr_anomalie_vers_materiel(asp_org.dapr_rapport)','execute'),'helper de liaison non invocable');
select ok(not has_function_privilege('anon','asp_org.logistique_verrou(uuid)','execute'),'verrou interne seulement');
select is((select materiel_id::text from asp_org.dapr_boitier where id='da500000-0000-0000-0000-000000000001'),'da510000-0000-0000-0000-000000000001','lien stable par identifiant de même périmètre');
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select is((select b->>'etat_registre' from jsonb_array_elements(pg_temp.lire()->'boitiers') b where b->>'numero'='FICT-001'),'anomalie','parc DAPR expose seulement l’état du registre');
select pg_temp.deconnecter();
create function pg_temp.anomalie_mat(i uuid) returns uuid language sql security definer set search_path='' as $$select id from asp_org.materiel_terrain_anomalie where materiel_id=i and statut='ouverte' order by cree_le limit 1$$;
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select lives_ok($$select pg_temp.mat('cloturer_anomalie','da510000-0000-0000-0000-000000000001',pg_temp.mat_revision('da510000-0000-0000-0000-000000000001'),jsonb_build_object('anomalie_id',pg_temp.anomalie_mat('da510000-0000-0000-0000-000000000001'),'note','Traitement administratif documenté'))$$,'clôture du signalement distincte de réintégration');
select pg_temp.deconnecter();
select is((select etat from asp_org.dapr_boitier where id='da500000-0000-0000-0000-000000000001'),'anomalie','clôture administrative ne libère pas');
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select lives_ok($$select pg_temp.mat('reintegrer','da510000-0000-0000-0000-000000000001',pg_temp.mat_revision('da510000-0000-0000-0000-000000000001'),'{"note":"Réintégration logistique explicite fictive"}')$$,'réintégration distincte et explicite');
select pg_temp.deconnecter();
select is((select etat from asp_org.dapr_boitier where id='da500000-0000-0000-0000-000000000001'),'reserve','registre et parc concordent après réintégration');
-- Un boîtier confié à un agent reste détenu par lui après un constat DAPR.
insert into asp_org.materiel_terrain(id,entreprise_id,agence_id,code,nom,genre,provenance,proprietaire,lieu,chantier) values
 ('da510000-0000-0000-0000-000000000004','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-003','Boîtier fictif','DAPR','propriete','','Dépôt A','Exercice');
insert into asp_org.dapr_boitier(id,entreprise_id,agence_id,numero,type) values
 ('da500000-0000-0000-0000-000000000003','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-003','Test'),
 ('da500000-0000-0000-0000-000000000004','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','FICT-004','Test');
insert into asp_org.dapr_mission(id,entreprise_id,agence_id,equipe_id,agent_id,agent_nom,boitier_id,jour,chantier,ligne,voie,pk_depart,pk_cible,mouvement,cree_par)
 values ('da600000-0000-0000-0000-000000000003','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','da300000-0000-0000-0000-000000000001','da100000-0000-0000-0000-000000000002','Agent','da500000-0000-0000-0000-000000000003','2026-12-29','Exercice','123456','Zone','Dépôt','1+000','installer','da100000-0000-0000-0000-000000000004'),
 ('da600000-0000-0000-0000-000000000004','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000001','da300000-0000-0000-0000-000000000001','da100000-0000-0000-0000-000000000002','Agent','da500000-0000-0000-0000-000000000004','2026-12-29','Exercice','123456','Zone','Dépôt','1+000','installer','da100000-0000-0000-0000-000000000004');
create function pg_temp.mission(a text,i uuid,r int,p jsonb default '{}') returns jsonb language sql as $$select public.asp_org_dapr_action(a,jsonb_build_object('id',i,'revision',r)||p)$$;
create function pg_temp.photo_m(i uuid) returns uuid language sql security definer set search_path='' as $$select id from asp_org.dapr_photo where mission_id=i$$;
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select lives_ok($$select pg_temp.mat('remise','da510000-0000-0000-0000-000000000004',pg_temp.mat_revision('da510000-0000-0000-0000-000000000004'),'{"membre_id":"da400000-0000-0000-0000-000000000001","lieu":"Dépôt A","chantier":"Exercice","note":"Remise fictive","constat":"non_controle"}')$$,'émission de la remise du boîtier');
select pg_temp.deconnecter();
select pg_temp.connecter('da100000-0000-0000-0000-000000000002');
select lives_ok($$select pg_temp.mat('confirmer','da510000-0000-0000-0000-000000000004',pg_temp.mat_revision('da510000-0000-0000-0000-000000000004'),jsonb_build_object('remise_id',pg_temp.mat_remise('da510000-0000-0000-0000-000000000004')))$$,'agent reçoit le matériel');
select lives_ok($$select pg_temp.mission('reserver_photo','da600000-0000-0000-0000-000000000003',1)$$,'réserver constat matériel confié');
select lives_ok($$select pg_temp.mission('reserver_photo','da600000-0000-0000-0000-000000000004',1)$$,'réserve constat du boîtier sans fiche de registre');
select pg_temp.deconnecter();
insert into storage.objects(bucket_id,name,metadata) select 'asp-dapr-photos',chemin,'{"size":200,"mimetype":"image/jpeg"}'::jsonb from asp_org.dapr_photo where mission_id in ('da600000-0000-0000-0000-000000000003','da600000-0000-0000-0000-000000000004');
select pg_temp.connecter('da100000-0000-0000-0000-000000000002');
select lives_ok($$select pg_temp.mission('transmettre','da600000-0000-0000-0000-000000000003',1,jsonb_build_object('photo_id',pg_temp.photo_m('da600000-0000-0000-0000-000000000003'),'confirme',true,'numero_lu','FICT-003','pk_constate','1+000','anomalie',true,'note','Constat fictif'))$$,'constat DAPR du matériel confié');
select lives_ok($$select pg_temp.mission('transmettre','da600000-0000-0000-0000-000000000004',1,jsonb_build_object('photo_id',pg_temp.photo_m('da600000-0000-0000-0000-000000000004'),'confirme',true,'numero_lu','FICT-004','pk_constate','1+000','anomalie',true,'note','Constat antérieur à la fiche'))$$,'rapport possible sur parc indépendant');
select lives_ok($$select pg_temp.mat('restitution','da510000-0000-0000-0000-000000000004',pg_temp.mat_revision('da510000-0000-0000-0000-000000000004'),'{"lieu":"Dépôt A","chantier":"Exercice","note":"Retour matériel signalé","constat":"non_controle"}')$$,'agent peut restituer le matériel signalé');
select pg_temp.deconnecter();
select is((select detenteur::text from asp_org.materiel_terrain where id='da510000-0000-0000-0000-000000000004'),'da100000-0000-0000-0000-000000000002','détention conservée jusqu’à accusé de réception');
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select lives_ok($$select pg_temp.mat('confirmer','da510000-0000-0000-0000-000000000004',pg_temp.mat_revision('da510000-0000-0000-0000-000000000004'),jsonb_build_object('remise_id',pg_temp.mat_remise('da510000-0000-0000-0000-000000000004')))$$,'responsable accuse réception du retour');
select lives_ok($$select pg_temp.mat('creer','da510000-0000-0000-0000-000000000005',1,'{"agence_id":"da200000-0000-0000-0000-000000000001","code":"FICT-004","nom":"Fiche ajoutée après déclaration","genre":"DAPR","provenance":"location","proprietaire":"Loueur fictif","lieu":"Dépôt","chantier":"Exercice"}')$$,'création d’une fiche matériel après rapport DAPR');
select pg_temp.deconnecter();
select is((select etat from asp_org.materiel_terrain where id='da510000-0000-0000-0000-000000000004'),'anomalie','restitution conserve le blocage');
select ok((select detenteur is null from asp_org.materiel_terrain where id='da510000-0000-0000-0000-000000000004'),'détention libérée par réception explicite');
select is((select etat from asp_org.materiel_terrain where entreprise_id='da000000-0000-0000-0000-000000000001' and code='FICT-004'),'anomalie','fiche tardive récupère le constat antérieur');
select is((select count(*)::int from asp_org.materiel_terrain_anomalie z join asp_org.materiel_terrain t on t.id=z.materiel_id where t.code='FICT-004'),1,'constat antérieur importé une fois');
insert into asp_org.agences(id,entreprise_id,nom) values ('da200000-0000-0000-0000-000000000003','da000000-0000-0000-0000-000000000001','Autre agence');
insert into asp_org.materiel_terrain(id,entreprise_id,agence_id,code,nom,genre,provenance,lieu,chantier) values
 ('da510000-0000-0000-0000-000000000006','da000000-0000-0000-0000-000000000001','da200000-0000-0000-0000-000000000003','FICT-CONFLIT','Boîtier autre agence','DAPR','propriete','Dépôt C','Exercice');
select pg_temp.connecter('da100000-0000-0000-0000-000000000004');
select throws_ok($$select public.asp_org_dapr_action('boitier','{"entreprise_id":"da000000-0000-0000-0000-000000000001","agence_id":"da200000-0000-0000-0000-000000000001","numero":"FICT-CONFLIT","type":"Exercice"}')$$,'22023',null,'même code dans une autre agence nécessite rapprochement humain');
select pg_temp.deconnecter();
select * from finish();
rollback;
