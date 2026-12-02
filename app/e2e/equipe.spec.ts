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
  reponses: { p_appel: string }[];
  appels: number;
}

/** Chantier partagé K7P-3QX simulé, avec un appel en cours (ou non) et l'équipe vue par le chef. */
async function fakeServeur(page: Page, opts: { appelOuvert: boolean; chef: boolean }) {
  const srv: Serveur = { presences: [], reponses: [], appels: 0 };
  const session = { ok: true, code: 'K7P3QX', nom: 'Remplacement traverses', expire_le: new Date(Date.now() + 86_400_000).toISOString() };
  let appel = opts.appelOuvert ? { id: 'appel-1', par: 'Chef Martin', lance_le: iso(1), fin_le: new Date(Date.now() + 14 * 60_000).toISOString(), repondu: false } : null;
  await page.route('**/rest/v1/rpc/asp_rejoindre_session', (route) => route.fulfill({ json: session }));
  await page.route('**/rest/v1/rpc/asp_voir_session', (route) => route.fulfill({ json: { ...session, partages: [], appel } }));
  await page.route('**/rest/v1/rpc/asp_presence', async (route) => {
    srv.presences.push(route.request().postDataJSON() as Serveur['presences'][number]);
    await route.fulfill({ json: { ok: true, chef: opts.chef } });
  });
  await page.route('**/rest/v1/rpc/asp_repondre_appel', async (route) => {
    srv.reponses.push(route.request().postDataJSON() as Serveur['reponses'][number]);
    if (appel) appel = { ...appel, repondu: true };
    await route.fulfill({ json: { ok: true } });
  });
  const membres = [
    { appareil: 'tel-karim-0001', nom: 'Karim B.', tel: '06 11 22 33 44', entreprise: 'ETF', activite: 'chaine', titre: 'Annonceur A1', etat: 'En poste au PK 28+300', niveau: 'en-place', details: ['Annonceur A1 · PK 28+300'], rejoint_le: iso(50), en_poste_depuis: iso(40), maj: iso(1) },
    { appareil: 'tel-nadia-0002', nom: 'Nadia R.', tel: '06 55 66 77 88', entreprise: 'ETF', activite: 'pn', titre: 'PN 26', etat: 'Prise de poste en cours (2/5)', niveau: 'attente', details: ['PN 26 · VC · Lieusaint'], rejoint_le: iso(30), en_poste_depuis: null, maj: iso(12) },
  ];
  let appelChef: { id: string; par: string; lance_le: string; fin_le: string; reponses: { appareil: string; nom: string; repondu_le: string }[] } | null = null;
  await page.route('**/rest/v1/rpc/asp_equipe', (route) =>
    route.fulfill({
      json: {
        ok: true,
        presences: membres,
        appel: appelChef,
        journal: [
          { nom: 'Nadia R.', niveau: 'attente', etat: 'PN 26 · Prise de poste en cours (2/5)', t: iso(20) },
          { nom: 'Karim B.', niveau: 'en-place', etat: 'Annonceur A1 · En poste au PK 28+300', t: iso(40) },
        ],
      },
    }),
  );
  await page.route('**/rest/v1/rpc/asp_lancer_appel', async (route) => {
    srv.appels++;
    appelChef = { id: 'appel-2', par: 'Tests', lance_le: iso(0), fin_le: new Date(Date.now() + 15 * 60_000).toISOString(), reponses: [{ appareil: 'tel-karim-0001', nom: 'Karim B.', repondu_le: iso(0) }] };
    await route.fulfill({ json: { ok: true, id: 'appel-2' } });
  });
  return srv;
}

test('agent : présence envoyée d’office (mission du jour), il est prévenu, et répond « Présent » à l’appel', async ({ page }) => {
  const srv = await fakeServeur(page, { appelOuvert: true, chef: false });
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

  // L'appel du chef : bandeau sur l'écran, « Présent ».
  const bandeau = page.getByRole('alertdialog', { name: 'Appel des présents' });
  await expect(bandeau).toContainText('Appel de Chef Martin');
  await shot(page, '50-appel-agent');
  await bandeau.getByRole('button', { name: 'Présent' }).click();
  await expect(bandeau).toHaveCount(0);
  expect(srv.reponses).toEqual([expect.objectContaining({ p_appel: 'appel-1' })]);
  await expect(page.getByText('Présence envoyée à ton chef d’équipe.')).toBeVisible();
});

test('chef d’équipe : son équipe (en poste depuis, sans nouvelles), faire l’appel, qui manque, l’appeler', async ({ page }) => {
  const srv = await fakeServeur(page, { appelOuvert: false, chef: true });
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

  await equipe.getByRole('button', { name: 'Faire l’appel' }).click();
  await expect.poll(() => srv.appels).toBe(1);
  await expect(equipe).toContainText('1 présent sur 2');
  const manque = equipe.getByRole('list', { name: 'Pas encore répondu' });
  await expect(manque).toContainText('Nadia R. n’a pas répondu');
  await expect(manque.getByRole('link', { name: 'Appeler Nadia R.' })).toHaveAttribute('href', 'tel:0655667788');
  await shot(page, '52-chef-appel');

  await equipe.getByRole('button', { name: /Historique du chantier/ }).click();
  await expect(equipe.locator('.eq-journal')).toContainText('Karim B. · Annonceur A1 · En poste au PK 28+300');
});
