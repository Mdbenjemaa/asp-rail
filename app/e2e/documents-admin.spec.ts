import { readFileSync } from 'node:fs';
import { expect, openApp, shot, test } from './helpers';

const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString();
const jour = (k: number) => {
  const d = new Date(Date.now() + k * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const PDF = readFileSync('e2e/fixtures/document-test.pdf');

test('administrateur : sac à documents d’un chantier, qui a lu, ajout et nouvelle version, dossier personnel d’un agent', async ({ page }) => {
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
    { ...base, id: 'p1', chantier_id: null, code_id: 'c1', categorie: 'habilitation', titre: 'Carte TES annonceur', reference: 'TES-0000', valide_au: jour(-3), chemin: 'e1/agents/c1/p1.jpg', nom_fichier: 'tes.jpg', type: 'image/jpeg', cree_le: iso(20000), par_agent: true },
  ];
  const lectures = [{ document_id: 'd1', code_id: 'c2', nom: 'Paul Martin', lu_le: iso(600) }];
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
  await page.route('**/rest/v1/asp_doc_lectures**', (r) => r.fulfill({ json: lectures }));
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

  // Le sac du chantier s'ouvre : qui a lu l'ISF, qui ne l'a pas lue.
  const sac = page.getByRole('dialog', { name: 'RVB Test · Lieusaint – Melun' });
  await expect(sac).toContainText('Ligne 830 000 · Entre Lieusaint et Melun');
  const isf = sac.getByRole('button', { name: /^ISF n° 1 · Activité voie/ });
  await expect(isf).toContainText('Lu par 1 sur 2');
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
  await aj.getByLabel(/^Fichier/).setInputFiles('e2e/fixtures/document-test.pdf');
  await shot(page, '86-admin-ajout-doc');
  await aj.getByRole('button', { name: 'Déposer le document' }).click();
  await expect(page.locator('.adm-msg')).toContainText('« CSF du chantier » déposé dans le sac.');
  await expect(sac.getByRole('heading', { name: 'CSF', exact: true })).toBeVisible();
  await sac.getByRole('button', { name: 'Fermer' }).first().click();

  // La liste des sacs, et un nouveau sac.
  await expect(page.getByRole('list', { name: 'Sacs à documents des chantiers' })).toContainText('3 documents · 1 périmé');
  await page.getByRole('button', { name: 'Nouveau sac à documents' }).click();
  const ns = page.getByRole('dialog', { name: 'Nouveau sac à documents' });
  await ns.getByLabel('Nom du chantier').fill('Suite rapide Test');
  await ns.getByLabel('Ligne (facultatif)').fill('752 000');
  await ns.getByLabel('Début').fill(jour(10));
  await ns.getByLabel('Fin').fill(jour(5));
  await ns.getByRole('button', { name: 'Créer le sac' }).click();
  await expect(ns.getByRole('alert')).toHaveText('La fin du chantier est avant son début.');
  await ns.getByLabel('Fin').fill(jour(40));
  await ns.getByRole('button', { name: 'Créer le sac' }).click();
  await expect(page.locator('.adm-msg')).toContainText('Sac « Suite rapide Test » créé');
  expect(envois.find((e) => e.table === 'chantiers' && e.methode === 'POST')!.corps).toMatchObject({ entreprise_id: 'e1', nom: 'Suite rapide Test', ligne: '752000', cree_par: email });
  await expect(page.getByRole('dialog', { name: 'Suite rapide Test' })).toContainText('Le sac est vide');
  await page.getByRole('dialog', { name: 'Suite rapide Test' }).getByRole('button', { name: 'Fermer' }).first().click();
  await shot(page, '87-admin-sacs');

  // Fiche de Léa : son dossier personnel, et l'ajout d'une autorisation d'accès.
  await page.getByRole('tab', { name: 'Agents' }).click();
  await page.getByRole('listitem', { name: /^Léa Durand/ }).click();
  const dossier = page.getByRole('list', { name: 'Dossier de Léa Durand' });
  await expect(dossier).toContainText('Carte TES annonceur · TES-0000');
  await expect(dossier).toContainText(/Périmé depuis le .* · ajouté par l’agent/);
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
