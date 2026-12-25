import { choisirMission, expect, openApp, test } from './helpers';

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
  test(`guide facultatif : progression, retour et mémorisation (${viewport.width}px)`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openApp(page, { firstRun: true });
    const avertissement = page.getByText('Aide à la préparation, jamais une référence de sécurité.', { exact: true });
    await expect(avertissement).toBeVisible();
    await page.getByRole('button', { name: /J.ai compris/ }).click();
    const home = page.getByRole('main', { name: 'Accueil', exact: true });
    const guide = home.getByRole('region', { name: 'Guide de prise en main' });
    const ouvrir = guide.getByRole('button', { name: /Découvrir ASP Rail/ });
    await expect(ouvrir).toBeVisible();
    await expect(ouvrir).toHaveAttribute('aria-expanded', 'false');
    await ouvrir.click();
    const progression = guide.getByRole('progressbar', { name: 'Progression du guide' });
    await expect(progression).toHaveAttribute('value', '1');
    await expect(guide.getByRole('heading', { name: 'Ton espace de travail' })).toBeFocused();
    const suivant = guide.getByRole('button', { name: 'Suivant' });
    await suivant.click();
    await expect(progression).toHaveAttribute('value', '2');
    await guide.getByRole('button', { name: 'Précédent' }).click();
    await expect(progression).toHaveAttribute('value', '1');
    await guide.getByRole('button', { name: 'Fermer le guide' }).click();
    await expect(ouvrir).toBeFocused();
    await expect(ouvrir).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(() => localStorage.getItem('asp-guide-accueil-v1'))).toBeNull();
    await ouvrir.click();
    await suivant.click();
    await suivant.click();
    await expect(progression).toHaveAttribute('value', '3');
    const fin = guide.getByRole('button', { name: 'Terminer le guide' });
    const rect = await fin.boundingBox();
    expect(rect?.height).toBeGreaterThanOrEqual(44);
    expect(await guide.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await fin.click();
    await expect(guide.getByRole('status')).toContainText('Guide terminé');
    await page.reload();
    await expect(guide.getByRole('button', { name: /Revoir le guide rapide/ })).toBeVisible();
    await choisirMission(page, 'asp');
    await expect(page.getByRole('heading', { name: 'Prépare ton chantier' })).toBeVisible();
  });
}

test('accès : aide de saisie, erreur corrigible et retour d’attente', async ({ page }) => {
  let resoudre: (() => void) | undefined, appels = 0;
  await page.route('**/rest/v1/rpc/asp_verifier_code', async (route) => {
    appels++;
    await new Promise<void>(resolve => { resoudre = resolve; });
    await route.fulfill({ json: { ok: false, raison: 'inconnu' } });
  });
  await openApp(page, { gate: true });
  const code = page.getByLabel('Code d’accès');
  const entrer = page.getByRole('button', { name: 'Entrer' });
  await code.fill('AB');
  await expect(page.locator('#gate-indice')).toContainText('2/8');
  await entrer.click();
  await expect(page.getByRole('alert')).toContainText('8 signes');
  expect(appels).toBe(0);
  await code.fill('ABCDEFGH');
  await expect(page.locator('#gate-indice')).toContainText('8/8');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await entrer.click();
  await expect(page.getByRole('status')).toContainText('Vérification du code en cours');
  await expect(code).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Vérification…' })).toBeDisabled();
  await expect.poll(() => appels).toBe(1);
  resoudre?.();
  await expect(page.getByRole('alert')).toContainText('Code inconnu');
  await expect(code).toBeEnabled();
});
