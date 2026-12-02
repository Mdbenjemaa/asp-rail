import { expect, openApp, shot, test } from './helpers';

test('code démo : données fictives, équipe et appel simulés sans rien envoyer, puis quitter la démo', async ({ page }) => {
  const appels: string[] = [];
  await page.route('**/rest/v1/rpc/**', async (route) => {
    const nom = route.request().url().split('/rpc/')[1];
    if (nom === 'asp_verifier_code') {
      return route.fulfill({ json: { ok: true, nom: 'Démo agence', hors_ligne_h: 720, expire_le: null, chef: false, demo: true, entreprise: { id: 'e1', nom: 'ETF', modules: {}, logo_v: 0 } } });
    }
    appels.push(nom);
    return route.fulfill({ json: { ok: false, raison: 'acces' } });
  });
  page.on('dialog', (d) => void d.accept());
  await openApp(page, { gate: true, path: './#code=DEMO-ABCD' });

  const accueil = page.getByRole('main', { name: 'Accueil', exact: true });
  await expect(accueil.getByRole('note')).toContainText('Mode démo');
  const cartes = accueil.locator('.ac-mission');
  await expect(cartes.nth(0)).toContainText('Remplacement de traverses (démo)');
  await expect(cartes.nth(1)).toContainText('PN 12');
  await expect(cartes.nth(2)).toContainText('LAM');
  await shot(page, '60-demo-accueil');

  // L'annonce : le chantier fictif, l'équipe fictive du chantier partagé de la démo.
  await accueil.getByRole('button', { name: /^Annonce :/ }).click();
  const equipe = page.getByRole('region', { name: 'Mon équipe', exact: true });
  await expect(equipe).toContainText('5 sur le chantier · 3 en poste');
  await expect(equipe.locator('.eq-membre').filter({ hasText: 'Inès Petit' })).toContainText('Pas de nouvelles depuis');
  await equipe.getByRole('button', { name: 'Faire l’appel' }).click();
  // Chacun répond en quelques secondes, sauf une personne.
  await expect(equipe).toContainText('4 présents sur 5', { timeout: 40_000 });
  await expect(equipe.getByRole('list', { name: 'Pas encore répondu' })).toContainText('Inès Petit n’a pas répondu');
  await shot(page, '61-demo-appel');
  // Rien n'est parti vers le serveur, à part la vérification du code.
  expect(appels).toEqual([]);

  // Quitter la démo : les données fictives partent, retour à l'écran du code.
  await page.getByRole('button', { name: 'Revenir à l’accueil (changer de mission)' }).click();
  await accueil.getByRole('note').getByRole('button', { name: 'Quitter' }).click();
  await expect(page.getByLabel('Code d’accès')).toBeVisible();
  const reste = await page.evaluate(() => [localStorage.getItem('asp-chantiers-v1'), localStorage.getItem('asp-missions-pn-v1'), localStorage.getItem('asp-acces')]);
  expect(reste[0] ?? '').not.toContain('demo-chantier');
  expect(reste[1] ?? '').not.toContain('demo-pn');
  expect(reste[2]).toBeNull();
});
