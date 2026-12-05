import type { Locator, Page } from '@playwright/test';
import { choisirMission, expect, fakeShare, openApp, shot, test, validerApercu } from './helpers';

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
const partages = (page: Page) =>
  page.evaluate(() => (window as unknown as { __partages: ShareData[] }).__partages.map((d) => (d.files ?? []).map((f) => f.name)).flat());

test('fiche CADA (démo) : l’agent signe la fiche reçue ; l’ASP envoie une fiche à chaque annonceur, ils la signent, PDF', async ({ page }) => {
  test.slow();
  await fakeShare(page);
  await page.route('**/rest/v1/rpc/asp_verifier_code', (r) =>
    r.fulfill({ json: { ok: true, nom: 'Démo agence', hors_ligne_h: 720, expire_le: null, chef: false, demo: true, entreprise: { id: 'e1', nom: 'ETF', modules: {}, logo_v: 0 } } }),
  );
  await openApp(page, { gate: true, path: './#code=DEMO-ABCD' });
  await choisirMission(page, 'asp');

  // Annonceur : une fiche reçue attend sa signature, sur l'accueil.
  const rappel = page.getByRole('button', { name: /Fiche CADA à signer/ });
  await expect(rappel).toContainText('n° 41190 de Hugo Petit · RGI Démo');
  await rappel.click();
  const recue = page.getByRole('dialog', { name: 'Fiche CADA n° 41190' });
  const table = recue.getByRole('table', { name: 'Calcul de distance d’annonce' });
  await expect(table).toContainText('15 s');
  await expect(table).toContainText('890 m');
  await expect(recue.getByRole('button', { name: 'Je signe la fiche CADA' })).toBeDisabled();
  await recue.getByLabel('J’ai lu la fiche').check();
  await signer(page, recue.getByLabel('Cadre de signature'));
  await shot(page, '95-cada-signer');
  await recue.getByRole('button', { name: 'Je signe la fiche CADA' }).click();
  await expect(recue).toBeHidden();
  await expect(page.locator('.ds-snack')).toContainText('Fiche CADA n° 41190 signée : ton ASP le voit.');
  await expect(rappel).toBeHidden();

  // ASP : la fiche d'après le calcul du chantier, une par annonceur de l'équipe.
  const section = page.getByRole('region', { name: 'Mon équipe d’annonce' });
  await section.getByRole('button', { name: 'Fiche CADA à faire signer' }).click();
  const envoi = page.getByRole('dialog', { name: 'Fiche CADA à faire signer' });
  await expect(envoi.getByLabel('Ligne, de')).toHaveValue('Paris-Lyon');
  await expect(envoi.getByLabel('Côté-sens, colonne 1')).not.toHaveValue('');
  await expect(envoi.locator('.cada-calcul').first()).toContainText(' s = ');
  const pour = envoi.getByRole('group', { name: 'Annonceurs qui reçoivent la fiche' });
  await expect(pour.getByLabel('Sam Diallo · Annonceur')).toBeChecked();
  await expect(pour.getByLabel('Nora Haddad · Doublon')).toBeChecked();
  // Sans code d'accès : pas dans la liste, mais elle peut signer sur le téléphone de l'ASP.
  await expect(pour).not.toContainText('Inès Morel');
  await expect(envoi.getByRole('button', { name: 'Inès Morel : pas de code, signe sur ton téléphone' })).toBeVisible();
  // Avec une équipe, pas de seconde carte « Fiche CADA » sur l'accueil.
  await expect(page.getByRole('region', { name: 'Fiche CADA', exact: true })).toHaveCount(0);
  await expect(envoi.getByRole('button', { name: /^Envoyer à 3 annonceurs/ })).toBeDisabled();
  await signer(page, envoi.getByLabel('Cadre de signature'));
  await shot(page, '96-cada-envoyer');
  await envoi.getByRole('button', { name: /^Envoyer à 3 annonceurs/ }).click();
  await expect(envoi).toBeHidden();
  await expect(page.locator('.ds-snack')).toContainText('Fiches CADA n° 41228 à 41230 envoyées : chaque annonceur la signe sur son téléphone.');

  // Suivi : en attente, puis signées (les annonceurs fictifs signent tout seuls).
  const suivi = section.getByRole('list', { name: 'Fiches CADA envoyées' });
  await expect(suivi.getByRole('listitem')).toHaveCount(3);
  await expect(section.locator('.cada-suivi h3')).toContainText('Fiches CADA · 3 signées sur 3', { timeout: 45_000 });
  await expect(suivi.getByRole('listitem', { name: 'Fiche 41228 Sam Diallo : signée' })).toBeVisible();
  await section.locator('.cada-suivi').scrollIntoViewIfNeeded();
  await shot(page, '97-cada-suivi');
  await suivi.getByRole('button', { name: 'PDF de la fiche 41228' }).click();
  // Aperçu du PDF d'abord, puis « Partager ou enregistrer ».
  await expect(page.getByRole('dialog', { name: 'Aperçu du PDF Fiche-CADA-41228-Sam-Diallo.pdf' }).getByRole('img', { name: 'Page 1 sur 1' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(300);
  await shot(page, '99-apercu-pdf');
  await validerApercu(page);
  await expect.poll(() => partages(page)).toContain('Fiche-CADA-41228-Sam-Diallo.pdf');

  // Menu : toutes mes fiches, reçues et envoyées.
  await page.getByRole('button', { name: /^Réglages : affichage/ }).click();
  await page.getByRole('button', { name: 'Fiches CADA' }).click();
  const mes = page.getByRole('dialog', { name: 'Fiches CADA' });
  await expect(mes.getByRole('list', { name: 'Fiches CADA reçues' })).toContainText('n° 41190 · de Hugo Petit');
  await expect(mes.getByRole('list', { name: 'Fiches CADA envoyées par moi' })).toContainText('n° 41230 · Nora Haddad');
});
