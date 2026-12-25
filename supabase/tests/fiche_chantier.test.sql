-- Fiche de chantier : consultée par tous les agents de l'entreprise (ou les inscrits seulement), mise à jour par les
-- responsables du chantier. À lancer sur une base locale où les migrations sont passées ; tout est annulé à la fin.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/fiche_chantier.test.sql
begin;
insert into public.asp_entreprises (id, nom) values
  ('e0000000-0000-0000-0000-000000000001', 'Entreprise A'), ('e0000000-0000-0000-0000-000000000002', 'Entreprise B');
insert into public.asp_codes (id, code, nom, entreprise_id, demo) values
  ('c0000000-0000-0000-0000-000000000001', 'RESPAAAA', 'Responsable', 'e0000000-0000-0000-0000-000000000001', false),
  ('c0000000-0000-0000-0000-000000000002', 'NSCRAAAA', 'Inscrit', 'e0000000-0000-0000-0000-000000000001', false),
  ('c0000000-0000-0000-0000-000000000003', 'AUTRAAAA', 'Autre agent', 'e0000000-0000-0000-0000-000000000001', false),
  ('c0000000-0000-0000-0000-000000000004', 'DEMAAAAA', 'Démo', 'e0000000-0000-0000-0000-000000000001', true),
  ('c0000000-0000-0000-0000-000000000005', 'VASNBBBB', 'Agent de B', 'e0000000-0000-0000-0000-000000000002', false);
insert into public.asp_doc_chantiers (id, entreprise_id, nom) values
  ('d0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'Chantier'),
  ('d0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', 'Autre chantier');
insert into public.asp_doc_membres (chantier_id, code_id, entreprise_id, responsable) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', true),
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', false);
insert into public.asp_documents (id, entreprise_id, chantier_id, code_id, categorie, titre, chemin, nom_fichier, type, taille, ajoute_par, a_signer) values
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', null, 'isf', 'ISF', 'a/1', '1.pdf', 'application/pdf', 1000, 'admin', true),
  ('f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', null, 'c0000000-0000-0000-0000-000000000002', 'habilitation', 'Carte', 'a/2', '2.pdf', 'application/pdf', 1000, 'Inscrit', false);

do $$
declare
  ch constant uuid := 'd0000000-0000-0000-0000-000000000001';
  ch2 constant uuid := 'd0000000-0000-0000-0000-000000000002';
  doc constant uuid := 'f0000000-0000-0000-0000-000000000001';
  perso constant uuid := 'f0000000-0000-0000-0000-000000000002';
  j jsonb;
  f uuid;
begin
  -- Le responsable écrit ; personne d'autre.
  assert (public.asp_doc_formation_poser('RESPAAAA', ch, null, ' SECUFER ', ' ') ->> 'ok')::boolean, 'le responsable ajoute';
  assert public.asp_doc_formation_poser('NSCRAAAA', ch, null, 'X', null) ->> 'raison' = 'responsable', 'un inscrit n''ajoute pas';
  assert public.asp_doc_formation_poser('AUTRAAAA', ch, null, 'X', null) ->> 'raison' = 'responsable', 'un autre agent n''ajoute pas';
  assert public.asp_doc_formation_poser('VASNBBBB', ch, null, 'X', null) ->> 'raison' = 'responsable', 'une autre entreprise n''ajoute pas';
  assert public.asp_doc_formation_poser('RESPAAAA', ch2, null, 'X', null) ->> 'raison' = 'responsable', 'pas sur un autre chantier';
  assert public.asp_doc_formation_poser('ZZZZZZZZ', ch, null, 'X', null) ->> 'raison' = 'acces', 'code inconnu';
  assert public.asp_doc_formation_poser('RESPAAAA', ch, null, '  ', null) ->> 'raison' = 'donnees', 'nom vide';
  select id into f from public.asp_doc_formations where chantier_id = ch;
  assert (select nom = 'SECUFER' and detail is null and modifie_par = 'Responsable' from public.asp_doc_formations where id = f), 'nom nettoyé';
  assert (public.asp_doc_formation_poser('RESPAAAA', ch, f, 'SECUFER', 'Tous les agents') ->> 'ok')::boolean, 'le responsable corrige';
  assert public.asp_doc_formation_retirer('NSCRAAAA', f) ->> 'raison' = 'formation', 'un inscrit ne retire pas';

  -- Un agent non inscrit consulte la fiche, sans rien à signer ni marquer comme lu.
  select x into j from jsonb_array_elements(public.asp_docs('AUTRAAAA') -> 'chantiers') x where x ->> 'id' = ch::text;
  assert j ->> 'inscrit' = 'false' and j ->> 'responsable' = 'false', 'non inscrit';
  assert j -> 'responsables' = '["Responsable"]'::jsonb, 'nom du responsable';
  assert j #>> '{formations,0,detail}' = 'Tous les agents', 'formations visibles';
  assert j #>> '{documents,0,a_signer}' = 'false' and not (j -> 'documents' -> 0 ? 'suivi') and j -> 'membres' = '[]'::jsonb, 'ni signature, ni suivi, ni agents';
  assert (public.asp_svc_doc_lien('AUTRAAAA', doc) ->> 'ok')::boolean, 'il ouvre le document';
  assert public.asp_doc_lu('AUTRAAAA', doc) ->> 'raison' = 'document', 'pas de « J''ai lu »';
  assert public.asp_doc_lu_v2('AUTRAAAA', doc, 'e0000000-0000-0000-0000-000000000001/c0000000-0000-0000-0000-000000000003') ->> 'raison' = 'document', 'pas de lecture v2 pour le non-inscrit';
  assert public.asp_doc_signer_v2('AUTRAAAA', doc, 'data:image/png;base64,QUJD', 'e0000000-0000-0000-0000-000000000001/c0000000-0000-0000-0000-000000000003') ->> 'raison' = 'document', 'pas de signature v2 pour le non-inscrit';
  assert public.asp_doc_signer_v2('NSCRAAAA', doc, 'data:image/png;base64,QUJD', 'e0000000-0000-0000-0000-000000000001/c0000000-0000-0000-0000-000000000003') ->> 'raison' = 'identite', 'pas de réattribution à un inscrit';
  assert public.asp_svc_doc_lien('AUTRAAAA', perso) ->> 'raison' = 'document', 'le dossier personnel reste privé';
  assert public.asp_svc_doc_partage('AUTRAAAA', ch, null, null) ->> 'raison' = 'responsable', 'il ne dépose pas';
  assert public.asp_svc_doc_retirer('AUTRAAAA', doc) ->> 'raison' = 'document', 'il ne retire pas';

  -- Les inscrits gardent signature et suivi.
  select x into j from jsonb_array_elements(public.asp_docs('NSCRAAAA') -> 'chantiers') x where x ->> 'id' = ch::text;
  assert j ->> 'inscrit' = 'true' and j #>> '{documents,0,a_signer}' = 'true', 'inscrit : à signer';
  select x into j from jsonb_array_elements(public.asp_docs('RESPAAAA') -> 'chantiers') x where x ->> 'id' = ch::text;
  assert j ->> 'responsable' = 'true' and jsonb_array_length(j -> 'membres') = 2 and j -> 'documents' -> 0 ? 'suivi', 'responsable : suivi';

  -- Autre entreprise et code de démonstration : rien.
  assert public.asp_docs('VASNBBBB') -> 'chantiers' = '[]'::jsonb and public.asp_docs('DEMAAAAA') -> 'chantiers' = '[]'::jsonb, 'cloisonné';
  assert public.asp_svc_doc_lien('VASNBBBB', doc) ->> 'raison' = 'document' and public.asp_svc_doc_lien('DEMAAAAA', doc) ->> 'raison' = 'document', 'fichier cloisonné';

  -- Réservée aux inscrits : l'autre agent ne la voit plus.
  update public.asp_doc_chantiers set consultation = 'inscrits' where id = ch;
  assert not exists (select 1 from jsonb_array_elements(public.asp_docs('AUTRAAAA') -> 'chantiers') x where x ->> 'id' = ch::text), 'réservée';
  assert public.asp_svc_doc_lien('AUTRAAAA', doc) ->> 'raison' = 'document', 'fichier réservé';
  assert (public.asp_svc_doc_lien('NSCRAAAA', doc) ->> 'ok')::boolean, 'l''inscrit ouvre toujours';

  assert (public.asp_doc_formation_retirer('RESPAAAA', f) ->> 'ok')::boolean, 'le responsable retire';
end $$;

-- Photos : des images d'un chantier, jamais dans un dossier personnel.
insert into public.asp_documents (entreprise_id, chantier_id, categorie, titre, chemin, nom_fichier, type, taille, ajoute_par)
values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'photo', 'Photo', 'a/3', '3.jpg', 'image/jpeg', 1000, 'Responsable');
do $$
begin
  begin
    update public.asp_documents set type = 'application/pdf' where categorie = 'photo';
    raise exception 'un PDF ne doit pas passer pour une photo';
  exception when check_violation then null;
  end;
  begin
    update public.asp_documents set categorie = 'photo', type = 'image/png' where code_id is not null;
    raise exception 'pas de photo de chantier dans un dossier personnel';
  exception when check_violation then null;
  end;
end $$;

-- Les agents (rôle anon) ne touchent pas la table ni les fonctions internes.
do $$
begin
  assert not has_table_privilege('anon', 'public.asp_doc_formations', 'select'), 'table fermée';
  assert not has_function_privilege('anon', 'public.asp_doc_consulte(uuid, uuid)', 'execute'), 'fonction interne fermée';
  assert not has_function_privilege('anon', 'public.asp_svc_doc_lien(text, uuid)', 'execute'), 'fonction serveur fermée';
  assert has_function_privilege('anon', 'public.asp_doc_formation_poser(text, uuid, uuid, text, text)', 'execute'), 'fonction agent ouverte';
end $$;
select 'ok - fiche de chantier';
rollback;
