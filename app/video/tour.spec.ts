import { test, type Locator, type Page } from '@playwright/test';
import { QUESTIONS } from '../src/asp/quiz';
import { carte, carteDessinee, chapitre, etape, expect, NOM, ouvrir, partageSimule, pointAtPk, signer } from './tournage';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' });
const ENTREPRISE = { id: 'e1', nom: 'ETF', modules: { planning: true, memo: true, quiz: true }, logo_v: 0 };
const ACCES = { code: 'ASPR2026', nom: NOM, verifie: Date.now(), entreprise: ENTREPRISE };

test('1. Accès', async ({ page }) => {
  chapitre(1, 'Accès');
  carte({ type: 'titre', titre: 'ASP Rail', texte: 'L’appli des agents de sécurité ferroviaire : annonce, passage à niveau, LAM / S9, chef d’équipe et administrateur.', duree: 6 });
  await page.route('**/rest/v1/rpc/asp_verifier_code', (r) =>
    r.fulfill({ json: { ok: true, nom: NOM, hors_ligne_h: 720, expire_le: null, chef: false, entreprise: ENTREPRISE } }),
  );
  await ouvrir(page, { gate: true, premier: true });
  const champ = page.getByLabel('Code d’accès');
  await expect(champ).toBeVisible();
  await etape(page, { titre: 'Un code par agent', texte: 'L’administrateur crée un code pour chaque agent et le lui envoie par message. Le lien reçu remplit le code tout seul.', tap: champ });
  await champ.fill('ASPR2026');
  await etape(page, { titre: 'L’agent entre son code', texte: 'Vérifié une fois en ligne, puis l’appli marche même sans réseau. Le code peut être coupé à tout moment.', tap: page.getByRole('button', { name: 'Entrer' }) });
  const ok = page.getByRole('button', { name: 'J’ai compris' });
  await expect(ok).toBeVisible();
  await etape(page, { titre: 'Une aide, jamais une référence', texte: 'Au premier lancement, l’agent lit l’avertissement : les textes SNCF Réseau, le carnet CADA et les consignes font foi.', tap: ok });
  await expect(page.getByRole('main', { name: 'Accueil', exact: true })).toBeVisible();
  await etape(page, { titre: 'Choisis ta mission', texte: 'Trois métiers dans une seule appli : Annonce (TES M), Agent PN (TES F) et AP LAM / S9. L’accueil montre ce qui est en cours.' });
});

test('2. Annonce : préparer', async ({ page }) => {
  chapitre(2, 'Annonce : préparer le chantier');
  page.on('dialog', (d) => void d.accept());
  await partageSimule(page);
  await ouvrir(page, { storage: { 'asp-acces': ACCES, 'asp-activite': 'asp' } });
  await page.getByRole('main', { name: 'Accueil', exact: true }).getByRole('button', { name: /^Annonce :/ }).click();
  await expect(page.getByRole('heading', { name: 'Prépare ton chantier' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Où suis-je : ligne 830 000/ })).toBeVisible({ timeout: 30_000 });
  await etape(page, {
    titre: 'L’accueil de l’ASP',
    texte: 'En direct : la ligne et le PK où il se trouve, la distance d’annonce à la vitesse de la ligne, le mémo et la question du jour.',
    tap: page.getByRole('button', { name: 'Nouveau chantier' }).first(),
  });
  const ecran = page.getByRole('dialog', { name: 'Nouveau chantier' });
  await etape(page, { titre: 'Nouveau chantier, pas à pas', texte: 'Une question par écran. D’abord : où est le chantier ?', tap: ecran.getByRole('button', { name: /Utiliser ma position GPS/ }) });
  await expect(ecran.getByText('Position prise')).toBeVisible({ timeout: 30_000 });
  await etape(page, { titre: 'Le GPS trouve la ligne et le PK', texte: 'Ligne 830 000, Paris-Lyon à Marseille, PK au mètre. On peut aussi saisir le PK à la main.', tap: ecran.getByRole('button', { name: 'Continuer' }) });
  await expect(ecran.getByRole('heading', { name: 'Comment se passe le chantier ?' })).toBeVisible();
  await etape(page, { titre: 'Type et horaire', texte: 'Chantier fixe, mobile ou itinérant ; de jour ou de nuit ; la date.', tap: ecran.getByRole('button', { name: 'Continuer' }) });
  await expect(ecran.getByRole('radio', { name: /Double voie/ })).toHaveAttribute('aria-checked', 'true');
  await etape(page, { titre: 'Les voies', texte: 'Voie unique ou double voie, voie de travail et voie contiguë, sens de circulation.', tap: ecran.getByRole('button', { name: 'Continuer' }) });
  await expect(ecran.getByText('160 km/h d’après la ligne')).toBeVisible();
  await etape(page, { titre: 'La vitesse de la ligne, proposée', texte: '160 km/h d’après les données SNCF Réseau à cet endroit. L’ASP la vérifie et peut la changer.', tap: ecran.getByRole('button', { name: 'Continuer' }) });
  const cat1 = ecran.getByRole('radio', { name: /^1re catégorie/ });
  await etape(page, { titre: 'L’outillage', texte: 'Catégorie de l’outillage : elle fixe la marge de sécurité.', tap: cat1 });
  await ecran.getByRole('button', { name: 'Continuer' }).click();
  await expect(ecran.getByRole('radio', { name: '5 s', exact: true })).toHaveAttribute('aria-checked', 'true');
  await etape(page, { titre: 'Le délai de dégagement', texte: 'Le temps qu’il faut à l’équipe pour se mettre en sécurité.', tap: ecran.getByRole('button', { name: 'Continuer' }) });
  await expect(ecran.getByRole('heading', { name: 'Un cas particulier ?' })).toBeVisible();
  await etape(page, { titre: 'Les cas particuliers', texte: 'Soudage, obstacle qui masque la vue, annonceur pour deux sens… La marge passe à 15 s quand le support le prévoit.', tap: ecran.getByRole('button', { name: 'Voir le résultat' }) });
  await expect(ecran.getByLabel('Délai d’annonce 10 secondes')).toBeVisible();
  await etape(page, {
    titre: 'Le résultat d’un coup d’œil',
    texte: 'DA = DD + MS = 10 s. À 160 km/h : 450 m. Le point d’annonce de chaque voie et de chaque sens, avec son PK.',
    tap: ecran.getByRole('button', { name: 'Placer un annonceur par sens' }),
  });
  const fiche = page.getByRole('dialog', { name: /^Fiche chantier/ });
  await expect(fiche.locator('.ds-hero .ds-status')).toHaveText('Prêt');
  await etape(page, { titre: 'La fiche chantier', texte: 'Annonceurs placés aux points d’annonce, check-lists, équipe. Chaque étape se modifie d’un toucher.', tap: fiche.getByRole('button', { name: 'Partager' }) });
  const partager = page.getByRole('dialog', { name: 'Partager' });
  await etape(page, { titre: 'Partager le dispositif', texte: 'Un résumé par message à l’équipe, ou la fiche CADA en PDF.', tap: partager.getByRole('button', { name: /Fiche CADA en PDF/ }) });
  const pdf = page.getByRole('dialog', { name: 'Exporter en PDF' });
  await pdf.getByLabel('Ton nom (agent)').fill(NOM);
  await signer(page, pdf.getByLabel('Cadre de signature').first());
  await etape(page, { titre: 'Fiche CADA en PDF, signée au doigt', texte: 'Créée sur le téléphone, même sans réseau, avec la date, le plan de situation et la signature.', tap: pdf.getByRole('button', { name: 'Créer le PDF et partager' }) });
  await expect(pdf).toHaveCount(0);
  await fiche.getByRole('button', { name: 'Retour' }).click();
  const hero = page.getByRole('region', { name: 'Mon chantier' });
  await expect(hero).toContainText('Chantier du jour');
  await etape(page, { titre: 'Le chantier du jour', texte: 'Il reste à l’accueil, avec ses points d’annonce.', tap: hero.getByRole('button', { name: 'Voir sur la carte' }) });
  await carteDessinee(page);
  await page.waitForTimeout(1500);
  await etape(page, { titre: 'Le dispositif sur la carte', texte: 'Zone de travaux, points d’annonce et annonceurs. Un appui long sur un annonceur le fait glisser le long de la voie : son PK suit.', attente: 1500 });
});

test('3. Annonce : tenir le chantier', async ({ page }) => {
  chapitre(3, 'Annonce : tenir le chantier');
  page.on('dialog', (d) => void d.accept());
  await partageSimule(page);
  await ouvrir(page, { storage: { 'asp-acces': ACCES, 'asp-activite': 'asp' } });
  await page.getByRole('main', { name: 'Accueil', exact: true }).getByRole('button', { name: /^Annonce :/ }).click();
  // Chantier préparé comme au chapitre précédent.
  await page.getByRole('button', { name: 'Nouveau chantier' }).first().click();
  const ecran = page.getByRole('dialog', { name: 'Nouveau chantier' });
  await ecran.getByRole('button', { name: /Utiliser ma position GPS/ }).click();
  await expect(ecran.getByText('Position prise')).toBeVisible({ timeout: 30_000 });
  for (let k = 0; k < 4; k++) await ecran.getByRole('button', { name: 'Continuer' }).click();
  await ecran.getByRole('radio', { name: /^1re catégorie/ }).click();
  await ecran.getByRole('button', { name: 'Continuer' }).click();
  await ecran.getByRole('button', { name: 'Continuer' }).click();
  await ecran.getByRole('button', { name: 'Voir le résultat' }).click();
  await ecran.getByRole('button', { name: 'Placer un annonceur par sens' }).click();
  const fiche = page.getByRole('dialog', { name: /^Fiche chantier/ });
  const section = fiche.locator('section').filter({ has: page.getByRole('heading', { name: /^Intervention/ }) });
  await section.scrollIntoViewIfNeeded();
  await etape(page, { titre: 'Sur le terrain : l’intervention', texte: 'Chaque moment se note d’un toucher, avec l’heure.', tap: section.getByRole('button', { name: 'Je suis arrivé sur le chantier' }) });
  await etape(page, { titre: 'Heures notées d’un toucher', texte: 'Arrivée, dispositif en place, début des travaux : l’heure s’inscrit toute seule et se corrige si besoin.', tap: section.getByRole('button', { name: 'Dispositif en place' }) });
  await etape(page, { titre: 'Chaque train annoncé', texte: '+1 par voie et par sens. Le dernier train s’annule s’il a été compté par erreur.', tap: section.getByRole('button', { name: 'Train annoncé sur V1 ▲' }) });
  await section.getByRole('button', { name: 'Train annoncé sur V1 ▲' }).click();
  await section.getByRole('button', { name: 'Train annoncé sur V2 ▼' }).click();
  await etape(page, { titre: 'Un incident ?', texte: 'Il se note avec son heure, et se dicte au micro du clavier.', tap: section.getByRole('button', { name: 'Incident', exact: true }) });
  const evt = page.getByRole('dialog', { name: 'Noter un incident' });
  await evt.getByLabel('Ce qui s’est passé').fill('Annonce mal perçue sur V2, travaux arrêtés 5 min');
  await evt.getByRole('button', { name: /^Noter à \d{2}:\d{2}$/ }).click();
  await section.getByRole('button', { name: 'Les travaux commencent' }).click();
  await section.getByRole('button', { name: 'Travaux finis, voies dégagées' }).click();
  await etape(page, { titre: 'Tout est tracé', texte: 'Heures, trains par voie et par sens, incidents : le compte rendu s’écrit tout seul.', tap: section.getByRole('button', { name: 'Dispositif levé : fin de l’intervention' }) });
  const finie = page.getByRole('dialog', { name: 'Intervention finie' });
  await expect(finie).toBeVisible();
  await etape(page, { titre: 'Intervention finie', texte: 'Le bilan, puis le compte rendu en PDF.', tap: finie.getByRole('button', { name: 'Compte rendu en PDF' }) });
  const pdf = page.getByRole('dialog', { name: 'Exporter en PDF' });
  await pdf.getByLabel('Ton nom (agent)').fill(NOM);
  await pdf.getByLabel('Nom : responsable du chantier').fill('M. Durand');
  await signer(page, pdf.getByLabel('Cadre de signature').nth(0));
  await signer(page, pdf.getByLabel('Cadre de signature').nth(1));
  await etape(page, { titre: 'Compte rendu signé par deux', texte: 'L’ASP et le responsable du chantier signent sur le téléphone. Le PDF part par mail ou WhatsApp.', tap: pdf.getByRole('button', { name: 'Créer le PDF et partager' }) });
  await expect(pdf).toHaveCount(0);
  await fiche.getByRole('button', { name: 'Retour' }).click();
  await etape(page, { titre: 'Puis la clôture', texte: 'À la clôture, un dossier PDF verrouillé part à l’entreprise, même après une coupure de réseau.' });
});

test('4. Dans la chaîne', async ({ page }) => {
  chapitre(4, 'Dans la chaîne : annonceur, sentinelle');
  page.on('dialog', (d) => void d.accept());
  await partageSimule(page);
  await ouvrir(page, { storage: { 'asp-acces': ACCES, 'asp-activite': 'asp' } });
  await page.getByRole('main', { name: 'Accueil', exact: true }).getByRole('button', { name: /^Annonce :/ }).click();
  const chaine = page.getByRole('radiogroup', { name: 'Dans l’annonce, je suis' }).getByRole('radio', { name: 'Dans la chaîne' });
  await etape(page, { titre: 'Annonceur, répétiteur, sentinelle', texte: 'Ceux qui tiennent un poste dans la chaîne d’annonce ont leur propre écran.', tap: chaine });
  await etape(page, { titre: 'Prendre son poste', texte: 'Dans la chaîne partagée par l’ASP, ou saisi à la main.', tap: page.getByRole('region', { name: 'Prendre mon poste' }).getByRole('button', { name: 'Saisir mon poste' }) });
  const edit = page.getByRole('dialog', { name: 'Nouveau poste' });
  await edit.getByRole('radiogroup', { name: 'Rôle dans la chaîne' }).getByRole('radio', { name: 'Sentinelle' }).click();
  await edit.getByLabel('Chantier').fill('Traverses');
  await edit.getByLabel('Ligne (code à 6 chiffres)').fill('830000');
  await edit.getByLabel('Mon PK : kilomètres').fill('28');
  await edit.getByLabel('Mon PK : mètres').fill('500');
  await edit.getByLabel('Je dois voir jusqu’au PK (point d’annonce) : kilomètres').fill('28');
  await edit.getByLabel('Je dois voir jusqu’au PK (point d’annonce) : mètres').fill('268');
  await edit.getByLabel('Nom de l’ASP').fill('Alex Martin');
  await edit.getByLabel('Téléphone de l’ASP').fill('06 39 98 00 01');
  await etape(page, { titre: 'Mon poste', texte: 'Rôle, PK du poste, point d’annonce à voir, l’ASP et son téléphone.', tap: edit.getByRole('button', { name: 'Prendre ce poste' }) });
  const poste = page.getByRole('dialog', { name: /^Mon poste : Sentinelle S1/ });
  const hero = poste.getByRole('region', { name: 'Mon poste' });
  await expect(hero.locator('.ch-ou')).toContainText(/Ton poste est à/, { timeout: 30_000 });
  await etape(page, { titre: 'Le GPS guide jusqu’au poste', texte: '« Ton poste est à 218 m, vers les PK décroissants. » Et « Appeler mon ASP » en gros.', tap: hero.getByRole('button', { name: 'Je suis en place' }) });
  await hero.getByRole('button', { name: 'Train annoncé' }).click();
  await hero.getByRole('button', { name: 'Train annoncé' }).click();
  await hero.scrollIntoViewIfNeeded();
  await etape(page, { titre: 'En place : chaque train compte', texte: 'L’heure de prise de poste, +1 par train, les incidents. L’ASP voit qui est en place.' });
  await etape(page, { titre: 'Fin de poste', texte: 'Compte rendu de poste en PDF, signé par l’agent et l’ASP ; puis la clôture.', tap: poste.getByRole('button', { name: /^Mes gestes et signaux/ }) });
  const gestes = page.getByRole('dialog', { name: 'Mes gestes et signaux' });
  await expect(gestes).toBeVisible();
  await etape(page, { titre: 'Mes gestes et signaux', texte: 'La fiche de son rôle, ouverte ; le reste replié sous son titre. En fin de poste : compte rendu signé.' });
});

test('5. Carte et repérage', async ({ page }) => {
  chapitre(5, 'Carte et repérage');
  await ouvrir(page, { storage: { 'asp-acces': ACCES } });
  await nav(page).getByRole('button', { name: 'Carte' }).click();
  await carteDessinee(page);
  await etape(page, { titre: 'La carte du réseau', texte: 'Lignes, PK, signaux, PN, gares et accès, même sans réseau là où on est passé.', tap: page.getByRole('button', { name: 'Me repérer' }), attente: 1500 });
  await page.getByRole('button', { name: 'Utiliser cette position' }).click();
  await expect(page.locator('.banner .banner-eyebrow')).toContainText('Ligne 830 000');
  await carteDessinee(page);
  await etape(page, {
    titre: 'Me repérer : la ligne et le PK au mètre',
    texte: 'La voie, la vitesse, la tension, et ce qu’il y a autour : signaux, PN, gares, dans les deux sens.',
    tap: page.getByRole('button', { name: /voir les détails de la ligne/ }),
    attente: 1500,
  });
  const ecran = page.getByRole('dialog', { name: 'Autour de toi' });
  await expect(ecran.getByRole('tab', { name: 'La ligne' })).toHaveAttribute('aria-selected', 'true');
  await etape(page, { titre: 'Le détail de la ligne', texte: 'Vitesse maximale ici, électrification, signalisation… et « aller au PK ».', tap: ecran.locator('.pk-form input').first() });
  await ecran.locator('.pk-form input').first().fill('31');
  await ecran.locator('.pk-form input').nth(1).fill('500');
  await ecran.locator('.pk-form').getByRole('button').click();
  const sheet = page.locator('.sheet');
  await expect(sheet.locator('.route-line')).toContainText('le long de la ligne');
  await carteDessinee(page);
  await etape(page, { titre: 'Aller au PK 31+500', texte: '2,8 km le long de la ligne, vers les PK croissants, et l’itinéraire par la route.', attente: 1200 });
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: /voir les détails de la ligne/ }).click();
  const bouton = page.getByRole('button', { name: 'PK, vitesse ou signal faux ici ? Signaler l’erreur' });
  await etape(page, { titre: 'Une donnée fausse ?', texte: 'Les données viennent de SNCF Réseau et d’OpenStreetMap : l’agent signale une erreur en deux touchers.', tap: bouton });
  await etape(page, { titre: 'Signalement prérempli', texte: 'Ligne, PK et position déjà remplis ; le mail part à l’équipe de l’appli pour correction.' });
  await page.getByRole('dialog', { name: /^Signaler/ }).getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'Rechercher' }).click();
  const rech = page.getByRole('dialog', { name: 'Rechercher' });
  await rech.getByRole('textbox').fill('lieusain');
  await expect(rech.getByRole('button', { name: /Lieusaint-Moissy/ }).first()).toBeVisible();
  await etape(page, { titre: 'Rechercher', texte: 'Une gare, une ligne, un PK sur une ligne : même avec une faute de frappe.' });
});

test('6. Calcul et réviser', async ({ page }) => {
  chapitre(6, 'Calcul et révision');
  await ouvrir(page, { storage: { 'asp-acces': ACCES, 'asp-activite': 'asp' } });
  await page.getByRole('main', { name: 'Accueil', exact: true }).getByRole('button', { name: /^Annonce :/ }).click();
  await nav(page).getByRole('button', { name: 'Calcul' }).click();
  const calcul = page.getByRole('region', { name: 'Calcul rapide' });
  await calcul.getByRole('radiogroup', { name: 'Vitesse maximale' }).getByRole('radio', { name: '200' }).click();
  await calcul.getByRole('radiogroup', { name: 'Marge de sécurité' }).getByRole('radio', { name: '15 s' }).click();
  await expect(calcul.locator('.ds-calc-num b')).toHaveText('1120');
  await etape(page, { titre: 'Le calcul rapide', texte: '200 km/h, marge de 15 s : 1 120 m. Sans saisie : on touche la vitesse et la marge.' });
  await nav(page).getByRole('button', { name: 'Réviser' }).click();
  const reviser = page.getByRole('main', { name: 'Réviser' });
  const carteMemo = reviser.getByRole('region', { name: 'À savoir par cœur' }).getByRole('button').first();
  await etape(page, { titre: 'Réviser, mission par mission', texte: 'Ma séance, les cartes à savoir par cœur, le mémo, le quiz et les cas pratiques.', tap: carteMemo });
  await etape(page, { titre: 'La carte se retourne', texte: 'DA = DD + MS. Un toucher pour la réponse.', tap: reviser.getByRole('button', { name: /^Quiz :/ }), attente: 900 });
  await etape(page, { titre: 'Le quiz', texte: 'Des séries de 10 questions ; les erreurs reviennent en premier à la séance suivante.', tap: page.getByRole('button', { name: /^Série de 10 questions/ }) });
  const q = await page.locator('.asp-question').innerText();
  const juste = QUESTIONS.find((x) => x.q === q.trim());
  const reponse = juste ? page.locator('.asp-reponse', { hasText: juste.choix[juste.bonne] }) : page.locator('.asp-reponse').first();
  await etape(page, { titre: 'Une question', texte: 'Plusieurs réponses possibles, une seule juste.', tap: reponse });
  await expect(page.locator('.asp-explication')).toBeVisible();
  await etape(page, { titre: 'La correction, tout de suite', texte: 'La bonne réponse et son explication, d’après le support TES M.', attente: 900 });
  await page.getByRole('button', { name: 'Arrêter la série' }).click();
  await page.getByRole('dialog', { name: 'Quiz' }).getByRole('button', { name: 'Retour' }).click();
  await etape(page, { titre: 'Les cas pratiques', texte: '7 situations de chantier, corrigées par le même moteur que le calcul.', tap: reviser.getByRole('button', { name: /^Cas pratiques :/ }) });
  await page.getByRole('button', { name: /^Exercice 1/ }).click();
  const cas = page.getByRole('dialog', { name: /^Exercice 1/ });
  await cas.getByRole('radio', { name: 'Oui' }).click();
  await cas.getByRole('radiogroup', { name: 'Marge de sécurité' }).getByRole('radio', { name: '5 s', exact: true }).click();
  await cas.getByRole('textbox', { name: 'Délai d’annonce' }).fill('10');
  await etape(page, { titre: 'L’agent répond', texte: 'Marge, délai d’annonce, distance : comme sur le terrain.', tap: cas.getByRole('button', { name: 'Vérifier mes réponses' }) });
  await cas.getByRole('button', { name: 'Voir la correction' }).click();
  await expect(cas.locator('.asp-correction')).toContainText('450 m');
  await cas.locator('.asp-correction').scrollIntoViewIfNeeded();
  await etape(page, { titre: 'La correction détaillée', texte: 'Et le cas peut s’ouvrir comme un vrai chantier, sur la carte.' });
});

/** Coche les étapes « Fait à … » (et note les dépêches) jusqu'à ce que `stop` soit visible. */
async function avancer(page: Page, ecran: Locator, stop: Locator) {
  for (let k = 0; k < 40 && !(await stop.isVisible()); k++) {
    const dep = ecran.getByRole('button', { name: 'Noter la dépêche', exact: true });
    const champ = ecran.getByLabel('N° de dépêche (facultatif)');
    if (await dep.isVisible()) {
      await dep.click();
      const f = page.getByRole('dialog', { name: 'Dépêche' });
      await f.getByLabel('N° reçu').fill(String(40 + k));
      await f.getByRole('button', { name: /^Noter la dépêche à/ }).click();
      await expect(f).toHaveCount(0);
    } else {
      if (await champ.isVisible()) await champ.fill(String(12 + k));
      await ecran.getByRole('button', { name: /^Fait à \d{2}:\d{2}$/ }).click();
    }
  }
  await expect(stop).toBeVisible();
}

test('7. Agent PN', async ({ page }) => {
  chapitre(7, 'Agent PN');
  await partageSimule(page);
  await ouvrir(page, { storage: { 'asp-acces': ACCES }, gps: pointAtPk('830000', 47.2) });
  await page.getByRole('main', { name: 'Accueil', exact: true }).getByRole('button', { name: /^Agent PN :/ }).click();
  await expect(page.getByRole('button', { name: /^PN le plus proche : PN 26/ })).toBeVisible({ timeout: 30_000 });
  await etape(page, { titre: 'L’accueil de l’agent PN', texte: 'Le PN le plus proche en direct, le mémo PN et la question du jour.', tap: page.getByRole('button', { name: 'Nouvelle mission PN' }).first() });
  const assistant = page.getByRole('dialog', { name: 'Nouvelle mission PN' });
  await etape(page, { titre: 'Nouvelle mission PN', texte: 'Agent PN en travaux, ou agent de franchissement des mobiles travaux.', tap: assistant.getByRole('button', { name: 'Continuer' }) });
  await etape(page, { titre: 'Le GPS trouve le PN', texte: 'Les PN autour de l’agent, avec leur distance.', tap: assistant.getByRole('button', { name: /Trouver les PN autour de moi/ }) });
  const pn26 = assistant.getByRole('radiogroup', { name: 'PN proches' }).getByRole('radio', { name: /^PN 26 · \d+ m/ });
  await expect(pn26).toBeVisible({ timeout: 30_000 });
  await pn26.click();
  await etape(page, { titre: 'PN 26, La Rochette', texte: 'Numéro, route, commune et PK se remplissent tout seuls.', tap: assistant.getByRole('button', { name: 'Continuer' }) });
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await etape(page, { titre: 'Le chantier', texte: 'Date, jour ou nuit, n° de contrat, chef de chantier et RPTx, pour le journal.', tap: assistant.getByRole('button', { name: 'Commencer la mission' }) });
  const mission = page.getByRole('dialog', { name: 'Mission PN · PN 26 · ligne 830 000' });
  await expect(mission.getByRole('heading', { name: /briefing sécurité/ })).toBeVisible();
  await etape(page, { titre: 'Une étape à la fois, en grand', texte: '22 étapes dans l’ordre du support TES F. « Fait à 22:42 » d’un toucher : tout va au journal.', tap: mission.getByRole('button', { name: /^Fait à \d{2}:\d{2}$/ }) });
  await avancer(page, mission, mission.getByRole('button', { name: 'Un mobile travaux arrive' }));
  await etape(page, { titre: 'PN repris en travaux', texte: 'Les dépêches, numérotées, au journal ; l’état du PN toujours visible.', tap: mission.getByRole('button', { name: 'Un mobile travaux arrive' }) });
  const mobile = page.getByRole('dialog', { name: 'Arrivée d’un mobile travaux' });
  const gestes = mobile.locator('label.ds-step');
  const n = await gestes.count();
  for (let k = 0; k < Math.min(4, n); k++) await gestes.nth(k).click();
  await etape(page, { titre: 'Un mobile travaux arrive', texte: 'Les gestes dans l’ordre, cochés un à un ; le passage est noté au journal.' });
  for (let k = 4; k < n; k++) await gestes.nth(k).click();
  await mobile.getByRole('button', { name: 'Terminé : noter au journal' }).click();
  await mission.getByRole('button', { name: 'Dérangement' }).click();
  const diag = page.getByRole('dialog', { name: 'Dérangement' });
  await diag.getByRole('radio', { name: /^Un train arrive ou passe/ }).click();
  await diag.getByRole('radio', { name: /^Un ou plusieurs feux rouges éteints/ }).click();
  await expect(diag.getByRole('region', { name: 'Résultat' })).toContainText('Raté de fermeture');
  await diag.getByRole('region', { name: 'Résultat' }).scrollIntoViewIfNeeded();
  await etape(page, { titre: 'Un PN en dérangement ?', texte: 'Deux questions, et la conduite à tenir : raté de fermeture, le plus dangereux. Les étapes en mots-clés.', tap: diag.getByRole('button', { name: 'Noter au journal de la mission' }) });
  await diag.getByRole('button', { name: 'Retour' }).click();
  await avancer(page, mission, mission.getByRole('heading', { name: 'Mission terminée' }));
  await etape(page, { titre: 'Mission terminée', texte: 'Le journal en PDF, signé, au lieu de le recopier dans le carnet du PN.', tap: mission.getByRole('button', { name: 'Journal', exact: true }) });
  const pdf = page.getByRole('dialog', { name: 'Exporter en PDF' });
  await pdf.getByLabel('Ton nom (agent)').fill(NOM);
  await signer(page, pdf.getByLabel('Cadre de signature').first());
  await etape(page, { titre: 'Le journal de mission', texte: 'Étapes, dépêches, mobiles, dérangement, avec leurs heures, et le plan de situation. Signé au doigt.' });
});

test('8. AP LAM et S9', async ({ page }) => {
  chapitre(8, 'AP LAM et AP S9');
  await ouvrir(page, { storage: { 'asp-acces': ACCES }, gps: pointAtPk('830000', 47.05) });
  await page.getByRole('main', { name: 'Accueil', exact: true }).getByRole('button', { name: /^AP LAM \/ S9 :/ }).click();
  const dsh = page.getByRole('button', { name: /^Contrôle pose DSh :/ });
  await expect(dsh).toBeVisible({ timeout: 30_000 });
  await etape(page, { titre: 'L’accueil AP LAM et AP S9', texte: 'En direct : puis-je poser un DSh ici ? Le signal et le PN les plus proches.', tap: dsh });
  const controle = page.getByRole('dialog', { name: 'Pose d’un DSh' });
  await etape(page, { titre: 'Contrôle de la pose d’un DSh', texte: 'Sémaphore à 15 m : à vérifier. Une aide : le sens de la voie reste à vérifier sur place.', tap: controle.getByRole('button', { name: 'Retour' }) });
  await page.getByRole('button', { name: 'Nouvelle mission LAM / S9' }).first().click();
  const assistant = page.getByRole('dialog', { name: 'Nouvelle mission LAM / S9' });
  await assistant.getByRole('radio', { name: /^AP S9/ }).click();
  await etape(page, { titre: 'Mission LAM ou S9', texte: 'AP LAM : mise en voie et déplacement des lorrys. AP S9 : bouclage et protection.', tap: assistant.getByRole('button', { name: 'Continuer' }) });
  await assistant.getByRole('button', { name: /Utiliser ma position GPS/ }).click();
  const ici = assistant.getByRole('radiogroup', { name: 'Position trouvée' }).getByRole('radio').first();
  await expect(ici).toBeVisible({ timeout: 30_000 });
  await ici.click();
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await assistant.getByLabel('Repère du bouclage').fill('A3');
  await assistant.getByRole('button', { name: 'Continuer' }).click();
  await assistant.getByLabel('RPTx').fill('M. Jean');
  await assistant.getByRole('button', { name: 'Commencer la mission' }).click();
  const mission = page.getByRole('dialog', { name: /^Mission · AP S9 · A3/ });
  await expect(mission.getByRole('heading', { name: /briefing/ })).toBeVisible();
  await etape(page, { titre: 'Les étapes du livret', texte: 'Dans l’ordre du livret AP-LAM / AP-S9, chacune notée d’un toucher.', tap: mission.getByRole('button', { name: /^Fait à \d{2}:\d{2}$/ }) });
  const dep = mission.getByRole('button', { name: 'Noter la dépêche', exact: true });
  for (let k = 0; k < 20 && !(await dep.isVisible()); k++) await mission.getByRole('button', { name: /^Fait à \d{2}:\d{2}$/ }).click();
  await etape(page, { titre: 'Une dépêche à échanger', texte: 'L’appli la prépare au bon moment.', tap: dep });
  const f = page.getByRole('dialog', { name: 'Dépêche' });
  await f.getByLabel('N° reçu').fill('47');
  await etape(page, { titre: 'Le carnet de dépêches', texte: 'Le n° reçu, et un n° à donner proposé au hasard, sans suite avec les précédents.', tap: f.getByRole('button', { name: /^Noter la dépêche à/ }) });
  await avancer(page, mission, mission.getByRole('button', { name: 'Un train travaux doit passer' }));
  await etape(page, { titre: 'Bouclage en place', texte: 'Passage d’un train travaux, aléa, urgence : chaque situation a sa fiche, notée au journal.' });
  await mission.getByRole('button', { name: 'Retour' }).click();
  await nav(page).getByRole('button', { name: 'Urgences' }).click();
  await etape(page, { titre: 'Urgences : toujours à un toucher', texte: 'Les fiches réflexes AP LAM et AP S9.', tap: page.getByRole('button', { name: /Le LAM part en dérive/ }) });
  await etape(page, { titre: 'Lecture rapide', texte: 'D’abord les mots-clés, en gros : « Protéger : mesures S2B », « Prévenir », « Appeler le CCh ».', tap: page.getByRole('button', { name: 'Tout lire : le détail de chaque étape' }) });
  await etape(page, { titre: 'Tout lire', texte: 'La phrase complète du livret sous chaque mot-clé, d’un toucher.' });
});

test('9. Chef d’équipe', async ({ page }) => {
  chapitre(9, 'Chantier partagé et chef d’équipe');
  page.on('dialog', (d) => void d.accept());
  await page.route('**/rest/v1/rpc/asp_verifier_code', (r) =>
    r.fulfill({ json: { ok: true, nom: 'Démo agence', hors_ligne_h: 720, expire_le: null, chef: false, demo: true, entreprise: ENTREPRISE } }),
  );
  await ouvrir(page, { gate: true, path: './#code=DEMO-ABCD' });
  const accueil = page.getByRole('main', { name: 'Accueil', exact: true });
  await expect(accueil.getByRole('note')).toContainText('Mode démo');
  await etape(page, { titre: 'Le code démo', texte: 'Pour montrer l’appli : chantier, missions et équipe fictifs, déjà sur un chantier partagé. Rien n’est envoyé.', tap: accueil.getByRole('button', { name: /^Annonce :/ }) });
  const equipe = page.getByRole('region', { name: 'Mon équipe' });
  await expect(equipe).toContainText('5 sur le chantier');
  await equipe.scrollIntoViewIfNeeded();
  await etape(page, { titre: 'Mon équipe', texte: 'Le chef d’équipe voit qui est sur le chantier, en poste depuis quand, et qui est sans nouvelles.', tap: equipe.getByRole('button', { name: 'Faire l’appel' }) });
  await page.waitForTimeout(9000);
  await etape(page, { titre: 'L’appel des présents', texte: 'Chaque agent reçoit l’appel et répond « Présent » d’un toucher. Les réponses arrivent…', attente: 300 });
  await expect(equipe).toContainText('4 présents sur 5', { timeout: 25_000 });
  await equipe.scrollIntoViewIfNeeded();
  await etape(page, { titre: 'Qui manque ?', texte: '4 présents sur 5 : Inès n’a pas répondu. Un toucher pour l’appeler.' });
});

/** Serveur simulé de l'espace administrateur : une entreprise, trois agents, un chantier partagé avec un appel. */
async function serveurAdmin(page: Page) {
  const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString();
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const email = 'admin@exemple.fr';
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', email, role: 'authenticated', aud: 'authenticated', exp: now + 3600 })}.sig`;
  const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: iso(0) };
  await page.route('**/auth/v1/token?grant_type=password', (r) => r.fulfill({ json: { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r1', user } }));
  await page.route('**/auth/v1/user**', (r) => r.fulfill({ json: user }));
  await page.route('**/rest/v1/rpc/asp_mon_role', (r) => r.fulfill({ json: { email, super: false, entreprises: [{ id: 'e1', nom: 'ETF' }] } }));
  const codes = [
    { id: 'c0', code: 'KM7PQ2XZ', nom: 'Karim B.', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(1), expire_le: null, hors_ligne_h: 720, chef: true },
    { id: 'c1', code: 'NB4RT7WA', nom: 'Sofiane M.', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(14), expire_le: null, hors_ligne_h: 720, chef: false },
    { id: 'c2', code: 'PX9KD3HU', nom: 'Nadia R.', cree_le: iso(5000), coupe_le: null, derniere_utilisation: iso(1), expire_le: new Date(Date.now() + 5 * 3600_000).toISOString(), hors_ligne_h: 720, chef: false },
    { id: 'c3', code: 'DM4XQ7RE', nom: 'Démo agence', cree_le: iso(900), coupe_le: null, derniere_utilisation: iso(300), expire_le: null, hors_ligne_h: 720, chef: false, demo: true },
  ];
  await page.route('**/rest/v1/asp_codes**', (r) => r.fulfill({ json: codes }));
  await page.route('**/rest/v1/asp_appareils**', (r) => r.fulfill({ json: [] }));
  const session = { id: 's1', code: 'K7P3QX', nom: 'Traverses Lieusaint', cree_le: iso(300), expire_le: new Date(Date.now() + 20 * 3600_000).toISOString(), coupe_le: null };
  await page.route('**/rest/v1/asp_sessions**', (r) => r.fulfill({ json: [session] }));
  await page.route('**/rest/v1/asp_presences**', (r) =>
    r.fulfill({
      json: [
        { id: 'q1', session_id: 's1', code_id: 'c0', appareil: 'tel-karim', nom: 'Karim B.', tel: '06 39 98 00 11', entreprise: 'ETF', activite: 'chaine', titre: 'Annonceur A1', etat: 'En poste au PK 28+268', niveau: 'en-place', details: ['Annonceur A1 · PK 28+268'], rejoint_le: iso(80), en_poste_depuis: iso(55), maj: iso(1) },
        { id: 'q2', session_id: 's1', code_id: 'c1', appareil: 'tel-sofiane', nom: 'Sofiane M.', tel: '06 39 98 00 12', entreprise: 'ETF', activite: 'pn', titre: 'PN 26', etat: 'Prise de poste en cours (2/5)', niveau: 'attente', details: [], rejoint_le: iso(40), en_poste_depuis: null, maj: iso(14) },
        { id: 'q3', session_id: 's1', code_id: 'c2', appareil: 'tel-nadia', nom: 'Nadia R.', tel: '', entreprise: 'Autre société', activite: null, titre: '', etat: 'Pas de mission en cours', niveau: 'aucune', details: [], rejoint_le: iso(10), en_poste_depuis: null, maj: iso(1) },
      ],
    }),
  );
  await page.route('**/rest/v1/asp_presence_journal**', (r) =>
    r.fulfill({
      json: [
        { id: 3, session_id: 's1', code_id: 'c2', nom: 'Nadia R.', niveau: 'rejoint', etat: 'A rejoint le chantier', t: iso(10) },
        { id: 2, session_id: 's1', code_id: 'c0', nom: 'Karim B.', niveau: 'en-place', etat: 'Annonceur A1 · En poste au PK 28+268', t: iso(55) },
      ],
    }),
  );
  await page.route('**/rest/v1/asp_appels**', (r) =>
    r.fulfill({
      json: [
        {
          id: 'a1', session_id: 's1', par_nom: 'Karim B.', lance_le: iso(3), fin_le: new Date(Date.now() + 12 * 60_000).toISOString(),
          reponses: [{ appareil: 'tel-karim', nom: 'Karim B.', repondu_le: iso(3) }, { appareil: 'tel-nadia', nom: 'Nadia R.', repondu_le: iso(2) }],
        },
      ],
    }),
  );
  await page.route('**/rest/v1/asp_partages**', (r) => r.fulfill({ json: [] }));
  await page.route('**/rest/v1/asp_archives**', (r) => r.fulfill({ json: [] }));
}

test('10. Administrateur', async ({ page }) => {
  chapitre(10, 'Espace administrateur');
  page.on('dialog', (d) => void d.accept());
  await serveurAdmin(page);
  await ouvrir(page, { gate: true, path: './#admin' });
  await page.getByRole('textbox', { name: 'E-mail' }).fill('admin@exemple.fr');
  await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe');
  await etape(page, { titre: 'L’espace administrateur', texte: 'Sur le téléphone ou l’ordinateur, avec un e-mail et un mot de passe.', tap: page.getByRole('button', { name: 'Se connecter' }) });
  await expect(page.locator('.adm-alertes')).toContainText('Sofiane M.');
  await etape(page, { titre: 'Aujourd’hui', texte: 'Qui est en poste, qui est sans nouvelles, les appels sans réponse, les codes qui finissent bientôt.', tap: page.getByRole('tab', { name: 'Agents' }) });
  await etape(page, { titre: 'Les agents', texte: 'L’état de chacun en direct. Créer un agent et lui envoyer son code se fait dans la même feuille.', tap: page.getByRole('button', { name: /Nouvel agent/ }) });
  const nouvel = page.getByRole('dialog').last();
  await etape(page, { titre: 'Nouvel agent', texte: 'Durée du code, temps sans réseau, chef d’équipe, code démo.', tap: nouvel.getByRole('button', { name: /Fermer|Annuler/ }).first() });
  await etape(page, { titre: 'Heures du mois en Excel', texte: 'Pour la paie : chaque poste tenu, ses heures et ses heures de nuit, puis le total par agent.', tap: page.getByRole('button', { name: 'Heures du mois (Excel)' }) });
  await etape(page, { titre: 'Un fichier Excel', texte: 'Le mois en cours ou les deux précédents ; les feuilles d’heures restent la référence.', tap: page.getByRole('dialog', { name: 'Heures du mois' }).getByRole('button', { name: /Fermer/ }) });
  await page.getByRole('tab', { name: 'Chantiers' }).click();
  await etape(page, { titre: 'Les chantiers partagés', texte: 'Chaque chantier : qui est sur place, qui est en poste, l’appel en cours.' });
  await page.getByRole('tab', { name: 'Aujourd’hui' }).click();
  await page.locator('.adm-alertes').getByRole('button', { name: /Appel en cours/ }).click();
  const fiche = page.getByRole('dialog', { name: 'Traverses Lieusaint' });
  await expect(fiche).toContainText('Sur place (3)');
  await etape(page, { titre: 'Le chantier en détail', texte: 'Présences, dernier appel (1 sans réponse), un toucher pour appeler, les présences en Excel pour le client.' });
});

test('11. Réglages et confidentialité', async ({ page }) => {
  chapitre(11, 'Réglages et confidentialité');
  await ouvrir(page, { storage: { 'asp-acces': ACCES } });
  await etape(page, { titre: 'Les réglages', texte: 'Taille du texte et des boutons pour les gants, mode nuit, installation sur l’écran d’accueil.', tap: page.getByRole('button', { name: /^Réglages/ }).first() });
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await etape(page, { titre: 'Le menu', texte: 'Signaler une anomalie ou une erreur de l’appli, la sauvegarde des missions en cours, à propos.', tap: menu.getByRole('button', { name: 'Confidentialité et données' }) });
  await etape(page, { titre: 'Confidentialité', texte: 'Presque tout reste sur le téléphone. Pas de position GPS envoyée, pas de publicité, serveur à Paris.' });
});

test('12. Questions, quiz et fin', async () => {
  chapitre(12, 'Questions-réponses');
  const qr: [string, string][] = [
    ['Et sans réseau ?', 'Tout marche sans réseau : carte, calcul, missions, PDF signés. Ce qui doit partir (présence, dossiers) part au retour du réseau.'],
    ['Le calcul est-il fiable ?', 'Il suit le support TES M (S2MIH, v1.3 du 30/05/2023) et réussit les 7 cas pratiques. Un référent sécurité le valide avant l’essai ; les textes officiels font foi.'],
    ['Qui voit quoi ?', 'Les missions restent sur le téléphone de l’agent. L’entreprise voit les présences sur les chantiers partagés, les appels et les dossiers de fin de mission. Jamais la position GPS.'],
    ['Un téléphone perdu ou cassé ?', 'L’administrateur coupe le code : l’appli se ferme dans la minute. Les missions en cours sont sauvegardées et se récupèrent avec le même code.'],
    ['iPhone ou Android ?', 'Les deux, dans le navigateur, installée sur l’écran d’accueil comme une appli. Une appli native est en préparation, pour les notifications.'],
    ['Comment démarrer ?', 'Un code par agent, envoyé par message. Proposition : un essai de deux semaines avec dix agents, puis un bilan.'],
  ];
  for (const [q, r] of qr) carte({ type: 'question', titre: q, texte: r });

  chapitre(13, 'Quiz');
  const quiz: { q: string; choix: string[]; bonne: number; expl: string }[] = [
    { q: 'À 160 km/h, avec un délai d’annonce de 20 s, quelle distance d’annonce ?', choix: ['450 m', '670 m', '890 m', '1 120 m'], bonne: 2, expl: '160 ÷ 3,6 × 20 = 889 m, arrondi à la dizaine supérieure : 890 m.' },
    { q: 'Le carré commande…', choix: ['La marche à vue immédiate', 'L’arrêt absolu avant le signal', 'L’arrêt puis la marche à vue', 'La réduction à 30 km/h'], bonne: 1, expl: 'Le carré violet et le guidon d’arrêt commandent aussi l’arrêt absolu.' },
    { q: 'Peut-on se servir des annonces d’un PN dont le fanal d’alimentation secteur est éteint ?', choix: ['Oui, avec un essai', 'Oui, de jour', 'Non'], bonne: 2, expl: 'Pas d’annonces du PN s’il est en dérangement, si le fanal secteur est éteint en début de chantier, ou pendant l’intervention d’un agent PN.' },
    { q: 'L’appli remplace-t-elle le carnet CADA ?', choix: ['Oui, entièrement', 'Non : c’est une aide, le carnet CADA et les consignes font foi', 'Seulement de nuit'], bonne: 1, expl: 'ASP Rail aide à préparer et à tracer. Les textes SNCF Réseau, le carnet CADA, l’AAn et les consignes locales priment toujours.' },
  ];
  for (const x of quiz) {
    carte({ type: 'quiz', titre: x.q, texte: JSON.stringify({ choix: x.choix }), duree: 7 });
    carte({ type: 'quiz', titre: x.q, texte: JSON.stringify({ choix: x.choix, bonne: x.bonne }), reponse: x.expl, duree: 6 });
  }

  chapitre(14, 'Fin');
  carte({ type: 'fin', titre: 'ASP Rail', texte: 'Prochaine étape : un essai de deux semaines avec dix agents.', reponse: 'contact@pkrail.fr', duree: 6 });
});
