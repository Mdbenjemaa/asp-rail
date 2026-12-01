import type { Locator, Page } from '@playwright/test';
import { expect, openApp, shot, test } from './helpers';

const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString();
const jour = (k: number) => {
  const d = new Date(Date.now() + k * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function signer(page: Page, cadre: Locator) {
  await cadre.scrollIntoViewIfNeeded();
  const b = (await cadre.boundingBox())!;
  await page.mouse.move(b.x + 30, b.y + b.height / 2);
  await page.mouse.down();
  for (const [dx, dy] of [
    [70, -20],
    [120, 15],
    [170, -10],
  ])
    await page.mouse.move(b.x + dx, b.y + b.height / 2 + dy, { steps: 4 });
  await page.mouse.up();
}

test('agent : son matériel dans la mission, la réception signée, le rappel d’échéance, le matériel utilisé sur le PDF', async ({ page }) => {
  await page.route('**/rest/v1/rpc/asp_verifier_code', (r) =>
    r.fulfill({ json: { ok: true, nom: 'Démo agence', hors_ligne_h: 720, expire_le: null, chef: false, demo: true, entreprise: { id: 'e1', nom: 'ETF', modules: {}, logo_v: 0 } } }),
  );
  page.on('dialog', (d) => void d.accept());
  await openApp(page, { gate: true, path: './#code=DEMO-ABCD' });
  const accueil = page.getByRole('main', { name: 'Accueil', exact: true });
  await accueil.getByRole('button', { name: /^AP LAM \/ S9 :/ }).click();

  // En haut : ce qui demande l'attention ; en bas : la liste.
  const rappel = page.getByRole('button', { name: /^Mon matériel/ });
  await expect(rappel).toContainText('1 à confirmer, 1 échéance ou retour à voir');
  await rappel.click();
  const section = page.getByRole('region', { name: 'Mon matériel' });
  await expect(section).toContainText('Voiture de service');
  await expect(section).not.toContainText('Trompe');
  const petards = section.getByRole('button', { name: /^Pétards \(boîte de 10\) LOT-4471 : À confirmer/ });
  // Le rappel amène bien jusqu'à la liste.
  await expect(section.getByRole('heading').first()).toBeInViewport();
  await page.waitForTimeout(400);
  await shot(page, '72-mon-materiel');
  await petards.click();

  const fiche = page.getByRole('dialog', { name: 'Pétards (boîte de 10) · LOT-4471' });
  await expect(fiche).toContainText('Péremption');
  const ok = fiche.getByRole('button', { name: 'Je confirme avoir reçu ce matériel' });
  await expect(ok).toBeDisabled();
  await signer(page, fiche.getByLabel('Cadre de signature'));
  await shot(page, '73-materiel-signer');
  await ok.click();
  await expect(page.locator('.ds-snack')).toContainText('Pétards (boîte de 10) : réception confirmée.');
  await expect(section.getByRole('button', { name: /^Pétards \(boîte de 10\) LOT-4471 : Péremption : dans 12 jours/ })).toBeVisible();

  // Annonce : la voiture, la radio et la trompe sont proposées sur le PDF (cochées), pas les pétards.
  await page.getByRole('button', { name: 'Revenir à l’accueil (changer de mission)' }).click();
  await accueil.getByRole('button', { name: /^Annonce :/ }).click();
  await page.getByRole('region', { name: 'Mon chantier' }).getByRole('button', { name: 'Ouvrir la fiche' }).click();
  const fc = page.getByRole('dialog', { name: /^Fiche chantier/ });
  await fc.getByRole('button', { name: 'Partager' }).click();
  await page.getByRole('dialog', { name: 'Partager' }).getByRole('button', { name: /Fiche CADA en PDF/ }).click();
  const exp = page.getByRole('dialog', { name: 'Exporter en PDF' });
  const utilise = exp.getByRole('group', { name: 'Matériel utilisé (écrit sur le PDF)' });
  await expect(utilise.getByRole('checkbox')).toHaveCount(3);
  await expect(utilise.getByRole('checkbox', { name: 'Voiture de service · FX-217-KL' })).toBeChecked();
  await expect(utilise).not.toContainText('Pétards');
});

test('administrateur : alerte d’échéance, attribuer une voiture, enregistrer son retour, matériel sur la fiche de l’agent', async ({ page }) => {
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
    { id: 'c0', code: 'KM7PQ2XZ', nom: 'Karim B.', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(1), expire_le: null, hors_ligne_h: 720, chef: true },
    { id: 'c1', code: 'NB4RT7WA', nom: 'Sofiane M.', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(14), expire_le: null, hors_ligne_h: 720, chef: false },
  ];
  await page.route('**/rest/v1/asp_codes**', (r) => r.fulfill({ json: codes }));
  await page.route('**/rest/v1/asp_appareils**', (r) => r.fulfill({ json: [] }));
  await page.route('**/rest/v1/asp_sessions**', (r) => r.fulfill({ json: [] }));
  const vide = {
    modele: '', km_remise: null, carte_carburant: '', etat_remise: 'bon', retour_prevu: null, echeance: null, echeance_quoi: '', note: '', remise_par: '',
    remise_sign_admin: null, recu_le: null, remise_sign_agent: null, rendu_le: null, etat_retour: null, km_retour: null, retour_par: '', retour_sign_admin: null,
    retour_confirme_le: null, retour_sign_agent: null, cree_le: iso(0), maj: iso(0),
  };
  const materiel: Record<string, unknown>[] = [
    { ...vide, id: 'm1', entreprise_id: 'e1', code_id: 'c1', genre: 'equipement', nom: 'Pétards (boîte de 10)', numero: 'LOT-4471', metier: 'lam', remis_le: jour(-30), recu_le: iso(40000), echeance: jour(-3), echeance_quoi: 'Péremption' },
  ];
  const envois: { methode: string; corps: Record<string, unknown> }[] = [];
  await page.route('**/rest/v1/asp_materiel**', async (r) => {
    const req = r.request();
    const id = new URL(req.url()).searchParams.get('id')?.replace(/^eq\./, '');
    if (req.method() === 'POST') {
      const corps = req.postDataJSON();
      envois.push({ methode: 'POST', corps });
      const ligne = { ...vide, ...(Array.isArray(corps) ? corps[0] : corps), id: `m${materiel.length + 1}`, recu_le: null };
      materiel.unshift(ligne);
      return r.fulfill({ json: ligne });
    }
    if (req.method() === 'PATCH') {
      const corps = req.postDataJSON();
      envois.push({ methode: 'PATCH', corps });
      const ligne = materiel.find((x) => x.id === id)!;
      Object.assign(ligne, corps);
      return r.fulfill({ json: ligne });
    }
    if (id) return r.fulfill({ json: materiel.find((x) => x.id === id) });
    return r.fulfill({ json: materiel });
  });

  await openApp(page, { gate: true, path: './#admin' });
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();

  // Aujourd'hui : la péremption dépassée remonte, et mène à la fiche du matériel.
  const alerte = page.locator('.adm-alertes').getByRole('button', { name: /Pétards \(boîte de 10\) LOT-4471 \(Sofiane M\.\) · Péremption : dépassée depuis 3 jours/ });
  await expect(alerte).toBeVisible();
  await alerte.click();
  const fp = page.getByRole('dialog', { name: 'Pétards (boîte de 10) · LOT-4471' });
  await expect(fp).toContainText('Signée par l’agent le');
  await fp.getByRole('button', { name: 'Fermer' }).first().click();

  // Attribuer une voiture à Karim.
  await page.getByRole('button', { name: 'Attribuer du matériel' }).click();
  const att = page.getByRole('dialog', { name: 'Attribuer du matériel' });
  await att.getByLabel('Agent').selectOption({ label: 'Karim B.' });
  await att.getByRole('radiogroup', { name: 'Genre' }).getByRole('radio', { name: 'Véhicule' }).click();
  await att.getByLabel('Véhicule').fill('Voiture de service');
  await att.getByLabel('Immatriculation').fill('fx-217-kl');
  await att.getByLabel('Modèle').fill('Renault Kangoo');
  await att.getByLabel('Kilomètres à la remise').fill('48 210');
  await att.getByLabel('Contrôle ou péremption (facultatif)').fill('Contrôle technique');
  await att.getByLabel('Date de l’échéance').fill(jour(200));
  await att.getByLabel('Remis par (ton nom)').fill('Responsable d’agence');
  await signer(page, att.getByLabel('Cadre de signature'));
  await shot(page, '70-admin-attribuer');
  await att.getByRole('button', { name: 'Attribuer' }).click();
  await expect(page.locator('.adm-msg')).toContainText('Voiture de service : remise à Karim B. enregistrée');
  const post = envois.find((e) => e.methode === 'POST')!.corps;
  expect(post).toMatchObject({ code_id: 'c0', genre: 'vehicule', numero: 'FX-217-KL', modele: 'Renault Kangoo', km_remise: 48210, echeance_quoi: 'Contrôle technique', metier: 'tous' });
  expect(String(post.remise_sign_admin)).toMatch(/^data:image\/png;base64,/);
  const ligne = page.getByRole('list', { name: 'Matériel' }).getByRole('listitem', { name: /^Voiture de service FX-217-KL : Karim B\./ });
  await expect(ligne).toContainText('À confirmer par l’agent');
  await shot(page, '71-admin-materiel');

  // Retour de la voiture.
  await ligne.click();
  const fv = page.getByRole('dialog', { name: 'Voiture de service · FX-217-KL · Renault Kangoo' });
  await fv.getByRole('button', { name: 'Enregistrer le retour' }).click();
  const rt = page.getByRole('dialog', { name: 'Retour du matériel' });
  await rt.getByLabel('Kilomètres au retour').fill('49 980');
  await rt.getByRole('radiogroup', { name: 'État au retour' }).getByRole('radio', { name: 'Abîmé' }).click();
  await rt.getByRole('button', { name: 'Enregistrer le retour' }).click();
  // La demande part juste après le toucher : on l'attend.
  await expect.poll(() => envois.find((e) => e.methode === 'PATCH')?.corps).toMatchObject({ etat_retour: 'abime', km_retour: 49980, retour_par: 'Responsable d’agence' });
  await expect(fv).toContainText('Pas encore confirmé par l’agent');
  await expect(fv.getByRole('button', { name: 'Fiche de retour (PDF)' })).toBeVisible();
  await fv.getByRole('button', { name: 'Fermer' }).first().click();

  // La fiche de Sofiane montre son matériel.
  await page.getByRole('tab', { name: 'Agents' }).click();
  await page.getByRole('listitem', { name: /^Sofiane M\./ }).click();
  await expect(page.getByRole('list', { name: 'Matériel de Sofiane M.' })).toContainText('Pétards (boîte de 10) · LOT-4471');
});
