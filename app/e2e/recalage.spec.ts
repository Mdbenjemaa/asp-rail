import { choisirMission, expect, fmtPkTest, locate, openApp, pkValue, shot, test } from './helpers';

test('recalage sur un panneau PK : le PK affiché devient celui du panneau, reste après redémarrage, et se supprime', async ({ page }) => {
  await openApp(page);
  await locate(page);
  const digits = page.locator('.banner .pk-digits');
  const avant = pkValue(await digits.innerText());
  const reperesCarte = () =>
    page.evaluate(() => {
      const m = (window as unknown as { __aspMap: { queryRenderedFeatures: (o: { layers: string[] }) => { properties: Record<string, unknown> }[] } }).__aspMap;
      return m.queryRenderedFeatures({ layers: ['r-pk-hm'] }).filter((f) => f.properties.c === '830000').map((f) => f.properties.p);
    });
  // Avant : le repère de l'appli le plus proche est sur la carte.
  const proche = fmtPkTest(Math.round(avant * 10) / 10);
  await expect.poll(reperesCarte).toContain(proche);

  // Toucher le PK → « La ligne » → « Le PK ne correspond pas au panneau ? »
  await page.locator('.banner-main').click();
  const ecran = page.getByRole('dialog', { name: 'Autour de toi' });
  await ecran.getByRole('button', { name: /Le PK ne correspond pas au panneau/ }).click();
  const feuille = page.getByRole('dialog', { name: 'Recaler sur un panneau PK' });
  await expect(feuille).toContainText(`PK ${fmtPkTest(avant)}`);

  // L'appli est en avance : le panneau porte un PK plus petit.
  const panneau = Math.round(avant * 10) / 10 - 0.2;
  await feuille.getByRole('button', { name: fmtPkTest(panneau), exact: true }).click();
  await expect(feuille.getByRole('status')).toContainText(`L’appli est en avance de ${Math.round((avant - panneau) * 1000)} m sur ce panneau.`);
  await shot(page, '80-recalage');
  await feuille.getByRole('button', { name: 'Recaler ici' }).click();
  await expect(feuille).toBeHidden();
  await expect(page.locator('.toast')).toContainText(`PK recalé sur le panneau ${fmtPkTest(panneau)}`);
  await expect(digits).toHaveText(fmtPkTest(panneau));
  await expect(page.locator('.banner-chips')).toContainText('PK recalé sur panneau');
  await shot(page, '81-recalage-banniere');

  // Carte : le repère PK de l'appli le plus proche (à quelques mètres) est caché, remplacé par le repère recalé ;
  // le repère du panneau est dessiné là où se trouve l'agent.
  await expect
    .poll(() =>
      page.evaluate(() => {
        type F = { properties: Record<string, unknown> };
        const m = (window as unknown as { __aspMap: { querySourceFeatures: (s: string) => F[] } }).__aspMap;
        return {
          recal: m.querySourceFeatures('recal').map((f) => f.properties.p),
        };
      }),
    )
    .toMatchObject({ recal: expect.arrayContaining([fmtPkTest(panneau), proche]) });
  await expect.poll(reperesCarte).not.toContain(proche);

  // Un PK faux tapé à la main (plus de 1 km d'écart) est refusé.
  await page.locator('.banner-main').click();
  await expect(ecran.getByRole('button', { name: /PK recalé sur un panneau/ })).toBeVisible();
  await ecran.getByRole('button', { name: /PK recalé sur un panneau/ }).click();
  await feuille.getByLabel('Kilomètres du panneau').fill(String(Math.floor(avant) + 3));
  await expect(feuille.getByRole('status')).toContainText('Plus de 1 km d’écart');
  await expect(feuille.getByRole('button', { name: 'Recaler ici' })).toBeDisabled();
  await expect(feuille.getByRole('list', { name: 'Recalages sur cette ligne' })).toContainText(`Panneau PK ${fmtPkTest(panneau)}`);
  await feuille.getByRole('button', { name: 'Fermer' }).click();
  await ecran.getByRole('button', { name: 'Retour à la carte' }).click();

  // Gardé sur le téléphone : après redémarrage, le PK est toujours recalé, et l'accueil le dit.
  await page.reload();
  await choisirMission(page, 'asp');
  const ou = page.getByRole('button', { name: /^Où suis-je : ligne 830 000, PK / });
  await expect(ou).toContainText(fmtPkTest(panneau));
  await expect(ou).toContainText('Recalé · GPS ± 4 m');
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Carte' }).click();
  await locate(page);
  await expect(digits).toHaveText(fmtPkTest(panneau));

  // Supprimé : retour au PK estimé par l'appli.
  await page.locator('.banner-main').click();
  await ecran.getByRole('button', { name: /PK recalé sur un panneau/ }).click();
  await feuille.getByRole('button', { name: `Supprimer le recalage du panneau PK ${fmtPkTest(panneau)}` }).click();
  await expect(feuille.getByRole('list', { name: 'Recalages sur cette ligne' })).toBeHidden();
  await feuille.getByRole('button', { name: 'Fermer' }).click();
  await ecran.getByRole('button', { name: 'Retour à la carte' }).click();
  await expect(digits).toHaveText(fmtPkTest(avant));
});
