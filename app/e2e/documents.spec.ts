import { expect, openApp, shot, test } from './helpers';

const DEMO = { 'asp-acces': { code: 'DEMODOCS', nom: 'Agent démo', verifie: Date.now(), demo: true } };

test('documents (démo) : sac d’un chantier, lecture et « J’ai lu », sans réseau ensuite, dossier personnel avec ajout', async ({ page, context }) => {
  page.on('dialog', (d) => void d.accept());
  await openApp(page, { home: true, general: true, storage: DEMO });
  // Sur l'accueil, seulement ce qui demande l'attention ; un point sur l'onglet Documents.
  const accueil = page.getByRole('main', { name: 'Accueil', exact: true });
  const ligne = accueil.getByRole('button', { name: /^Documents/ });
  await expect(ligne).toContainText('1 document personnel périmé · 1 à renouveler bientôt');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(nav.getByRole('button', { name: 'Documents' }).locator('.ds-nav-dot')).toHaveAttribute('aria-label', /document personnel périmé/);
  await expect(accueil.getByRole('button', { name: /^Mes archives/ })).toHaveCount(0);
  await ligne.click();

  const docs = page.getByRole('main', { name: 'Documents' });
  await expect(docs).toContainText('Chantiers en cours (2)');
  await expect(docs).toContainText('1 document personnel périmé');
  // Ce que les missions ont produit : dossiers de fin de mission, fiches CADA, fiches de matériel.
  const produit = docs;
  await expect(produit.getByRole('button', { name: /^Dossiers de fin de mission/ })).toBeVisible();
  await expect(produit.getByRole('button', { name: /^Fiches CADA/ })).toBeVisible();
  await expect(produit.getByRole('button', { name: /^Fiches de matériel/ })).toBeVisible();
  await shot(page, '80-documents');
  await produit.getByRole('button', { name: /^Fiches de matériel/ }).scrollIntoViewIfNeeded();
  await shot(page, '80b-documents-missions');
  await docs.getByRole('heading', { name: /^Chantiers en cours/ }).scrollIntoViewIfNeeded();
  await docs.getByRole('button', { name: /^RVB Démo · Lieusaint – Melun/ }).click();

  const sac = page.getByRole('dialog', { name: 'Documents · RVB Démo · Lieusaint – Melun' });
  await expect(sac).toContainText('Ligne 830 000');
  // Ouvert une fois : suivi d'office, ses documents se gardent sur le téléphone.
  await expect(sac.getByRole('checkbox', { name: /Garder sur ce téléphone/ })).toBeChecked();
  await expect(sac).toContainText(/7 sur 7 lisibles sans réseau/, { timeout: 20_000 });
  for (const t of ['ISF', 'CSF', 'PPSPS', 'Plan de prévention', 'Livret des accès', 'Plans et situation']) await expect(sac.getByRole('heading', { name: t, exact: true })).toBeVisible();
  const isf = sac.getByRole('button', { name: /^ISF n° 2 · Activité voie : Indice 2 · Valable jusqu’au .* · Nouvelle version · Sur le téléphone · à lire/ });
  await expect(isf).toContainText('À lire');
  await shot(page, '81-sac-chantier');
  await isf.click();

  const lecteur = page.getByRole('dialog', { name: 'Document : ISF n° 2 · Activité voie' });
  await expect(lecteur.getByRole('img', { name: 'Page 1 sur 2' })).toBeVisible();
  await expect(lecteur.locator('.lect-page.dessinee').first()).toBeVisible({ timeout: 20_000 });
  await shot(page, '82-lecteur');
  await lecteur.getByRole('button', { name: 'J’ai lu ce document' }).click();
  await expect(page.locator('.ds-snack')).toContainText('Lecture notée');
  await expect(lecteur).toContainText(/Lu le \d\d\/\d\d\/\d{4} à \d\dh\d\d/);
  await lecteur.getByRole('button', { name: 'Fermer le document' }).click();
  await expect(sac.getByRole('button', { name: /^ISF n° 2 · Activité voie : .*Lu le/ })).toBeVisible();

  // Sans réseau : la photo de situation s'ouvre quand même (gardée sur le téléphone).
  await context.setOffline(true);
  await sac.getByRole('button', { name: /^Situation géographique/ }).click();
  const image = page.getByRole('dialog', { name: 'Document : Situation géographique' });
  await expect(image.getByRole('img', { name: 'Situation géographique' })).toBeVisible();
  await image.getByRole('button', { name: 'Fermer le document' }).click();
  await context.setOffline(false);

  // Mon dossier : un document ajouté par l'agent, avec sa fin de validité.
  await sac.getByRole('button', { name: 'Retour' }).click();
  await expect(sac).toHaveCount(0);
  await docs.getByRole('button', { name: /^Habilitations et accès aux emprises/ }).click();
  const dossier = page.getByRole('dialog', { name: 'Mon dossier' });
  await expect(dossier.getByRole('button', { name: /^Autorisation d’accès aux emprises : Groupement démo · Périmé depuis le/ })).toBeVisible();
  await expect(dossier.getByRole('button', { name: /^TES annonceur · carte : Fin de validité dans 20 jours/ })).toBeVisible();
  await shot(page, '83-mon-dossier');
  await dossier.getByRole('button', { name: 'Ajouter un document' }).click();
  const ajout = page.getByRole('dialog', { name: 'Ajouter à mon dossier' });
  await ajout.getByLabel('Nom du document').fill('Carte SECUFER');
  await ajout.getByLabel('Fin de validité (facultatif)').fill('2028-06-30');
  await ajout.getByLabel('Photo du document').setInputFiles('e2e/fixtures/photo-vegetation.jpg');
  await expect(ajout).toContainText('photo-vegetation.jpg');
  await shot(page, '84-ajout-dossier');
  await ajout.getByRole('button', { name: 'Ajouter à mon dossier' }).click();
  await expect(page.locator('.ds-snack')).toContainText('Document ajouté à ton dossier.');
  const ajoute = dossier.getByRole('button', { name: /^Carte SECUFER : Valable jusqu’au 30\/06\/2028/ });
  await expect(ajoute).toBeVisible();
  // Ce qu'il a ajouté, il peut le retirer.
  await ajoute.click();
  await page.getByRole('dialog', { name: 'Document : Carte SECUFER' }).getByRole('button', { name: 'Retirer de mon dossier' }).click();
  await expect(page.locator('.ds-snack')).toContainText('Document retiré de ton dossier.');
  await expect(ajoute).toHaveCount(0);
});
