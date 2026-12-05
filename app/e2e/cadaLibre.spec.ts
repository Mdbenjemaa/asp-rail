import type { Locator, Page } from '@playwright/test';
import { expect, fakeShare, openApp, shot, test } from './helpers';

const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Chantier ASP du jour (fictif), avec une voie : de quoi faire le calcul de la fiche. */
const CHANTIER = {
  id: 'c-cada',
  created: Date.now(),
  updated: Date.now(),
  nom: 'Traverses',
  date: aujourdhui(),
  ligne: '830000',
  pkDebut: 28.718,
  pkFin: 28.768,
  voies: [{ id: 'v1', nom: 'V1', sens: 'croissant', vitesse: 160, role: 'travail', interdite: false }],
  agents: [],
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

test('fiche CADA sans équipe importée : un agent de l’entreprise la reçoit, un annonceur sans code signe sur le téléphone de l’ASP', async ({ page }) => {
  await fakeShare(page);
  const envois: Record<string, unknown>[] = [];
  let envoyees: unknown[] = [];
  await page.route('**/rest/v1/rpc/asp_mon_equipe', (r) => r.fulfill({ json: { ok: true, equipes: [] } }));
  await page.route('**/rest/v1/rpc/asp_cada_mes_fiches', (r) => r.fulfill({ json: { ok: true, envoyees, recues: [] } }));
  await page.route('**/rest/v1/rpc/asp_cada_agents', (r) =>
    r.fulfill({
      json: {
        ok: true,
        agents: [
          { id: 'c-karim', nom: 'Karim Benali', planning: '"Traverses" · [ANN] · 21h00-05h00' },
          { id: 'c-tom', nom: 'Tom Girard', planning: null },
        ],
      },
    }),
  );
  await page.route('**/rest/v1/rpc/asp_cada_remplir', async (r) => {
    const b = r.request().postDataJSON() as { p_fiche: Record<string, unknown>; p_sur_place: { nom: string; signature: string }[] };
    envois.push(b);
    const f = b.p_fiche;
    const base = {
      equipe_id: null, membre_id: null, date: aujourdhui(), heure: f.heure, chantier: f.chantier, ligne_de: f.ligne_de, ligne_a: f.ligne_a,
      colonnes: f.colonnes, asp_nom: 'Tests', asp_signature: f.asp_signature, cree_le: new Date().toISOString(),
    };
    const sp = b.p_sur_place[0];
    envoyees = [
      { ...base, id: 'f13', numero: 13, annonceur_nom: sp.nom, annonceur_signature: sp.signature, signe_le: new Date().toISOString(), sur_place: true },
      { ...base, id: 'f12', numero: 12, annonceur_nom: 'Karim Benali', annonceur_signature: null, signe_le: null, sur_place: false },
    ];
    await r.fulfill({
      json: {
        ok: true,
        fiches: [
          { numero: 12, annonceur: 'Karim Benali', sur_place: false },
          { numero: 13, annonceur: sp.nom, sur_place: true },
        ],
      },
    });
  });
  await openApp(page, { home: true, storage: { 'asp-chantiers-v1': [CHANTIER], 'asp-activite': 'asp' } });

  // Pas d'équipe d'annonce : la carte « Fiche CADA » sur l'accueil.
  await expect(page.getByRole('region', { name: 'Mon équipe d’annonce' })).toHaveCount(0);
  const carte = page.getByRole('region', { name: 'Fiche CADA', exact: true });
  await carte.getByRole('button', { name: 'Fiche CADA à faire signer' }).click();
  const envoi = page.getByRole('dialog', { name: 'Fiche CADA à faire signer' });
  await expect(envoi).toContainText('Pas d’équipe d’annonce importée');
  await expect(envoi.locator('.cada-calcul').first()).toContainText(' s = ');

  // Un agent de l'entreprise, choisi par son nom : il signe sur son téléphone.
  await envoi.getByRole('button', { name: 'Agent de l’entreprise' }).click();
  const choix = page.getByRole('dialog', { name: 'Agent de l’entreprise' });
  await expect(choix.getByRole('button', { name: 'Karim Benali' })).toContainText('Au planning');
  await choix.getByLabel('Chercher un agent').fill('kar');
  await expect(choix.getByRole('button', { name: 'Tom Girard' })).toHaveCount(0);
  await choix.getByRole('button', { name: 'Karim Benali' }).click();
  await expect(choix).toBeHidden();
  await expect(envoi.getByRole('list', { name: 'Agents de l’entreprise qui reçoivent la fiche' })).toContainText('Karim Benali');

  // Un annonceur sans code d'accès : son nom, et il signe sur le téléphone de l'ASP.
  await envoi.getByRole('button', { name: 'Annonceur sans code d’accès' }).click();
  await envoi.getByLabel('Nom de l’annonceur 1').fill('Paul Martin');
  await signer(page, envoi.getByLabel('Cadre de signature'));
  const valider = envoi.getByRole('button', { name: /^Envoyer à 2 annonceurs/ });
  await expect(valider).toBeDisabled();
  await expect(envoi).toContainText('Fais signer Paul Martin sur ton téléphone.');
  await signer(page, envoi.getByLabel('Signature de l’annonceur 1'));
  await envoi.getByRole('group', { name: 'Annonceur qui signe sur ton téléphone 1' }).scrollIntoViewIfNeeded();
  await shot(page, '93-cada-sans-equipe');
  await valider.click();
  await expect(envoi).toBeHidden();
  await expect(page.locator('.ds-snack')).toContainText('Fiches CADA n° 12 à 13 : 1 signée sur ton téléphone, 1 à signer sur le téléphone de l’annonceur.');
  expect(envois).toHaveLength(1);
  expect(envois[0]).toMatchObject({
    p_code: 'TESTTEST',
    p_equipe: null,
    p_membres: [],
    p_agents: ['c-karim'],
    p_sur_place: [{ nom: 'Paul Martin', signature: expect.stringMatching(/^data:image\/png;base64,/) }],
    p_fiche: { chantier: 'Traverses', colonnes: [expect.objectContaining({ vitesse: 160 })] },
  });

  // Le suivi du jour, sur la carte.
  const suivi = carte.getByRole('list', { name: 'Fiches CADA envoyées' });
  await expect(suivi.getByRole('listitem', { name: 'Fiche 13 Paul Martin : signée' })).toContainText('Signée sur ton téléphone à');
  await expect(suivi.getByRole('listitem', { name: 'Fiche 12 Karim Benali : en attente' })).toBeVisible();
  await carte.scrollIntoViewIfNeeded();
  await shot(page, '93b-cada-suivi-sans-equipe');

  // Le menu : mes fiches, et une nouvelle fiche.
  await page.getByRole('button', { name: /^Réglages : affichage/ }).click();
  await page.getByRole('button', { name: 'Fiches CADA' }).click();
  const mes = page.getByRole('dialog', { name: 'Fiches CADA' });
  await expect(mes.getByRole('list', { name: 'Fiches CADA envoyées par moi' })).toContainText('n° 13 · Paul Martin');
  await expect(mes.getByRole('list', { name: 'Fiches CADA envoyées par moi' })).toContainText('signée sur ton téléphone à');
  await mes.getByRole('button', { name: 'Nouvelle fiche CADA' }).click();
  await expect(page.getByRole('dialog', { name: 'Fiche CADA à faire signer' })).toContainText('Pas d’équipe d’annonce importée');
});
