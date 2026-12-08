import type { Page } from '@playwright/test';
import { expect, openApp, shot, test } from './helpers';

test.describe.configure({ mode: 'parallel' });

const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString();

/** Chantier ASP du jour, pas encore en place. */
const CHANTIER = {
  id: 'c-equipe',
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

interface Serveur {
  presences: { p_nom: string; p_tel: string; p_presence: { niveau: string; titre: string } | null }[];
  /** Fonctions du serveur appelées sans réponse prévue ici (les routes déclarées après passent avant). */
  rpc: string[];
}

/** Chantier partagé K7P-3QX simulé, et l'équipe vue par le chef. */
async function fakeServeur(page: Page, opts: { chef: boolean }) {
  const srv: Serveur = { presences: [], rpc: [] };
  const session = { ok: true, code: 'K7P3QX', nom: 'Remplacement traverses', expire_le: new Date(Date.now() + 86_400_000).toISOString() };
  await page.route('**/rest/v1/rpc/**', async (route) => {
    srv.rpc.push(route.request().url().split('/rpc/')[1]);
    await route.fallback();
  });
  await page.route('**/rest/v1/rpc/asp_rejoindre_session', (route) => route.fulfill({ json: session }));
  await page.route('**/rest/v1/rpc/asp_voir_session', (route) => route.fulfill({ json: { ...session, partages: [] } }));
  await page.route('**/rest/v1/rpc/asp_presence', async (route) => {
    srv.presences.push(route.request().postDataJSON() as Serveur['presences'][number]);
    await route.fulfill({ json: { ok: true, chef: opts.chef } });
  });
  const membres = [
    { appareil: 'tel-karim-0001', nom: 'Karim B.', tel: '06 11 22 33 44', entreprise: 'ETF', activite: 'chaine', titre: 'Annonceur A1', etat: 'En poste au PK 28+300', niveau: 'en-place', details: ['Annonceur A1 · PK 28+300'], rejoint_le: iso(50), en_poste_depuis: iso(40), maj: iso(1) },
    { appareil: 'tel-nadia-0002', nom: 'Nadia R.', tel: '06 55 66 77 88', entreprise: 'ETF', activite: 'pn', titre: 'PN 26', etat: 'Prise de poste en cours (2/5)', niveau: 'attente', details: ['PN 26 · VC · Lieusaint'], rejoint_le: iso(30), en_poste_depuis: null, maj: iso(12) },
  ];
  await page.route('**/rest/v1/rpc/asp_equipe', (route) =>
    route.fulfill({
      json: {
        ok: true,
        presences: membres,
        journal: [
          { nom: 'Nadia R.', niveau: 'attente', etat: 'PN 26 · Prise de poste en cours (2/5)', t: iso(20) },
          { nom: 'Karim B.', niveau: 'en-place', etat: 'Annonceur A1 · En poste au PK 28+300', t: iso(40) },
        ],
      },
    }),
  );
  return srv;
}

test('agent : présence envoyée d’office (mission du jour), il est prévenu ; pas d’appel des présents', async ({ page }) => {
  const srv = await fakeServeur(page, { chef: false });
  await openApp(page, { home: true, path: './#chantier=K7P-3QX', storage: { 'asp-chantiers-v1': [CHANTIER] } });
  const panneau = page.getByRole('region', { name: 'Chantier partagé' });
  await expect(panneau).toContainText('ton chef d’équipe et ton entreprise voient');
  await expect(panneau).toContainText('Pas ta position GPS');
  await expect(panneau.getByRole('region', { name: 'Mon équipe', exact: true })).toHaveCount(0);

  // Sans rien activer : la présence part avec la mission du jour (chantier pas encore en place).
  await expect.poll(() => srv.presences.length, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(srv.presences[srv.presences.length - 1]).toMatchObject({ p_nom: 'Tests', p_presence: { niveau: 'attente', titre: 'Traverses' } });

  // Le téléphone pour le chef : gardé et envoyé avec la présence.
  await panneau.getByLabel('Mon téléphone').fill('06 12 34 56 78');
  await expect.poll(() => srv.presences[srv.presences.length - 1].p_tel, { timeout: 10_000 }).toBe('06 12 34 56 78');

  // L'appel des présents est retiré : ni bandeau « Présent », ni réponse envoyée.
  await expect(page.getByRole('alertdialog', { name: 'Appel des présents' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Présent', exact: true })).toHaveCount(0);
  expect(srv.rpc.filter((x) => /appel/.test(x))).toEqual([]);
});

test('chef d’équipe : son équipe (en poste depuis, sans nouvelles), l’appeler ; plus de « Faire l’appel »', async ({ page }) => {
  const srv = await fakeServeur(page, { chef: true });
  await openApp(page, {
    home: true,
    path: './#chantier=K7P-3QX',
    storage: { 'asp-chantiers-v1': [CHANTIER], 'asp-acces': { code: 'TESTTEST', nom: 'Tests', verifie: Date.now(), chef: true } },
  });
  const equipe = page.getByRole('region', { name: 'Mon équipe', exact: true });
  await expect(equipe).toContainText('2 sur le chantier · 1 en poste');
  const karim = equipe.locator('.eq-membre').filter({ hasText: 'Karim B.' });
  await expect(karim).toContainText(/En poste depuis \d\d:\d\d/);
  await expect(karim).toContainText('Annonceur A1');
  await expect(karim.getByRole('link', { name: 'Appeler Karim B.' })).toHaveAttribute('href', 'tel:0611223344');
  const nadia = equipe.locator('.eq-membre').filter({ hasText: 'Nadia R.' });
  await expect(nadia).toContainText('Mission ouverte');
  await expect(nadia).toContainText('Pas de nouvelles depuis');
  await shot(page, '51-chef-equipe');

  await expect(nadia.getByRole('link', { name: 'Appeler Nadia R.' })).toHaveAttribute('href', 'tel:0655667788');
  await expect(equipe.getByRole('button', { name: /appel/i })).toHaveCount(0);
  expect(srv.rpc.filter((x) => /appel/.test(x))).toEqual([]);

  await equipe.getByRole('button', { name: /Historique du chantier/ }).click();
  await expect(equipe.locator('.eq-journal')).toContainText('Karim B. · Annonceur A1 · En poste au PK 28+300');
});
