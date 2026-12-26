-- Modules SaaS : données fictives, transaction entièrement annulée.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();
insert into public.asp_entreprises(id,nom) values ('d0000000-0000-0000-0000-000000000001','VD Test A'),('d0000000-0000-0000-0000-000000000002','VD Test B');
insert into auth.users(id,email,email_confirmed_at,aud,role) values
 ('d1000000-0000-0000-0000-000000000001','vd-admin@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000002','vd-agent@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000003','vd-chef@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000004','vd-exploit@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000005','vd-paie@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000006','vd-externe@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000007','vd-eq2@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000008','vd-qse@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000009','vd-super@test.invalid',now(),'authenticated','authenticated'),
 ('d1000000-0000-0000-0000-000000000010','vd-attente@test.invalid',null,'authenticated','authenticated');
insert into public.asp_entreprise_admins(entreprise_id,email) values ('d0000000-0000-0000-0000-000000000001','vd-admin@test.invalid');
insert into public.asp_admins(email) values ('vd-super@test.invalid');
insert into asp_org.agences(id,entreprise_id,nom) values
 ('d2000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','Agence A'),
 ('d2000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000002','Agence B');
insert into asp_org.equipes(id,entreprise_id,agence_id,nom) values
 ('d3000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','Equipe 1'),
 ('d3000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','Equipe 2'),
 ('d3000000-0000-0000-0000-000000000003','d0000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000002','Equipe externe');
insert into asp_org.membres(id,entreprise_id,agence_id,equipe_id,user_id,nom,role) values
 ('d4000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000002','Agent','agent'),
 ('d4000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000003','Chef','chef'),
 ('d4000000-0000-0000-0000-000000000003','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001',null,'d1000000-0000-0000-0000-000000000004','Exploit','exploitation'),
 ('d4000000-0000-0000-0000-000000000004','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001',null,'d1000000-0000-0000-0000-000000000005','Paie','paie'),
 ('d4000000-0000-0000-0000-000000000005','d0000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000002','d3000000-0000-0000-0000-000000000003','d1000000-0000-0000-0000-000000000006','Externe','chef'),
 ('d4000000-0000-0000-0000-000000000006','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000002','d1000000-0000-0000-0000-000000000007','Chef autre','chef'),
 ('d4000000-0000-0000-0000-000000000007','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001',null,'d1000000-0000-0000-0000-000000000008','QSE','qse'),
 ('d4000000-0000-0000-0000-000000000008','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000002','Agent','chef'),
 ('d4000000-0000-0000-0000-000000000009','d0000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001',null,'d1000000-0000-0000-0000-000000000003','Chef','exploitation');
create function pg_temp.connecter(p_id uuid) returns void language plpgsql as $$begin
  perform set_config('request.jwt.claims',json_build_object('sub',p_id,'role','authenticated')::text,true);
  perform set_config('role','authenticated',true);
end$$;
create function pg_temp.deconnecter() returns void language plpgsql as $$begin
  perform set_config('role','postgres',true); perform set_config('request.jwt.claims','',true);
end$$;
create function pg_temp.m(a text,i uuid,r int,p jsonb default '{}') returns jsonb language sql as $$
 select public.asp_org_metier_action(a,jsonb_build_object('id',i,'revision',r)||p)
$$;
create function pg_temp.lire_metiers() returns jsonb language sql as $$
 select public.asp_org_metiers('d0000000-0000-0000-0000-000000000001','2026-12-01')
$$;
create function pg_temp.compter(t text) returns int language sql as $$
 select count(*)::int from jsonb_array_elements(pg_temp.lire_metiers()->'dossiers') x where x->>'type'=t
$$;
insert into public.asp_codes(id,code,nom,entreprise_id) values
 ('d6000000-0000-0000-0000-000000000001','VDTEST22','Code agent A','d0000000-0000-0000-0000-000000000001'),
 ('d6000000-0000-0000-0000-000000000002','VDTEST33','Code externe','d0000000-0000-0000-0000-000000000002');
select ok(not has_table_privilege('authenticated','asp_org.dossiers','select'),'tables de dossiers fermées');
select ok(not has_function_privilege('anon','public.asp_org_metiers(uuid,date)','execute'),'aucune lecture anonyme');
select pg_temp.connecter('d1000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.asp_org_config_metiers('lier','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","code_id":"d6000000-0000-0000-0000-000000000001","membre_id":"d4000000-0000-0000-0000-000000000001"}') $$,'admin lie code et agent nominatif');
select throws_ok($$ select public.asp_org_config_metiers('lier','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","code_id":"d6000000-0000-0000-0000-000000000002","membre_id":"d4000000-0000-0000-0000-000000000001"}') $$,'42501',null,'code externe ne peut être rattaché');
select is(jsonb_array_length(pg_temp.lire_metiers()->'codes'),1,'admin ne voit que code de son entreprise, sans secret');
select ok(not((pg_temp.lire_metiers()->'codes'->0)?'code'),'code secret absent');
select pg_temp.deconnecter();
-- Clôture terrain réellement enregistrée, déclencheur d'alimentation automatique.
insert into public.asp_archives(id,entreprise_id,code_id,ref,type,titre,date_mission,agent,nom_fichier,taille,chemin,cloture_le)
values('d6100000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','d6000000-0000-0000-0000-000000000001','VDTESTREPORT','rso','Rapport RSO fictif','2026-12-05','Agent','rapport.pdf',123,'d0000000-0000-0000-0000-000000000001/2026-12/rapport.pdf',now());
select is((select count(*)::int from asp_org.dossiers where archive_id='d6100000-0000-0000-0000-000000000001'),1,'rapport automatiquement alimenté par archive rattachée');
select pg_temp.connecter('d1000000-0000-0000-0000-000000000002');
select is(pg_temp.compter('rapport'),1,'agent voit son rapport');
select ok(asp_org.archive_lisible('d0000000-0000-0000-0000-000000000001/2026-12/rapport.pdf'),'auteur peut télécharger original');
select throws_ok($$ select pg_temp.m('controler',(select (x->>'id')::uuid from jsonb_array_elements(pg_temp.lire_metiers()->'dossiers') x where x->>'type'='rapport'),1) $$,'42501',null,'pas auto-contrôle rapport');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000006');
select throws_ok($$ select pg_temp.lire_metiers() $$,'42501',null,'entreprise extérieure ne lit pas A');
select ok(not asp_org.archive_lisible('d0000000-0000-0000-0000-000000000001/2026-12/rapport.pdf'),'PDF externe inaccessible');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000003');
select is(pg_temp.compter('rapport'),1,'chef voit rapport équipe');
select is(pg_temp.m('controler',(select (x->>'id')::uuid from jsonb_array_elements(pg_temp.lire_metiers()->'dossiers') x where x->>'type'='rapport'),1)->>'statut','controle','chef contrôle rapport');
select throws_ok($$ select pg_temp.m('valider',(select (x->>'id')::uuid from jsonb_array_elements(pg_temp.lire_metiers()->'dossiers') x where x->>'type'='rapport'),2) $$,'42501',null,'chef-exploitation ne fait pas deux visas');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000004');
select is(pg_temp.m('valider',(select (x->>'id')::uuid from jsonb_array_elements(pg_temp.lire_metiers()->'dossiers') x where x->>'type'='rapport'),2)->>'statut','valide','exploitation valide le rapport');
select is(pg_temp.m('creer','d6200000-0000-0000-0000-000000000001',0,'{"type":"planning","membre_id":"d4000000-0000-0000-0000-000000000001","titre":"Service","chantier":"FICTIF","debut":"2026-12-05T20:00:00+01:00","fin":"2026-12-06T04:00:00+01:00","mission":"rso"}')->>'statut','planifie','exploitation planifie une mission');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000002');
select is(pg_temp.compter('planning'),1,'agent voit son planning');
select throws_ok($$ select pg_temp.m('annuler_planning','d6200000-0000-0000-0000-000000000001',1,'{"commentaire":"non"}') $$,'42501',null,'agent ne change pas planning');
select is(pg_temp.m('creer','d6200000-0000-0000-0000-000000000002',0,'{"type":"heures","membre_id":"d4000000-0000-0000-0000-000000000001","titre":"Heures faites","debut":"2026-12-05T20:00:00+01:00","fin":"2026-12-06T04:00:00+01:00","pause_min":30,"minutes":9999,"mission":"rso"}')->>'statut','brouillon','agent déclare heures');
select is((select (x->'donnees'->>'minutes')::int from jsonb_array_elements(pg_temp.lire_metiers()->'dossiers') x where x->>'type'='heures'),450,'durée réelle recalculée côté serveur');
select is(pg_temp.m('soumettre','d6200000-0000-0000-0000-000000000002',1,'{"confirme":true}')->>'statut','soumis','agent soumet heures');
select is(pg_temp.m('creer','d6200000-0000-0000-0000-000000000003',0,'{"type":"incident","membre_id":"d4000000-0000-0000-0000-000000000001","titre":"Incident fictif","jour":"2026-12-05","gravite":"anomalie","description":"Signalement fictif"}')->>'statut','brouillon','agent déclare incident');
select is(pg_temp.m('soumettre','d6200000-0000-0000-0000-000000000003',1,'{"confirme":true}')->>'statut','soumis','incident transmis');
select is(pg_temp.m('creer','d6200000-0000-0000-0000-000000000004',0,'{"type":"habilitation","membre_id":"d4000000-0000-0000-0000-000000000001","titre":"Formation fictive","jour":"2026-12-05","qualification":"TES M","validite":"2027-12-05","organisme":"Démo"}')->>'statut','brouillon','agent prépare justificatif habilitation');
select throws_ok($$ select pg_temp.m('soumettre','d6200000-0000-0000-0000-000000000004',1,'{"confirme":true}') $$,'22023',null,'pas de qualification sans pièce');
select lives_ok($$ select public.asp_org_piece_action('reserver','{"dossier_id":"d6200000-0000-0000-0000-000000000004","nom":"attestation.pdf","mime":"application/pdf"}') $$,'réserver pièce à accès privé');
select is(pg_temp.m('creer','d6200000-0000-0000-0000-000000000005',0,'{"type":"materiel","membre_id":"d4000000-0000-0000-0000-000000000001","titre":"Demande fictive","jour":"2026-12-05","demande":"attribution","article":"Lampe","note":"FICTIF"}')->>'statut','brouillon','agent prépare demande matériel');
select is(pg_temp.m('soumettre','d6200000-0000-0000-0000-000000000005',1,'{"confirme":true}')->>'statut','soumis','demande matériel soumise');
select pg_temp.deconnecter();
-- Simule la présence du fichier dans storage après téléversement; le test API vérifie les octets séparément.
insert into storage.objects(bucket_id,name,metadata) select 'asp-org-pieces',chemin,'{"size":200,"mimetype":"application/pdf"}'::jsonb from asp_org.pieces where dossier_id='d6200000-0000-0000-0000-000000000004';
create function pg_temp.piece_id() returns uuid language sql security definer set search_path='' as $$select id from asp_org.pieces where dossier_id='d6200000-0000-0000-0000-000000000004'$$;
select pg_temp.connecter('d1000000-0000-0000-0000-000000000002');
select is(public.asp_org_piece_action('confirmer',jsonb_build_object('id',pg_temp.piece_id()))->>'etat','prete','pièce confirmée après présence dans bucket');
select is(pg_temp.m('soumettre','d6200000-0000-0000-0000-000000000004',1,'{"confirme":true}')->>'statut','soumis','habilitation envoyée après justificatif');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000008');
select is(pg_temp.compter('heures'),0,'QSE ne voit pas les heures');
select is(pg_temp.compter('incident'),1,'QSE voit incident de son agence');
select is(pg_temp.m('prendre_qse','d6200000-0000-0000-0000-000000000003',2)->>'statut','en_traitement','QSE prend en charge');
select is(pg_temp.m('traiter_qse','d6200000-0000-0000-0000-000000000003',3,'{"commentaire":"Action corrective fictive"}')->>'statut','traite','QSE clôture avec action tracée');
select is(pg_temp.m('valider','d6200000-0000-0000-0000-000000000004',2,'{"commentaire":"Justificatif examiné fictivement"}')->>'statut','valide','QSE valide revue documentaire');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000003');
select is(pg_temp.compter('habilitation'),0,'chef ne voit pas dossier habilitation');
select is(pg_temp.m('controler','d6200000-0000-0000-0000-000000000002',2)->>'statut','controle','chef contrôle heures');
select is(pg_temp.m('controler','d6200000-0000-0000-0000-000000000005',2)->>'statut','controle','chef contrôle matériel');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000004');
select is(pg_temp.m('valider','d6200000-0000-0000-0000-000000000002',3)->>'statut','valide','exploitation valide heures');
select is(pg_temp.m('valider','d6200000-0000-0000-0000-000000000005',3)->>'statut','valide','exploitation valide demande matériel');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000005');
select is(pg_temp.compter('heures'),1,'paie voit heures validées');
select is(pg_temp.compter('rapport'),0,'paie ne voit pas les rapports');
select is(pg_temp.m('transmettre','d6200000-0000-0000-0000-000000000002',4)->>'statut','transmis','transmission des heures');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000009');
select is(pg_temp.compter('heures'),0,'plateforme ne voit aucune heure nominative');
select lives_ok($$ select public.asp_org_config_metiers('entitlement','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","module":"materiel","actif":false}') $$,'plateforme peut suspendre le module');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.asp_org_config_metiers('module','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","module":"materiel","actif":true}') $$,'admin peut configurer son module');
select is(pg_temp.lire_metiers()->'modules'->>'materiel','false','pas de contournement de droit plateforme');
select is(pg_temp.compter('heures'),0,'admin seul ne lit pas heures nominatives');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000002');
select throws_ok($$ select pg_temp.m('creer','d6200000-0000-0000-0000-000000000006',0,'{"type":"materiel","membre_id":"d4000000-0000-0000-0000-000000000001","titre":"Test","jour":"2026-12-05","demande":"retour","article":"Lampe"}') $$,'42501',null,'module suspendu interdit nouvelle demande');
select pg_temp.deconnecter();
select ok(asp_org.archive_retenue('d0000000-0000-0000-0000-000000000001/2026-12/rapport.pdf'),'original rapport protégé de suppression');
select pg_temp.connecter('d1000000-0000-0000-0000-000000000009');
select lives_ok($$ select public.asp_org_config_metiers('entitlement','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","module":"vd","actif":false}') $$,'plateforme règle également le module VD');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.asp_org_deplacement('creer','{"id":"d6200000-0000-0000-0000-000000000020","membre_id":"d4000000-0000-0000-0000-000000000001","jour":"2026-12-05","chantier":"Test","depart":"Paris","destination":"Orléans","vehicule":"Personnel","km":100}') $$,'42501',null,'suspension du module VD bloque le nouveau brouillon');
select pg_temp.deconnecter();
select * from finish();
rollback;
