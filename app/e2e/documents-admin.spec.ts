import { readFileSync } from 'node:fs';
import { expect, openApp, shot, test } from './helpers';

const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString();
const jour = (k: number) => {
  const d = new Date(Date.now() + k * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const PDF = readFileSync('e2e/fixtures/document-test.pdf');

test('administrateur : fiche d’un chantier, formations, qui a lu, ajout et nouvelle version, dossier personnel d’un agent', async ({ page }) => {
  page.on('dialog', (d) => void d.accept());
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const email = 'admin@exemple.fr';
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email, role: 'authenticated', aud: 'authenticated', exp: now + 3600 })}.sig`;
  const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: iso(0) };
  await page.route('**/auth/v1/token?grant_type=password', (r) => r.fulfill({ json: { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r1', user } }));
  await page.route('**/auth/v1/user**', (r) => r.fulfill({ json: user }));
  await page.route('**/rest/v1/rpc/asp_mon_role', (r) => r.fulfill({ json: { email, super: false, entreprises: [{ id: 'e1', nom: 'Exemple Rail' }] } }));
  const codes = [
    { id: 'c1', code: 'NB4RT7WA', nom: 'Léa Durand', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(30), expire_le: null, hors_ligne_h: 720, chef: false },
    { id: 'c2', code: 'KM7PQ2XZ', nom: 'Paul Martin', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(3), expire_le: null, hors_ligne_h: 720, chef: true },
  ];
  await page.route('**/rest/v1/asp_codes**', (r) => r.fulfill({ json: codes }));
  await page.route('**/rest/v1/asp_appareils**', (r) => r.fulfill({ json: [] }));
  await page.route('**/rest/v1/asp_sessions**', (r) => r.fulfill({ json: [] }));
  await page.route('**/rest/v1/asp_materiel**', (r) => r.fulfill({ json: [] }));
  await page.route('**/rest/v1/asp_equipe_journal**', (r) => r.fulfill({ json: [] }));

  const chantiers: Record<string, unknown>[] = [
    { id: 'ch1', entreprise_id: 'e1', nom: 'RVB Test · Lieusaint – Melun', ligne: '830000', lieu: 'Entre Lieusaint et Melun', du: jour(-30), au: jour(90), cree_le: iso(40000), cree_par: email, range_le: null },
  ];
  const base = { entreprise_id: 'e1', valide_du: null, type: 'application/pdf', taille: PDF.length, remplace_id: null, ajoute_par: email, par_agent: false, retire_le: null };
  const documents: Record<string, unknown>[] = [
    { ...base, id: 'd1', chantier_id: 'ch1', code_id: null, categorie: 'isf', titre: 'ISF n° 1 · Activité voie', reference: 'Indice 1', valide_au: jour(60), chemin: 'e1/chantiers/ch1/d1.pdf', nom_fichier: 'isf-1.pdf', cree_le: iso(9000) },
    { ...base, id: 'd2', chantier_id: 'ch1', code_id: null, categorie: 'ppsps', titre: 'PPSPS Entreprise Test', reference: null, valide_au: jour(-2), chemin: 'e1/chantiers/ch1/d2.pdf', nom_fichier: 'ppsps.pdf', cree_le: iso(9000) },
    { ...base, id: 'd3', chantier_id: 'ch1', code_id: null, categorie: 'autre', titre: 'Accueil sécurité', reference: null, valide_au: null, chemin: 'e1/chantiers/ch1/d3.pdf', nom_fichier: 'accueil.pdf', cree_le: iso(3000), a_signer: true, par_code: 'c2', ajoute_par: 'Paul Martin' },
    { ...base, id: 'p1', chantier_id: null, code_id: 'c1', categorie: 'habilitation', titre: 'Carte TES annonceur', reference: 'TES-0000', valide_au: jour(-3), chemin: 'e1/agents/c1/p1.jpg', nom_fichier: 'tes.jpg', type: 'image/jpeg', cree_le: iso(20000), par_agent: true },
    { ...base, id: 'p2', chantier_id: null, code_id: 'c1', categorie: 'emprise', titre: 'Accès emprises 2027', reference: null, valide_au: jour(300), chemin: 'e1/agents/c1/p2.pdf', nom_fichier: 'acces.pdf', cree_le: iso(2000), a_signer: true, par_code: 'c2', ajoute_par: 'Paul Martin' },
  ];
  const lectures = [{ document_id: 'd1', code_id: 'c2', nom: 'Paul Martin', lu_le: iso(600) }];
  const signatures = [
    { document_id: 'd3', code_id: 'c2', nom: 'Paul Martin', signe_le: iso(500) },
    { document_id: 'p2', code_id: 'c1', nom: 'Léa Durand', signe_le: iso(400) },
  ];
  // Paul est responsable du chantier ; Léa y est inscrite.
  const membres: Record<string, unknown>[] = [
    { chantier_id: 'ch1', code_id: 'c1', entreprise_id: 'e1', responsable: false, ajoute_le: iso(9000) },
    { chantier_id: 'ch1', code_id: 'c2', entreprise_id: 'e1', responsable: true, ajoute_le: iso(9000) },
  ];
  const envois: { table: string; methode: string; corps: Record<string, unknown> }[] = [];
  const fichiers: string[] = [];
  const ligneTable = (table: string, liste: Record<string, unknown>[]) => async (r: import('@playwright/test').Route) => {
    const req = r.request();
    const id = new URL(req.url()).searchParams.get('id')?.replace(/^eq\./, '');
    if (req.method() === 'POST') {
      const corps = req.postDataJSON();
      envois.push({ table, methode: 'POST', corps });
      const ligne = { ...corps, id: `${table === 'docs' ? 'dn' : 'chn'}${liste.length + 1}`, cree_le: new Date().toISOString(), retire_le: null, range_le: null, par_agent: false };
      liste.unshift(ligne);
      return r.fulfill({ json: ligne });
    }
    if (req.method() === 'PATCH') {
      const corps = req.postDataJSON();
      envois.push({ table, methode: 'PATCH', corps: { ...corps, id } });
      const ligne = liste.find((x) => x.id === id)!;
      Object.assign(ligne, corps);
      return r.fulfill({ json: ligne });
    }
    return r.fulfill({ json: liste.filter((x) => !x.retire_le) });
  };
  await page.route('**/rest/v1/asp_doc_chantiers**', ligneTable('chantiers', chantiers));
  await page.route('**/rest/v1/asp_documents**', ligneTable('docs', documents));
  const formations: Record<string, unknown>[] = [{ id: 'f1', entreprise_id: 'e1', chantier_id: 'ch1', nom: 'SECUFER', detail: 'Tous les agents', modifie_par: email }];
  await page.route('**/rest/v1/asp_doc_formations**', ligneTable('formations', formations));
  await page.route('**/rest/v1/asp_doc_lectures**', (r) => r.fulfill({ json: lectures }));
  await page.route('**/rest/v1/asp_doc_signatures**', (r) => r.fulfill({ json: signatures }));
  await page.route('**/rest/v1/asp_doc_membres**', async (r) => {
    const req = r.request();
    const q = new URL(req.url()).searchParams;
    if (req.method() === 'POST') {
      const lignes = (req.postDataJSON() as Record<string, unknown>[]).map((x) => ({ ...x, responsable: false, ajoute_le: new Date().toISOString() }));
      envois.push({ table: 'membres', methode: 'POST', corps: { lignes } });
      membres.push(...lignes);
      return r.fulfill({ json: lignes });
    }
    if (req.method() === 'PATCH') {
      envois.push({ table: 'membres', methode: 'PATCH', corps: { ...req.postDataJSON(), code_id: q.get('code_id') } });
      return r.fulfill({ status: 204 });
    }
    if (req.method() === 'DELETE') return r.fulfill({ status: 204 });
    return r.fulfill({ json: membres });
  });
  await page.route('**/storage/v1/object/**', (r) => {
    const req = r.request();
    if (req.method() === 'POST') {
      fichiers.push(new URL(req.url()).pathname.replace(/^.*\/object\//, ''));
      return r.fulfill({ json: { Key: 'ok', Id: 'x' } });
    }
    if (req.method() === 'DELETE') return r.fulfill({ json: [] });
    return r.fulfill({ status: 200, contentType: 'application/pdf', body: PDF });
  });

  await openApp(page, { gate: true, path: './#admin' });
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();

  // Aujourd'hui : l'habilitation périmée de Léa (urgent) et le PPSPS périmé du chantier.
  const alertes = page.locator('.adm-alertes');
  await expect(alertes.getByRole('button', { name: /Carte TES annonceur \(Léa Durand\) : périmé depuis le/ })).toBeVisible();
  const ppsps = alertes.getByRole('button', { name: /PPSPS Entreprise Test \(RVB Test · Lieusaint – Melun\) : périmé depuis le .*, dépose la nouvelle version/ });
  await ppsps.click();

  // La fiche du chantier s'ouvre : qui a lu l'ISF, qui ne l'a pas lue.
  const sac = page.getByRole('dialog', { name: 'RVB Test · Lieusaint – Melun' });
  await expect(sac).toContainText('Ligne 830 000 · Entre Lieusaint et Melun');
  // Les formations nécessaires, et qui consulte la fiche.
  await expect(sac).toContainText('montrée à tous les agents de l’entreprise');
  await sac.getByRole('button', { name: 'Ajouter une formation' }).click();
  const form = page.getByRole('dialog', { name: 'Ajouter une formation' });
  await form.getByLabel('Formation', { exact: true }).fill('TES M');
  await form.getByLabel('Précision (facultatif)').fill('Annonceurs');
  await form.getByRole('button', { name: 'Ajouter à la fiche' }).click();
  await expect(page.locator('.adm-msg')).toContainText('Formation « TES M » ajoutée.');
  expect(envois.at(-1)).toMatchObject({ table: 'formations', methode: 'POST', corps: { entreprise_id: 'e1', chantier_id: 'ch1', nom: 'TES M', detail: 'Annonceurs', modifie_par: email } });
  await expect(sac.getByRole('list', { name: 'Formations de RVB Test · Lieusaint – Melun' }).getByRole('listitem')).toHaveCount(2);
  await shot(page, '85a-admin-fiche');
  await sac.getByRole('checkbox', { name: 'Réserver la fiche aux agents inscrits' }).check();
  await expect(sac).toContainText('montrée aux agents inscrits seulement');
  expect(envois.at(-1)).toMatchObject({ table: 'chantiers', methode: 'PATCH', corps: { consultation: 'inscrits', id: 'ch1' } });
  const isf = sac.getByRole('button', { name: /^ISF n° 1 · Activité voie/ });
  await expect(isf).toContainText('Lu par 1 sur 2');
  // Les agents du chantier : Paul responsable, Léa inscrite.
  const agentsCh = sac.getByRole('list', { name: 'Agents de RVB Test · Lieusaint – Melun' });
  await expect(agentsCh.getByRole('listitem')).toHaveText([/Paul Martin/, /Léa Durand/]);
  await expect(agentsCh.getByRole('listitem').first().getByRole('checkbox', { name: 'Responsable' })).toBeChecked();
  // L'accueil sécurité, déposé par Paul depuis son téléphone, à signer : Paul a signé, Léa pas encore.
  const accueil = sac.getByRole('button', { name: /^Accueil sécurité/ });
  await expect(accueil).toContainText('à signer');
  await expect(accueil).toContainText('par Paul Martin');
  await expect(accueil).toContainText('Signé par 1 sur 2');
  await accueil.click();
  await expect(sac.getByRole('list', { name: 'Ont signé « Accueil sécurité »' })).toContainText('Paul Martin');
  await expect(sac.locator('.adm-pas-lu')).toHaveText('Léa Durand');
  // La feuille d'émargement : signée par Paul, cadre vide pour Léa.
  await page.route('**/rest/v1/asp_doc_signatures?select=document_id*signature*', (r) =>
    r.fulfill({ json: [{ ...signatures[0], signature: `data:image/png;base64,${readFileSync('e2e/fixtures/signature.png').toString('base64')}` }] }),
  );
  await sac.getByRole('button', { name: 'Feuille d’émargement (PDF)' }).click();
  const apercu = page.getByRole('dialog', { name: /^Aperçu du PDF/ });
  await expect(apercu).toContainText(/Emargement-Accueil-securite/);
  await shot(page, '85d-admin-emargement');
  const dl = page.waitForEvent('download');
  await apercu.getByRole('button', { name: 'Partager ou enregistrer' }).click();
  const feuille = await dl;
  await expect(apercu).toHaveCount(0);
  expect(feuille.suggestedFilename()).toMatch(/^Emargement-Accueil-securite-.*\.pdf$/);
  if (process.env.SHOTS) await feuille.saveAs('e2e-shots/emargement.pdf');
  await shot(page, '85c-admin-signatures');
  // Léa devient responsable aussi.
  await agentsCh.getByRole('listitem').filter({ hasText: 'Léa Durand' }).getByRole('checkbox', { name: 'Responsable' }).check();
  await expect(page.locator('.adm-msg')).toContainText('Léa Durand est maintenant responsable du chantier.');
  expect(envois.find((e) => e.table === 'membres' && e.methode === 'PATCH')!.corps).toMatchObject({ responsable: true, code_id: 'eq.c1' });
  await isf.click();
  await expect(sac.getByRole('list', { name: 'Ont lu « ISF n° 1 · Activité voie »' })).toContainText('Paul Martin');
  await expect(sac.locator('.adm-pas-lu')).toHaveText('Léa Durand');
  await shot(page, '85-admin-sac');

  // Le document s'ouvre dans l'appli.
  await sac.getByRole('button', { name: 'Ouvrir' }).click();
  const lecteur = page.getByRole('dialog', { name: 'Document : ISF n° 1 · Activité voie' });
  await expect(lecteur.locator('.lect-page.dessinee')).toBeVisible({ timeout: 20_000 });
  await expect(lecteur.getByRole('button', { name: 'J’ai lu ce document' })).toHaveCount(0);
  await lecteur.getByRole('button', { name: 'Fermer le document' }).click();

  // Nouvelle version de l'ISF : l'ancienne est retirée.
  await sac.getByRole('button', { name: 'Nouvelle version' }).click();
  const nv = page.getByRole('dialog', { name: 'Nouvelle version' });
  await expect(nv.getByLabel('Nom du document')).toHaveValue('ISF n° 1 · Activité voie');
  await nv.getByLabel('Nom du document').fill('ISF n° 1 · Activité voie');
  await nv.getByLabel('Référence ou indice (facultatif)').fill('Indice 2');
  await nv.getByLabel(/^Fichier/).setInputFiles('e2e/fixtures/document-test.pdf');
  await nv.getByRole('button', { name: 'Déposer la nouvelle version' }).click();
  await expect(page.locator('.adm-msg')).toContainText('Nouvelle version de « ISF n° 1 · Activité voie » déposée');
  const post = envois.find((e) => e.table === 'docs' && e.methode === 'POST')!.corps;
  expect(post).toMatchObject({ entreprise_id: 'e1', chantier_id: 'ch1', code_id: null, categorie: 'isf', reference: 'Indice 2', remplace_id: 'd1', type: 'application/pdf', ajoute_par: email });
  expect(String(post.chemin)).toMatch(/^e1\/chantiers\/ch1\/[0-9a-f-]{36}-document-test\.pdf$/);
  expect(fichiers).toEqual([`asp-documents/${post.chemin}`]);
  await expect.poll(() => envois.find((e) => e.table === 'docs' && e.methode === 'PATCH')?.corps).toMatchObject({ id: 'd1' });
  await expect(sac.getByRole('button', { name: /^ISF n° 1 · Activité voie.*Indice 2.*nouvelle version/ })).toBeVisible();

  // Un document de plus : la CSF.
  await sac.getByRole('button', { name: 'Ajouter un document' }).click();
  const aj = page.getByRole('dialog', { name: 'Ajouter un document' });
  await aj.getByLabel('Sorte de document').selectOption('csf');
  await aj.getByLabel('Nom du document').fill('CSF du chantier');
  await aj.getByLabel('Fin de validité (facultatif)').fill(jour(120));
  await aj.getByLabel('À faire signer').check();
  await aj.getByLabel(/^Fichier/).setInputFiles('e2e/fixtures/document-test.pdf');
  await shot(page, '86-admin-ajout-doc');
  await aj.getByRole('button', { name: 'Déposer le document' }).click();
  await expect(page.locator('.adm-msg')).toContainText('« CSF du chantier » déposé dans la fiche.');
  await expect(sac.getByRole('heading', { name: 'CSF', exact: true })).toBeVisible();
  expect(envois.filter((e) => e.table === 'docs' && e.methode === 'POST').at(-1)!.corps).toMatchObject({ categorie: 'csf', a_signer: true });
  await sac.getByRole('button', { name: 'Fermer' }).first().click();

  // La liste des fiches, et une nouvelle fiche.
  await expect(page.getByRole('list', { name: 'Fiches des chantiers' })).toContainText('2 formations · 4 documents · 2 agents dont 2 responsables · 1 périmé');
  await page.getByRole('button', { name: 'Nouvelle fiche chantier' }).click();
  const ns = page.getByRole('dialog', { name: 'Nouvelle fiche chantier' });
  await ns.getByLabel('Nom du chantier').fill('Suite rapide Test');
  await ns.getByLabel('Ligne (facultatif)').fill('752 000');
  await ns.getByLabel('Début').fill(jour(10));
  await ns.getByLabel('Fin').fill(jour(5));
  await ns.getByRole('button', { name: 'Créer la fiche' }).click();
  await expect(ns.getByRole('alert')).toHaveText('La fin du chantier est avant son début.');
  await ns.getByLabel('Fin').fill(jour(40));
  await ns.getByRole('button', { name: 'Créer la fiche' }).click();
  await expect(page.locator('.adm-msg')).toContainText('Fiche « Suite rapide Test » créée');
  expect(envois.find((e) => e.table === 'chantiers' && e.methode === 'POST')!.corps).toMatchObject({ entreprise_id: 'e1', nom: 'Suite rapide Test', ligne: '752000', cree_par: email });
  const nouveau = page.getByRole('dialog', { name: 'Suite rapide Test' });
  await expect(nouveau).toContainText('Aucun document');
  // Personne n'y est inscrit : on inscrit tout le monde d'un coup.
  await expect(nouveau).toContainText('Aucun agent inscrit.');
  await nouveau.getByRole('button', { name: 'Inscrire tous (2)' }).click();
  await expect(page.locator('.adm-msg')).toContainText('2 agents inscrits au chantier.');
  expect(envois.find((e) => e.table === 'membres' && e.methode === 'POST')!.corps.lignes).toEqual([
    { chantier_id: 'chn2', code_id: 'c1', entreprise_id: 'e1', responsable: false, ajoute_le: expect.any(String) },
    { chantier_id: 'chn2', code_id: 'c2', entreprise_id: 'e1', responsable: false, ajoute_le: expect.any(String) },
  ]);
  await expect(nouveau.getByRole('list', { name: 'Agents de Suite rapide Test' }).getByRole('listitem')).toHaveCount(2);
  await nouveau.getByRole('button', { name: 'Fermer' }).first().click();
  await shot(page, '87-admin-sacs');

  // Fiche de Léa : son dossier personnel, et l'ajout d'une autorisation d'accès.
  await page.getByRole('tab', { name: 'Agents' }).click();
  await page.getByRole('listitem', { name: /^Léa Durand/ }).click();
  const dossier = page.getByRole('list', { name: 'Dossier de Léa Durand' });
  await expect(dossier).toContainText('Carte TES annonceur · TES-0000');
  await expect(dossier).toContainText(/Périmé depuis le .* · ajouté par l’agent/);
  await expect(dossier).toContainText(/Accès emprises 2027.*envoyé par Paul Martin · signé le/);
  await page.getByRole('button', { name: 'Ajouter à son dossier' }).click();
  const ad = page.getByRole('dialog', { name: 'Dossier de Léa Durand' });
  await ad.getByLabel('Sorte de document').selectOption('emprise');
  await ad.getByLabel('Nom du document').fill('Autorisation d’accès aux emprises');
  await ad.getByLabel('Fin de validité (facultatif)').fill(jour(300));
  await ad.getByLabel(/^Fichier/).setInputFiles('e2e/fixtures/photo-vegetation.jpg');
  await ad.getByRole('button', { name: 'Déposer le document' }).click();
  await expect(page.locator('.adm-msg')).toContainText('« Autorisation d’accès aux emprises » ajouté au dossier de Léa Durand.');
  const perso = envois.filter((e) => e.table === 'docs' && e.methode === 'POST').at(-1)!.corps;
  expect(perso).toMatchObject({ code_id: 'c1', chantier_id: null, categorie: 'emprise', type: 'image/jpeg' });
  expect(String(perso.chemin)).toMatch(/^e1\/agents\/c1\//);
  await expect(dossier).toContainText('Autorisation d’accès aux emprises');
  await dossier.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot(page, '88-admin-dossier-agent');
});
