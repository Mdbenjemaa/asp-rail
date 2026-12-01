import { expect, openApp, shot, test } from './helpers';

test('confidentialité : lisible avant d’entrer le code, et depuis le menu', async ({ page }) => {
  await openApp(page, { gate: true });
  await page.getByRole('button', { name: 'Confidentialité' }).click();
  const doc = page.getByRole('dialog', { name: 'Confidentialité et données' });
  await expect(doc).toContainText('presque tout reste sur ton téléphone');
  await expect(doc).toContainText('Union européenne, à Paris');
  await expect(doc.getByRole('link', { name: 'contact@pkrail.fr' }).first()).toHaveAttribute('href', 'mailto:contact@pkrail.fr');
  await shot(page, '64-confidentialite');
  await doc.getByRole('button', { name: /Fermer/ }).click();
  await expect(doc).toBeHidden();
});

test('confidentialité depuis le menu de l’appli', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: /^Menu/ }).first().click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Confidentialité et données' }).click();
  await expect(page.getByRole('dialog', { name: 'Confidentialité et données' })).toContainText('Tes droits');
});
