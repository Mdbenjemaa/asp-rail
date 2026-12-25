import { expect, ongletDocuments, openApp, shot, test } from './helpers';

const DEMO = { 'asp-acces': { code: 'DEMODOCS', nom: 'Agent démo', verifie: Date.now(), demo: true } };

test('documents (démo) : sac d’un chantier, lecture et « J’ai lu », sans réseau ensuite, dossier personnel avec ajout', async ({ page, context }) => {
  page.on('dialog', (d) => void d.accept());
  await openApp(page, { home: true, general: true, storage: DEMO });
  // Sur l'accueil, seulement ce qui demande l'attention ; un point sur l'onglet Documents.
  const accueil = page.getByRole('main', { name: 'Accueil', exact: true });
  const ligne = accueil.getByRole('button', { name: /^Documents/ });
  await expect(ligne).toContainText('2 documents à signer · 1 document personnel périmé · 1 à renouveler bientôt');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(nav.getByRole('button', { name: 'Documents' }).locator('.ds-nav-dot')).toHaveAttribute('aria-label', /documents à signer/);
  await expect(accueil.getByRole('button', { name: /^Mes archives/ })).toHaveCount(0);
  await ligne.click();

  const docs = page.getByRole('main', { name: 'Documents' });
  await expect(docs).toContainText('Mes chantiers en cours (2)');
  await expect(docs).toContainText('1 document personnel périmé');
  // Ce que les missions ont produit : dossiers de fin de mission, fiches CADA, fiches de matériel.
  const produit = docs;
  await expect(produit.getByRole('button', { name: /^Dossiers de fin de mission/ })).toBeVisible();
  await expect(produit.getByRole('button', { name: /^Fiches CADA/ })).toBeVisible();
  await expect(produit.getByRole('button', { name: /^Fiches de matériel/ })).toBeVisible();
  await shot(page, '80-documents');
  await produit.getByRole('button', { name: /^Fiches de matériel/ }).scrollIntoViewIfNeeded();
  await shot(page, '80b-documents-missions');
  await docs.getByRole('heading', { name: /^Mes chantiers en cours/ }).scrollIntoViewIfNeeded();
  await docs.getByRole('button', { name: /^RVB Démo · Lieusaint – Melun/ }).click();

  const sac = page.getByRole('dialog', { name: 'Documents · RVB Démo · Lieusaint – Melun' });
  await expect(sac).toContainText('Ligne 830 000');
  // Ouvert une fois : suivi d'office, ses documents se gardent sur le téléphone.
  await expect(sac.getByRole('checkbox', { name: /Garder sur ce téléphone/ })).toBeChecked();
  await expect(sac).toContainText(/8 sur 8 lisibles sans réseau/, { timeout: 20_000 });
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

test('fiche chantier (démo) : formations tenues par le responsable, fiche d’un autre chantier en consultation', async ({ page }) => {
  page.on('dialog', (d) => void d.accept());
  await openApp(page, { home: true, general: true, storage: DEMO });
  const docs = await ongletDocuments(page);
  await docs.getByRole('button', { name: /^RVB Démo · Lieusaint – Melun/ }).click();
  const fiche = page.getByRole('dialog', { name: 'Documents · RVB Démo · Lieusaint – Melun' });
  // En haut : photos, infos, où en est le chantier.
  await expect(fiche.getByRole('heading', { name: 'RVB Démo · Lieusaint – Melun' })).toBeVisible();
  await expect(fiche.getByRole('img', { name: 'Voie 1, côté Melun' })).toBeVisible();
  await expect(fiche.getByLabel('Photo 1 sur 2')).toBeVisible();
  const etat = fiche.getByRole('region', { name: 'État du chantier' });
  await expect(etat).toContainText('Se termine dans90 jours');
  await expect(etat).toContainText('En cours');
  await shot(page, '92a-fiche-haut');
  await fiche.getByLabel('Photo du chantier', { exact: true }).setInputFiles('e2e/fixtures/photo-vegetation.jpg');
  await expect(page.locator('.ds-snack')).toContainText('Photo ajoutée à la fiche.');
  await expect(fiche.getByLabel('Photo 1 sur 3')).toBeVisible();
  await fiche.getByRole('button', { name: 'Agrandir' }).click();
  const photo = page.getByRole('dialog', { name: 'Document : Photo du chantier' });
  await expect(photo.getByRole('button', { name: 'J’ai lu ce document' })).toHaveCount(0);
  await photo.getByRole('button', { name: 'Retirer du chantier' }).click();
  await expect(fiche.getByLabel('Photo 1 sur 2')).toBeVisible();
  await expect(fiche).toContainText('Tu es responsable : tu mets cette fiche à jour.');
  await expect(fiche.getByRole('heading', { name: 'Formations nécessaires (3)' })).toBeVisible();

  // Ajouter, corriger, retirer une formation.
  await fiche.getByRole('button', { name: 'Ajouter une formation' }).click();
  const ajout = page.getByRole('dialog', { name: 'Ajouter une formation' });
  await expect(ajout.getByRole('button', { name: 'Ajouter à la fiche' })).toBeDisabled();
  await ajout.getByLabel('Formation', { exact: true }).fill('CACES');
  await ajout.getByLabel('Précision (facultatif)').fill('Conducteurs d’engins');
  await ajout.getByRole('button', { name: 'Ajouter à la fiche' }).click();
  await expect(page.locator('.ds-snack')).toContainText('« CACES » ajoutée à la fiche.');
  await expect(fiche.getByRole('heading', { name: 'Formations nécessaires (4)' })).toBeVisible();
  await shot(page, '92-fiche-responsable');
  await fiche.getByRole('button', { name: /^CACES/ }).click();
  const modif = page.getByRole('dialog', { name: 'Modifier la formation' });
  await modif.getByLabel('Formation', { exact: true }).fill('CACES R490');
  await modif.getByRole('button', { name: 'Enregistrer' }).click();
  await fiche.getByRole('button', { name: /^CACES R490/ }).click();
  await modif.getByRole('button', { name: 'Retirer de la fiche' }).click();
  await expect(fiche.getByRole('heading', { name: 'Formations nécessaires (3)' })).toBeVisible();
  // Fiche suivante, puis précédente.
  await fiche.getByRole('button', { name: 'Suivant' }).click();
  const nuit = page.getByRole('dialog', { name: 'Documents · Suite rapide Démo · nuit' });
  await expect(nuit.getByRole('button', { name: 'Lire les documents (2)' })).toBeVisible();
  await nuit.getByRole('button', { name: 'Précédent' }).click();
  await fiche.getByRole('button', { name: 'Retour' }).click();

  // Un chantier où je ne suis pas inscrit : je lis tout, je ne change rien, je n'ai rien à signer.
  await expect(docs).toContainText('Autres chantiers de l’entreprise (1)');
  await docs.getByRole('button', { name: /^Quais Démo · gare de Melun/ }).click();
  const autre = page.getByRole('dialog', { name: 'Documents · Quais Démo · gare de Melun' });
  await expect(autre).toContainText('Tu consultes cette fiche sans être inscrit au chantier. Mise à jour par Sacha Exemple.');
  await expect(autre).toContainText('SECUFER');
  await expect(autre.getByRole('button', { name: 'Ajouter une formation' })).toHaveCount(0);
  await expect(autre.getByRole('button', { name: 'Partager un document' })).toHaveCount(0);
  await expect(autre.getByRole('checkbox', { name: /Garder sur ce téléphone/ })).not.toBeChecked();
  await shot(page, '93-fiche-consultation');
  await autre.getByRole('button', { name: /^PPSPS · Quais/ }).click();
  const lecteur = page.getByRole('dialog', { name: 'Document : PPSPS · Quais' });
  await expect(lecteur.locator('.lect-page.dessinee').first()).toBeVisible({ timeout: 20_000 });
  await expect(lecteur.getByRole('button', { name: 'J’ai lu ce document' })).toHaveCount(0);
});

test('documents (démo) : signer l’accueil sécurité, partager comme responsable, envoyer une habilitation à un agent, la signer', async ({ page }) => {
  page.on('dialog', (d) => void d.accept());
  await openApp(page, { home: true, general: true, storage: DEMO });
  await page.getByRole('main', { name: 'Accueil', exact: true }).getByRole('button', { name: /^Documents/ }).click();
  const docs = page.getByRole('main', { name: 'Documents' });
  const rvb = docs.getByRole('button', { name: /^RVB Démo · Lieusaint – Melun/ });
  await expect(rvb).toContainText('Tu es responsable');
  await expect(rvb).toContainText('1 à signer');
  await rvb.click();

  const sac = page.getByRole('dialog', { name: 'Documents · RVB Démo · Lieusaint – Melun' });
  await expect(sac).toContainText('1 document à signer');
  const accueil = sac.getByRole('button', { name: /^Accueil sécurité du chantier/ });
  await expect(accueil).toContainText('À signer');
  // Responsable : combien l'ont signé.
  await expect(accueil).toContainText('Signé par 1 sur 3');
  await accueil.click();

  // Lire puis signer au doigt.
  const lecteur = page.getByRole('dialog', { name: 'Document : Accueil sécurité du chantier' });
  await expect(lecteur.locator('.lect-page.dessinee').first()).toBeVisible({ timeout: 20_000 });
  await expect(lecteur.getByRole('button', { name: 'J’ai lu ce document' })).toHaveCount(0);
  await expect(lecteur).toContainText('Pas encore signé : Agent démo, Sacha Exemple');
  await lecteur.getByRole('button', { name: 'Signer ce document' }).click();
  const signer = lecteur.getByRole('button', { name: 'Je signe' });
  await expect(signer).toBeDisabled();
  await lecteur.getByLabel('J’ai lu et compris ce document').check();
  const pad = lecteur.getByLabel('Ta signature');
  const b = (await pad.boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 10, { steps: 8 });
  await page.mouse.move(b.x + b.width - 20, b.y + b.height - 10, { steps: 8 });
  await page.mouse.up();
  await shot(page, '89-signer-document');
  await signer.click();
  await expect(page.locator('.ds-snack')).toContainText('Signature enregistrée');
  await expect(lecteur).toContainText(/Signé le \d\d\/\d\d\/\d{4} à \d\dh\d\d/);
  await lecteur.getByRole('button', { name: 'Fermer le document' }).click();
  await expect(sac.getByRole('button', { name: /^Accueil sécurité du chantier : .*Signé par 2 sur 3/ })).toBeVisible();

  // Partager un document à signer avec les agents du chantier.
  await sac.getByRole('button', { name: 'Partager un document' }).click();
  const part = page.getByRole('dialog', { name: 'Partager un document' });
  await part.getByLabel('Sorte de document').selectOption('isf');
  await part.getByLabel('Nom du document').fill('ISF n° 4 · Nuit');
  await expect(part.getByRole('checkbox', { name: /À faire signer/ })).toBeChecked();
  await part.getByLabel('Fichier du document').setInputFiles('e2e/fixtures/document-test.pdf');
  await shot(page, '90-partager-document');
  await part.getByRole('button', { name: 'Partager avec le chantier' }).click();
  await expect(page.locator('.ds-snack')).toContainText('Document partagé avec les agents du chantier.');
  await expect(sac.getByRole('button', { name: /^ISF n° 4 · Nuit/ })).toContainText('À signer');

  // Les agents du chantier : envoyer à Camille son accès aux emprises, à signer.
  await sac.getByRole('button', { name: /^Camille Démo/ }).click();
  const camille = page.getByRole('dialog', { name: 'Camille Démo' });
  await expect(camille).toContainText('Tout est lu et signé.');
  await camille.getByRole('button', { name: 'Envoyer une habilitation ou un accès' }).click();
  const envoi = page.getByRole('dialog', { name: 'Envoyer à Camille Démo' });
  await envoi.getByLabel('Sorte de document').selectOption('emprise');
  await envoi.getByLabel('Nom du document').fill('Autorisation d’accès 2027');
  await envoi.getByLabel('Fichier du document').setInputFiles('e2e/fixtures/document-test.pdf');
  await envoi.getByRole('button', { name: 'Envoyer à Camille Démo' }).click();
  await expect(page.locator('.ds-snack')).toContainText('Document envoyé à Camille Démo.');
  await expect(camille.getByRole('button', { name: /^Autorisation d’accès 2027 : Pas encore signé par Camille Démo/ })).toBeVisible();
  await shot(page, '91-agent-du-chantier');
  await camille.getByRole('button', { name: 'Fermer' }).first().click();

  // Mon dossier : l'autorisation envoyée par le responsable, à signer.
  await sac.getByRole('button', { name: 'Retour' }).click();
  await docs.getByRole('button', { name: /^Habilitations et accès aux emprises/ }).click();
  const dossier = page.getByRole('dialog', { name: 'Mon dossier' });
  const emprise = dossier.getByRole('button', { name: /^Autorisation d’accès 2027 : Envoyée par le responsable/ });
  await expect(emprise).toContainText('À signer');
  await emprise.click();
  const lect2 = page.getByRole('dialog', { name: 'Document : Autorisation d’accès 2027' });
  await expect(lect2.getByRole('button', { name: 'Retirer de mon dossier' })).toHaveCount(0);
  await lect2.getByRole('button', { name: 'Signer ce document' }).click();
  await lect2.getByLabel('J’ai lu et compris ce document').check();
  const pad2 = (await lect2.getByLabel('Ta signature').boundingBox())!;
  await page.mouse.move(pad2.x + 30, pad2.y + 30);
  await page.mouse.down();
  await page.mouse.move(pad2.x + 150, pad2.y + 60, { steps: 6 });
  await page.mouse.up();
  await lect2.getByRole('button', { name: 'Je signe' }).click();
  await expect(lect2).toContainText(/Signé le/);
  await lect2.getByRole('button', { name: 'Fermer le document' }).click();
  await expect(dossier.getByRole('button', { name: /^Autorisation d’accès 2027 : .*Signé le/ })).toBeVisible();
});
