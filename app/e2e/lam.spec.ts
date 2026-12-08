import type { Page } from '@playwright/test';
import { EXERCICES_LAM } from '../src/lam/ordre';
import { changerMission, exporterPdf, expect, fakeShare, openApp, pointAtPk, shot, test } from './helpers';

test.describe.configure({ mode: 'parallel' });

/** À une quinzaine de mètres du sémaphore 47 et à 350 m du PN 26 (ligne 830 000). */
const PRES_SEMAPHORE = pointAtPk('830000', 47.05);
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' });

/** Note la dépêche ouverte : objet, n° reçu, et renvoie le numéro proposé par l'appli. */
async function noterDepeche(page: Page, recu: string, objet?: string): Promise<string> {
  const feuille = page.getByRole('dialog', { name: 'Dépêche' });
  if (objet) await feuille.getByLabel('Objet').fill(objet);
  await feuille.getByLabel('N° reçu').fill(recu);
  const donne = await feuille.getByLabel('N° que tu donnes').inputValue();
  expect(donne).toMatch(/^\d{2}$/);
  await feuille.getByRole('button', { name: /^Noter la dépêche à \d{2}:\d{2}$/ }).click();
  await expect(feuille).toHaveCount(0);
  return donne;
}

test('AP S9 : contrôle DSh en direct, début et fin de mission, dépêches, trains travaux comptés, aléa et journal', async ({ page }) => {
  await fakeShare(page);
  await openApp(page, { home: true, gps: PRES_SEMAPHORE });
  await changerMission(page, 'lam');
  await expect(page.getByRole('region', { name: 'Première mission LAM / S9' })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: 'Urgences' })).toBeVisible();

  // Case en direct : signal à moins de 30 m → à vérifier.
  const dsh = page.getByRole('button', { name: /^Contrôle pose DSh : À vérifier, Sémaphore 47 à \d+ m$/ });
  await expect(dsh).toBeVisible({ timeout: 20_000 });
  await shot(page, '30-accueil-lam');
  await dsh.click();
  const controle = page.getByRole('dialog', { name: 'Pose d’un DSh' });
  await expect(controle.getByRole('region', { name: 'Ce que dit ta position' })).toContainText('À vérifier');
  await expect(controle.getByText(/^Sémaphore 47 à \d+ m$/)).toBeVisible();
  await expect(controle.getByText(/^PN 26 à \d+ m$/)).toBeVisible();
  await shot(page, '31-controle-dsh');
  await controle.getByRole('button', { name: 'Retour' }).click();

  // Nouvelle mission S9 : bouclage A3 au GPS, DSh + SAM.
  await page.getByRole('button', { name: 'Nouvelle mission LAM / S9' }).first().click();
  const assistant = page.getByRole('dialog', { name: 'Nouvelle mission LAM / S9' });
  await assistant.getByRole('radio', { name: /^AP S9/ }).click();
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await assistant.getByRole('button', { name: /Utiliser ma position GPS/ }).click();
  const ici = assistant.getByRole('radiogroup', { name: 'Position trouvée' }).getByRole('radio', { name: /^Ligne 830 000 · PK 47\+0\d{2}/ });
  await expect(ici).toBeVisible({ timeout: 20_000 });
  await ici.click();
  await expect(ici).toHaveAttribute('aria-checked', 'true');
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await assistant.getByLabel('Repère du bouclage').fill('A3');
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await assistant.getByLabel('RPTx').fill('M. Jean');
  await assistant.getByRole('button', { name: 'Commencer la mission' }).click();

  // Pas d'étapes à cocher : le début de mission d'un toucher.
  const mission = page.getByRole('dialog', { name: 'Mission · AP S9 · A3 · ligne 830 000' });
  await expect(mission.locator('.ds-check')).toHaveCount(0);
  await expect(mission.getByRole('button', { name: /^Fait à/ })).toHaveCount(0);
  await mission.getByRole('button', { name: 'Début de mission', exact: true }).click();
  await expect(mission.locator('.ds-hero .ds-tag')).toHaveText(/^En cours depuis/);

  // Le carnet de dépêches : numéros pris au hasard, sans suite avec le numéro reçu ni ceux déjà échangés.
  const numeros: string[] = [];
  for (const [objet, recu] of [
    ['Ordre de mise en place du bouclage A3', '50'],
    ['Confirmation de la mise en place', '57'],
  ]) {
    await mission.getByRole('button', { name: 'Noter une dépêche' }).click();
    numeros.push(recu, await noterDepeche(page, recu, objet));
  }
  for (let k = 1; k < numeros.length; k += 2)
    for (let j = 0; j < k; j++) expect(Math.abs(Number(numeros[k]) - Number(numeros[j])), `${numeros[k]} / ${numeros[j]}`).toBeGreaterThan(2);
  await expect(mission.getByText('Carnet de dépêches · 2')).toBeVisible();

  // Un train travaux passé : compté d'un toucher.
  const ttx = mission.getByRole('group', { name: 'Trains travaux passés' });
  await ttx.getByRole('button', { name: 'Un train travaux de plus' }).click();
  await expect(ttx.locator('.cr-compte')).toHaveText('Trains travaux passés : 1');
  await shot(page, '32-mission-s9-pendant');

  // Aléa : la fiche réflexe, notée au journal.
  await mission.getByRole('button', { name: 'Urgence' }).click();
  const urg = page.getByRole('dialog', { name: 'Urgences' });
  await expect(urg.getByRole('button', { name: /Le LAM part en dérive/ })).toHaveCount(0);
  await urg.getByRole('button', { name: /^Aléa ou doute pendant une mission S9/ }).click();
  await expect(urg.locator('.ds-steps li').first()).toHaveText('Aviser le CCh (ou le RPTx)');
  await urg.getByRole('button', { name: 'Noter au journal de la mission' }).click();
  await urg.getByRole('button', { name: 'Retour' }).click();
  await urg.getByRole('button', { name: 'Retour' }).click();

  // Fin de mission d'un toucher, puis le journal partagé.
  await mission.getByRole('button', { name: 'Fin de mission', exact: true }).click();
  await expect(mission.getByRole('heading', { name: 'Mission terminée' })).toBeVisible();
  await mission.getByRole('button', { name: 'Journal', exact: true }).click();
  const pdf = await exporterPdf(page, { nom: 'Moo Test' });
  expect(pdf.name).toMatch(/^Journal-AP-S9-A3-\d{4}-\d{2}-\d{2}-\d{4}\.pdf$/);
  for (const x of ['Journal de mission AP S9', 'AP S9 · A3 · ligne 830 000', 'Agent : Moo Test', 'Plan de situation', 'Début de mission', 'Fin de mission', 'Carnet de dépêches', 'M. Jean', '1 train(s) travaux passé(s)', 'Aléa : aléa ou doute pendant une mission S9'])
    expect(pdf.plat, x).toContain(x);
  expect(pdf.plat).not.toContain('Les étapes');
  for (const x of numeros) expect(pdf.plat).toMatch(new RegExp(`\\b${x}\\b`));
  expect(pdf.images).toBe(0);
  await shot(page, '34-mission-s9-fin');
});

test('AP LAM : début de mission, situations du déplacement, fin de mission', async ({ page }) => {
  await openApp(page, { home: true, storage: { 'asp-activite': 'lam' } });
  await page.getByRole('button', { name: 'Nouvelle mission LAM / S9' }).first().click();
  const assistant = page.getByRole('dialog', { name: 'Nouvelle mission LAM / S9' });
  await expect(assistant.getByRole('radio', { name: /^AP LAM/ })).toHaveAttribute('aria-checked', 'true');
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await assistant.getByLabel('Point de mise en voie', { exact: true }).fill('PN 26');
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await assistant.getByRole('radiogroup', { name: 'Nombre de LAM' }).getByRole('radio', { name: '2 LAM' }).click();
  await assistant.getByText('Mise en voie ou traversée d’un PN').click();
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await assistant.getByRole('button', { name: 'Commencer la mission' }).click();

  const mission = page.getByRole('dialog', { name: 'Mission · AP LAM · PN 26' });
  await expect(mission.getByText('Vérifier l’agrément des LAM : numéro indiqué et date de validité')).toHaveCount(0);
  await expect(mission.getByRole('button', { name: 'Un SAM à franchir' })).toHaveCount(0);
  await mission.getByRole('button', { name: 'Début de mission', exact: true }).click();
  await expect(mission.getByText(/Mode chantier : 30 km\/h au plus/)).toBeVisible();
  await shot(page, '35-mission-lam-pendant');
  await mission.getByRole('button', { name: 'Un SAM à franchir' }).click();
  const feuille = page.getByRole('dialog', { name: 'Un SAM à franchir' });
  await expect(feuille).toContainText('Jamais de ta propre initiative');
  await feuille.getByRole('button', { name: /^Noter au journal à/ }).click();
  await expect(mission.locator('.ds-journal').getByText('SAM à franchir : LAM arrêté, CCh appelé')).toBeVisible();
  await mission.getByRole('button', { name: 'Fin de mission', exact: true }).click();
  await expect(mission.getByRole('heading', { name: 'Mission terminée' })).toBeVisible();
  await expect(mission.getByRole('button', { name: /^Fin de mission : notée à \d{2}:\d{2}/ })).toBeVisible();
});

test('activité LAM / S9 : onglets Urgences et Réviser (mémo, quiz, cas pratique dans l’ordre)', async ({ page }) => {
  await openApp(page, { home: true, storage: { 'asp-activite': 'lam' } });
  await nav(page).getByRole('button', { name: 'Urgences' }).click();
  const onglet = page.getByRole('main', { name: 'Urgences' });
  await onglet.getByRole('button', { name: /^Le LAM part en dérive/ }).click();
  // Lecture rapide : les mots-clés ; « Tout lire » montre la phrase du livret (choix gardé).
  await expect(onglet.locator('.ds-steps li').first()).toHaveText('Protéger : mesures S2B');
  await onglet.getByRole('button', { name: 'Tout lire : le détail de chaque étape' }).click();
  await expect(onglet.locator('.ds-steps li').first()).toContainText('Mesures S2B de protection des obstacles inopinés');
  await onglet.getByRole('button', { name: 'Lecture rapide : les mots-clés seulement' }).click();
  await expect(onglet.getByText('S2B : arrêter les trains')).toBeVisible();
  await expect(onglet.getByRole('button', { name: 'Noter au journal de la mission' })).toHaveCount(0);
  await shot(page, '36-urgences');

  await nav(page).getByRole('button', { name: 'Réviser' }).click();
  const reviser = page.getByRole('main', { name: 'Réviser' });
  await expect(reviser.getByRole('radio', { name: 'LAM / S9' })).toHaveAttribute('aria-checked', 'true');
  await reviser.getByRole('button', { name: /^Mémo :/ }).click();
  const memo = page.getByRole('dialog', { name: 'Mémo LAM / S9' });
  await expect(memo.getByText(/Dispositif de shuntage/).first()).toBeVisible();
  await memo.getByRole('button', { name: 'Retour' }).click();
  await reviser.getByRole('button', { name: /^Quiz :/ }).click();
  await expect(page.getByRole('dialog', { name: 'Quiz' })).toContainText('AP LAM et AP S9');
  await page.getByRole('dialog', { name: 'Quiz' }).getByRole('button', { name: 'Retour' }).click();

  await reviser.getByRole('button', { name: /^Cas pratiques :/ }).click();
  const ex = EXERCICES_LAM.find((e) => e.id === 'ttx')!;
  await page.getByRole('dialog', { name: 'Cas pratiques LAM / S9' }).getByRole('button', { name: new RegExp(`^${ex.titre}`) }).click();
  const ecran = page.getByRole('dialog', { name: ex.titre });
  for (const g of ex.etapes) await ecran.locator('.ds-pioche-item', { hasText: new RegExp(`^${g}$`) }).click();
  await ecran.getByRole('button', { name: 'Vérifier mon ordre' }).click();
  await expect(ecran.getByRole('region', { name: 'Résultat' })).toContainText('Tout est dans le bon ordre');
  await expect(ecran).toContainText('Cas pratique LAM / S9');
});

test('activité LAM / S9 sur petit écran (320 × 568) : rien ne déborde', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openApp(page, { home: true, gps: PRES_SEMAPHORE, storage: { 'asp-activite': 'lam' } });
  const deborde = () =>
    page.evaluate(() => {
      const scope = document.querySelectorAll<HTMLElement>('.ds-page *, .ds-screen:not([hidden]) *, .ds-nav *, .modal *');
      const bad = [...scope].filter((e) => {
        if (e.closest('.ds-chips.scroll, .asp-table-wrap, .rv-cartes')) return false;
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1);
      });
      return { sw: document.documentElement.scrollWidth, bad: bad.slice(0, 5).map((e) => `${e.tagName}.${e.className} « ${e.textContent?.slice(0, 40)} »`) };
    });
  await expect(page.getByRole('button', { name: /^Contrôle pose DSh : À vérifier/ })).toBeVisible({ timeout: 20_000 });
  expect(await deborde(), 'accueil').toEqual({ sw: 320, bad: [] });
  await page.getByRole('button', { name: 'Nouvelle mission LAM / S9' }).first().click();
  const assistant = page.getByRole('dialog', { name: 'Nouvelle mission LAM / S9' });
  await assistant.getByRole('radio', { name: /^AP S9/ }).click();
  for (let k = 0; k < 3; k++) {
    expect(await deborde(), `étape ${k + 1}`).toEqual({ sw: 320, bad: [] });
    await assistant.getByRole('button', { name: 'Continuer' }).click();
  }
  expect(await deborde(), 'étape 4').toEqual({ sw: 320, bad: [] });
  await assistant.getByRole('button', { name: 'Commencer la mission' }).click();
  const mission = page.getByRole('dialog', { name: /^Mission · AP S9/ });
  expect(await deborde(), 'mission').toEqual({ sw: 320, bad: [] });
  await mission.getByRole('button', { name: 'Début de mission', exact: true }).click();
  expect(await deborde(), 'mission en cours').toEqual({ sw: 320, bad: [] });
  await mission.getByRole('button', { name: 'Noter une dépêche' }).click();
  await expect(page.getByRole('dialog', { name: 'Dépêche' })).toBeVisible();
  expect(await deborde(), 'dépêche').toEqual({ sw: 320, bad: [] });
  await shot(page, '37-depeche-320');
  await noterDepeche(page, '93', 'Ordre de mise en place');
  expect(await deborde(), 'mission').toEqual({ sw: 320, bad: [] });
  await mission.getByRole('button', { name: 'Retour' }).click();
  for (const tab of ['Urgences', 'Réviser', 'Accueil']) {
    await nav(page).getByRole('button', { name: tab }).click();
    expect(await deborde(), tab).toEqual({ sw: 320, bad: [] });
  }
});
