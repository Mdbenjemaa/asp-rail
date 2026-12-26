-- Données fictives, tests transactionnels ; aucun effet après ROLLBACK.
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
create function pg_temp.action_vd(a text,r int,extra jsonb default '{}') returns jsonb language sql as $$
 select public.asp_org_deplacement(a,jsonb_build_object('id','d5000000-0000-0000-0000-000000000001','revision',r)||extra)
$$;
create function pg_temp.vd_n() returns int language sql as $$select jsonb_array_length(public.asp_org_espace('2026-12-01')->'vd')$$;
select ok(not has_function_privilege('anon','public.asp_org_espace(date)','execute'),'aucune lecture anonyme');
select ok(not has_table_privilege('authenticated','asp_org.vd','select'),'ni lecture directe des VD');
select ok(not has_table_privilege('authenticated','asp_org.vd','update'),'ni modification directe des VD');
select ok(not has_function_privilege('authenticated','asp_org.identite()','execute'),'helper privé inaccessible');
select pg_temp.connecter('d1000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.asp_org_gerer('bareme','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","euro_km":0.45}') $$,'admin de A configure le barème');
select throws_ok($$ select public.asp_org_gerer('bareme','{"entreprise_id":"d0000000-0000-0000-0000-000000000002","euro_km":0.45}') $$,'42501',null,'admin A exclu de B');
select throws_ok($$ select public.asp_org_gerer('membre','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","agence_id":"d2000000-0000-0000-0000-000000000001","email":"vd-attente@test.invalid","nom":"Attente","role":"paie"}') $$,'22023',null,'compte non confirmé refusé');
select lives_ok($$ select public.asp_org_gerer('agence','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","nom":"Agence créée"}') $$,'admin crée une agence');
select lives_ok($$ select public.asp_org_gerer('equipe','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","agence_id":"d2000000-0000-0000-0000-000000000001","nom":"Equipe créée"}') $$,'admin crée une équipe');
select throws_ok($$ select public.asp_org_gerer('equipe','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","agence_id":"d2000000-0000-0000-0000-000000000002","nom":"Intrusion"}') $$,'23503',null,'liaison agence étrangère interdite');
select lives_ok($$ select public.asp_org_gerer('membre','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","agence_id":"d2000000-0000-0000-0000-000000000001","nom":"QSE","email":"vd-qse@test.invalid","role":"qse"}') $$,'admin associe un compte confirmé');
select is(jsonb_array_length(public.asp_org_espace('2026-12-01')->'journal_org'),4,'actions d’administration journalisées');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.asp_org_gerer('bareme','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","euro_km":1}') $$,'42501',null,'agent ne modifie pas le barème');
select is(jsonb_array_length(public.asp_org_espace('2026-12-01')->'journal_org'),0,'journal d’administration non visible par agent');
select lives_ok($$ select pg_temp.action_vd('creer',0,'{"membre_id":"d4000000-0000-0000-0000-000000000001","jour":"2026-12-05","retour":"2026-12-06","chantier":"Test","depart":"Paris","destination":"Lyon","vehicule":"Personnel","km":100.5}') $$,'agent crée son brouillon');
select is(pg_temp.vd_n(),1,'agent voit son brouillon');
select throws_ok($$ select pg_temp.action_vd('soumettre',1) $$,'22023',null,'confirmation expresse nécessaire');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000003');
select is(pg_temp.vd_n(),0,'chef ne voit pas un brouillon');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000002');
select is(pg_temp.action_vd('soumettre',1,'{"confirme":true}')->>'statut','soumis','agent confirme sa déclaration');
select throws_ok($$ select pg_temp.action_vd('controler',2) $$,'42501',null,'auto-contrôle interdit même avec rôle chef');
select throws_ok($$ select pg_temp.action_vd('modifier',2) $$,'42501',null,'déclaration envoyée verrouillée');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000006');
select is(pg_temp.vd_n(),0,'entreprise externe ne voit rien');
select throws_ok($$ select pg_temp.action_vd('controler',2) $$,'42501',null,'entreprise externe ne contrôle pas');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000007');
select is(pg_temp.vd_n(),0,'autre équipe ne voit rien');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000004');
select is(pg_temp.vd_n(),0,'exploitation attend le contrôle chef');
select throws_ok($$ select pg_temp.action_vd('valider',2) $$,'42501',null,'étape chef obligatoire');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000003');
select is(pg_temp.vd_n(),1,'chef voit le VD de son équipe');
select throws_ok($$ select pg_temp.action_vd('corriger',2) $$,'22023',null,'motif obligatoire');
select is(pg_temp.action_vd('corriger',2,'{"commentaire":"Préciser le trajet"}')->>'statut','a_corriger','chef demande une correction');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000002');
select lives_ok($$ select pg_temp.action_vd('modifier',3,'{"jour":"2026-12-05","retour":"2026-12-06","chantier":"Test","depart":"Paris","destination":"Lyon","vehicule":"Personnel","km":101}') $$,'agent corrige');
select is(pg_temp.action_vd('soumettre',4,'{"confirme":true}')->>'statut','soumis','nouvelle confirmation nécessaire');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000003');
select throws_ok($$ select pg_temp.action_vd('controler',2) $$,'40001',null,'révision obsolète refusée');
select is(pg_temp.action_vd('controler',5)->>'statut','controle','chef contrôle');
select throws_ok($$ select pg_temp.action_vd('valider',6) $$,'42501',null,'même chef-exploitant ne valide pas deux fois');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000005');
select is(pg_temp.vd_n(),0,'paie ne voit pas les VD non validés');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000004');
select is(pg_temp.action_vd('valider',6)->>'statut','valide','exploitation valide');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000008');
select is(pg_temp.vd_n(),0,'QSE sans droits financiers');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000009');
select is(pg_temp.vd_n(),0,'super-admin plateforme sans droit VD');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000001');
select is(pg_temp.vd_n(),0,'admin entreprise ne voit pas les données financières sans rôle paie');
select lives_ok($$ select public.asp_org_gerer('bareme','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","euro_km":0.9}') $$,'barème modifiable après validation');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000005');
select is(pg_temp.vd_n(),1,'paie voit les VD validés');
select is((public.asp_org_espace('2026-12-01')->'vd'->0->>'montant')::numeric,45.45::numeric,'montant serveur arrondi et barème figé');
select is(pg_temp.action_vd('transmettre',7)->>'statut','transmis','transmission paie');
select is(pg_temp.action_vd('payer',8)->>'statut','paye','paie marque payé sans effectuer de paiement');
select pg_temp.deconnecter();
select is((select count(*)::int from asp_org.vd_journal where vd_id='d5000000-0000-0000-0000-000000000001'),9,'journal de neuf transitions, original et corrections conservés');
select pg_temp.connecter('d1000000-0000-0000-0000-000000000001');
select lives_ok($$ select public.asp_org_gerer('revoquer','{"entreprise_id":"d0000000-0000-0000-0000-000000000001","id":"d4000000-0000-0000-0000-000000000004"}') $$,'révocation du rôle paie');
select pg_temp.deconnecter();
select pg_temp.connecter('d1000000-0000-0000-0000-000000000005');
select is(pg_temp.vd_n(),0,'révocation immédiate même avec JWT en cours');
select pg_temp.deconnecter();
select * from finish();
rollback;
