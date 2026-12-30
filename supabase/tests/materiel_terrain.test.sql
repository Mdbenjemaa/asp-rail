begin;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
select no_plan();
insert into public.asp_entreprises(id,nom) values ('ab000000-0000-0000-0000-000000000001','Matériel A'),('ab000000-0000-0000-0000-000000000002','Matériel B');
insert into auth.users(id,email,email_confirmed_at,aud,role) values
 ('ab100000-0000-0000-0000-000000000001','mat-exploit@test.invalid',now(),'authenticated','authenticated'),
 ('ab100000-0000-0000-0000-000000000002','mat-agent@test.invalid',now(),'authenticated','authenticated'),
 ('ab100000-0000-0000-0000-000000000003','mat-autre@test.invalid',now(),'authenticated','authenticated'),
 ('ab100000-0000-0000-0000-000000000004','mat-externe@test.invalid',now(),'authenticated','authenticated');
insert into asp_org.agences(id,entreprise_id,nom) values
 ('ab200000-0000-0000-0000-000000000001','ab000000-0000-0000-0000-000000000001','Agence A'),
 ('ab200000-0000-0000-0000-000000000002','ab000000-0000-0000-0000-000000000002','Agence B');
insert into asp_org.equipes(id,entreprise_id,agence_id,nom) values
 ('ab300000-0000-0000-0000-000000000001','ab000000-0000-0000-0000-000000000001','ab200000-0000-0000-0000-000000000001','Équipe A'),
 ('ab300000-0000-0000-0000-000000000002','ab000000-0000-0000-0000-000000000002','ab200000-0000-0000-0000-000000000002','Équipe B');
insert into asp_org.membres(id,entreprise_id,agence_id,equipe_id,user_id,nom,role) values
 ('ab400000-0000-0000-0000-000000000001','ab000000-0000-0000-0000-000000000001','ab200000-0000-0000-0000-000000000001',null,'ab100000-0000-0000-0000-000000000001','Exploit','exploitation'),
 ('ab400000-0000-0000-0000-000000000002','ab000000-0000-0000-0000-000000000001','ab200000-0000-0000-0000-000000000001','ab300000-0000-0000-0000-000000000001','ab100000-0000-0000-0000-000000000002','Agent','agent'),
 ('ab400000-0000-0000-0000-000000000003','ab000000-0000-0000-0000-000000000001','ab200000-0000-0000-0000-000000000001','ab300000-0000-0000-0000-000000000001','ab100000-0000-0000-0000-000000000003','Autre','agent'),
 ('ab400000-0000-0000-0000-000000000004','ab000000-0000-0000-0000-000000000002','ab200000-0000-0000-0000-000000000002',null,'ab100000-0000-0000-0000-000000000004','Externe','exploitation');
insert into asp_org.materiel_terrain(id,entreprise_id,agence_id,code,nom,genre,provenance,proprietaire,lieu,chantier) values
 ('ab500000-0000-0000-0000-000000000001','ab000000-0000-0000-0000-000000000001','ab200000-0000-0000-0000-000000000001','RAD-TEST','Radio fictive','Radio','location','Entreprise fictive','Dépôt A','Test A');
create function pg_temp.connecter(u uuid) returns void language plpgsql as $$begin perform set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true);perform set_config('role','authenticated',true);end$$;
create function pg_temp.deconnecter() returns void language plpgsql as $$begin perform set_config('role','postgres',true);perform set_config('request.jwt.claims','',true);end$$;
create function pg_temp.lire() returns jsonb language sql as $$select public.asp_org_materiel_terrain('ab000000-0000-0000-0000-000000000001',auth.uid())$$;
create function pg_temp.cmd(a text,r int,k uuid,p jsonb default '{}') returns jsonb language sql as $$select public.asp_org_materiel_terrain_action(a,jsonb_build_object('entreprise_id','ab000000-0000-0000-0000-000000000001','id','ab500000-0000-0000-0000-000000000001','revision',r,'requete_id',k,'acteur_attendu',auth.uid())||p)$$;
create function pg_temp.rid() returns uuid language sql security definer set search_path='' as $$select id from asp_org.materiel_terrain_remise where materiel_id='ab500000-0000-0000-0000-000000000001' and statut='attente'$$;
select ok(not has_table_privilege('authenticated','asp_org.materiel_terrain','select'),'parc privé');
select ok(not has_table_privilege('authenticated','asp_org.materiel_terrain_journal','insert'),'journal non modifiable directement');
select ok(not has_function_privilege('anon','public.asp_org_materiel_terrain(uuid,uuid)','execute'),'anonyme exclu');
select pg_temp.connecter('ab100000-0000-0000-0000-000000000001');
select is(jsonb_array_length(pg_temp.lire()->'materiels'),1,'exploitation voit parc de son agence');
select throws_ok($$ select public.asp_org_materiel_terrain('ab000000-0000-0000-0000-000000000001','ab100000-0000-0000-0000-000000000002') $$,'42501',null,'lecture du mauvais compte refusée');
select throws_ok($$ select pg_temp.cmd('transfert',1,'ab600000-0000-0000-0000-000000000026','{"acteur_attendu":"ab100000-0000-0000-0000-000000000002","lieu":"Dépôt","chantier":"Test","note":"Compte changé"}') $$,'42501',null,'commande locale d’un autre compte rejetée même avec droits exploitation');
select throws_ok($$ select pg_temp.cmd('creer',1,'ab600000-0000-0000-0000-000000000021',jsonb_build_object('agence_id','ab200000-0000-0000-0000-000000000001','code','RAD-FUTUR','nom','Radio fictive','genre','Radio','provenance','propriete','lieu','Dépôt','chantier','Test','controle',(current_date+1)::text,'source_date','Référence fictive')) $$,'22023',null,'création refuse un contrôle futur');
select is(pg_temp.cmd('transfert',1,'ab600000-0000-0000-0000-000000000001','{"lieu":"Dépôt B","chantier":"Test B","note":"Transfert fictif"}')->>'revision','2','transfert versionné');
select is(pg_temp.cmd('transfert',1,'ab600000-0000-0000-0000-000000000001','{"lieu":"Dépôt B","chantier":"Test B","note":"Transfert fictif"}')->>'revision','2','rejeu identique sans duplication');
select throws_ok($$ select pg_temp.cmd('transfert',1,'ab600000-0000-0000-0000-000000000001','{"lieu":"Autre","chantier":"Test B","note":"Autre"}') $$,'42501',null,'réutilisation de la clé avec contenu modifié rejetée');
select throws_ok($$ select pg_temp.cmd('transfert',1,'ab600000-0000-0000-0000-000000000002','{"lieu":"Autre","chantier":"Test B","note":"Autre"}') $$,'40001',null,'version périmée rejetée');
select is(pg_temp.cmd('remise',2,'ab600000-0000-0000-0000-000000000003','{"membre_id":"ab400000-0000-0000-0000-000000000002","lieu":"Équipe A","chantier":"Test B","note":"Bon 1","constat":"non_controle"}')->>'revision','3','remise en attente');
select throws_ok($$ select pg_temp.cmd('confirmer',3,'ab600000-0000-0000-0000-000000000004',jsonb_build_object('remise_id',pg_temp.rid())) $$,'42501',null,'pas d’auto-confirmation');
select pg_temp.deconnecter();
select pg_temp.connecter('ab100000-0000-0000-0000-000000000003');
select is(jsonb_array_length(pg_temp.lire()->'materiels'),0,'autre agent ne voit pas la remise');
select throws_ok($$ select pg_temp.cmd('confirmer',3,'ab600000-0000-0000-0000-000000000005',jsonb_build_object('remise_id',pg_temp.rid())) $$,'42501',null,'agent extérieur à la remise ne confirme pas');
select pg_temp.deconnecter();
select pg_temp.connecter('ab100000-0000-0000-0000-000000000004');
select throws_ok($$ select pg_temp.lire() $$,'42501',null,'autre entreprise bloquée');
select pg_temp.deconnecter();
select pg_temp.connecter('ab100000-0000-0000-0000-000000000002');
select is(jsonb_array_length(pg_temp.lire()->'materiels'),1,'agent désigné voit la remise');
select throws_ok($$ select pg_temp.cmd('signaler',3,'ab600000-0000-0000-0000-000000000022','{"note":"Avant réception"}') $$,'42501',null,'agent destinataire ne signale pas avant réception');
select throws_ok($$ select pg_temp.cmd('restitution',3,'ab600000-0000-0000-0000-000000000023','{"lieu":"Dépôt","chantier":"Test","note":"Avant réception","constat":"non_controle"}') $$,'42501',null,'agent destinataire ne restitue pas avant réception');
select is(pg_temp.cmd('confirmer',3,'ab600000-0000-0000-0000-000000000006',jsonb_build_object('remise_id',pg_temp.rid()))->>'revision','4','agent confirme');
select is(pg_temp.lire()->'materiels'->0->>'detenteur','ab100000-0000-0000-0000-000000000002','détention transférée');
select is(jsonb_array_length(pg_temp.lire()->'journal'),0,'agent ne lit pas le journal global');
select is(pg_temp.cmd('signaler',4,'ab600000-0000-0000-0000-000000000007','{"note":"Anomalie fictive"}')->>'revision','5','agent signale');
select is(pg_temp.cmd('restitution',5,'ab600000-0000-0000-0000-000000000008','{"lieu":"Dépôt B","chantier":"Test B","note":"Bon retour","constat":"ecart"}')->>'revision','6','restitution possible du matériel signalé');
select pg_temp.deconnecter();
select pg_temp.connecter('ab100000-0000-0000-0000-000000000001');
select throws_ok($$ select pg_temp.cmd('cloturer_anomalie',6,'ab600000-0000-0000-0000-000000000024',jsonb_build_object('anomalie_id',pg_temp.rid(),'note','Dossier en cours de restitution')) $$,'42501',null,'ne clôture pas pendant une restitution en attente');
select is(pg_temp.cmd('confirmer',6,'ab600000-0000-0000-0000-000000000009',jsonb_build_object('remise_id',pg_temp.rid()))->>'revision','7','responsable accuse réception');
select is(pg_temp.lire()->'materiels'->0->>'etat','anomalie','anomalie administrative conservée');
select throws_ok($$ select pg_temp.cmd('reintegrer',7,'ab600000-0000-0000-0000-000000000010','{"note":"Décision"}') $$,'22023',null,'pas de réintégration si anomalies ouvertes');
select pg_temp.deconnecter();
insert into asp_org.materiel_terrain(id,entreprise_id,agence_id,code,nom,genre,provenance,proprietaire,lieu,chantier,etat)
 values('ab500000-0000-0000-0000-000000000002','ab000000-0000-0000-0000-000000000001','ab200000-0000-0000-0000-000000000001','RAD-RETOUR','Radio retour','Radio','location','Loueur fictif','Loueur fictif','Hors parc','rendu');
select pg_temp.connecter('ab100000-0000-0000-0000-000000000001');
select throws_ok($$ select pg_temp.cmd('signaler',1,'ab600000-0000-0000-0000-000000000025','{"id":"ab500000-0000-0000-0000-000000000002","note":"Ne doit pas réintégrer un équipement hors parc"}') $$,'42501',null,'le signalement ne remet pas un matériel rendu dans le parc');
select pg_temp.deconnecter();
select is((select count(*)::int from asp_org.materiel_terrain_journal where evenement='transfert'),1,'rejeu ne double pas le journal');
select * from finish();
rollback;
