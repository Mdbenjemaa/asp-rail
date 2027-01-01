import { changerMission, choisirMission, expect, locate, openApp, test } from './helpers';

const DEMO = { 'asp-acces': { code: 'DEMODOCS', nom: 'Agent démo', verifie: Date.now(), demo: true } };
for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
  test(`UX des onglets : navigation, actions lisibles et états (${viewport.width}px)`, async ({ page }) => {
    test.slow();
    const capture = async (nom: string) => { if (viewport.width === 390 && process.env.SHOTS) await page.screenshot({path:`e2e-shots/ux-tab-${nom}.png`,animations:'disabled'}); };
    await page.setViewportSize(viewport);
    await openApp(page, { home: true, general: true, storage: DEMO });
    await choisirMission(page, 'asp');
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    const controlerNav = async () => {
      for (const b of await nav.getByRole('button').all()) {
        const box = (await b.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
      }
      expect(await nav.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    };
    await nav.getByRole('button', { name: 'Carte', exact: true }).click();
    await controlerNav();
    await locate(page);
    for (const nom of ['Rechercher', 'Suivre le PK', 'Me repérer']) {
      const b = page.getByRole('button', { name: nom, exact: true });
      await expect(b).toBeVisible();
      expect(await b.locator('span').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(10);
      const box = (await b.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    }
    await capture('01-carte');

    await nav.getByRole('button', { name: 'Calcul', exact: true }).click();
    const calcul = page.getByRole('region', { name: 'Calcul rapide', exact: true });
    await expect(calcul.getByRole('region', { name: 'Paramètres du calcul' })).toBeVisible();
    await calcul.getByRole('textbox', { name: 'Autre vitesse' }).fill('170');
    await expect(calcul.locator('.ds-calc-num b')).toHaveText('480');
    await expect(calcul.getByRole('region', { name: /Tableau des distances/ })).toHaveAttribute('tabindex','0');
    await capture('02-calcul');

    await nav.getByRole('button', { name: 'Documents' }).click();
    const docs = page.getByRole('main', { name: 'Documents', exact: true });
    await expect(docs.getByRole('region', { name: 'Documents à traiter' })).toContainText('2 documents à signer');
    const sommaire = docs.getByRole('navigation', { name: 'Accès rapide aux documents' });
    await expect(sommaire.getByRole('button')).toHaveCount(3);
    await capture('03-documents');
    await sommaire.getByRole('button', { name: 'Dossier perso' }).click();
    await expect(page.locator('#doc-perso')).toBeFocused();
    await expect(docs.getByRole('button', { name: /^Habilitations et accès aux emprises/ })).toBeVisible();

    await nav.getByRole('button', { name: 'Réviser' }).click();
    const rev = page.getByRole('main', { name: 'Réviser', exact: true });
    await expect(rev.getByRole('region', { name: 'Ma séance' }).getByRole('button', { name: 'Réviser 5 min' })).toBeVisible();
    await capture('04-reviser');
    const cartes = rev.getByRole('region', { name: 'À savoir par cœur' });
    for (const b of await cartes.getByRole('button').all()) await b.click();
    await expect(cartes.getByRole('status')).toContainText('Toutes les réponses sont affichées');

    await nav.getByRole('button', { name: 'Accueil' }).click();
    await changerMission(page, 'pn');
    await nav.getByRole('button', { name: 'Dérangement' }).click();
    await controlerNav();
    const textePn = nav.getByRole('button', { name: 'Dérangement' }).locator('.ds-nav-txt');
    expect(await textePn.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const pn = page.getByRole('main', { name: 'Dérangement', exact: true });
    await expect(pn.getByRole('status')).toContainText('Question 1 sur 2');
    await capture('05-pn');
    await pn.getByRole('radio', { name: /^Aucun train n’arrive/ }).click();
    await expect(pn.getByRole('status')).toContainText('Question 2 sur 2');
    await pn.getByRole('button', { name: /Changer la réponse précédente/ }).click();
    await expect(pn.getByRole('status')).toContainText('Question 1 sur 2');

    await nav.getByRole('button', { name: 'Accueil' }).click();
    await changerMission(page, 'lam');
    await nav.getByRole('button', { name: 'Urgences' }).click();
    await controlerNav();
    const lam = page.getByRole('main', { name: 'Urgences', exact: true });
    await expect(lam.locator('.ds-alert.stop')).toBeVisible();
    await capture('06-lam');
    await lam.locator('button.ds-row').first().click();
    await expect(lam.getByRole('region', { name: 'Fiche réflexe' })).toBeVisible();
    await lam.getByRole('button', { name: /Toutes les fiches/ }).click();
    await expect(lam.locator('.ds-alert.stop')).toBeVisible();

    await nav.getByRole('button', { name: 'Accueil' }).click();
    await changerMission(page, 'rso');
    await nav.getByRole('button', { name: 'Aléas' }).click();
    await controlerNav();
    const rso = page.getByRole('main', { name: 'Aléas', exact: true });
    await expect(rso.locator('.ds-alert.stop')).toBeVisible();
    await capture('07-rso');
    await rso.locator('button.ds-row').first().click();
    await expect(rso.getByRole('region', { name: 'Fiche réflexe' })).toBeVisible();
    await rso.getByRole('button', { name: /Toutes les fiches/ }).click();
    await expect(rso.locator('.ds-alert.stop')).toBeVisible();
  });
}
