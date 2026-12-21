import { changerMission, expect, openApp, pointAtPk, test } from './helpers';

test.describe.configure({ mode: 'parallel' });

test('LAM : une fiche indisponible ne doit jamais faire conclure à une absence de signal', async ({ page }) => {
  const gps = pointAtPk('830000', 47.05);
  let panne = true;
  await page.route(/\/data\/lines\/830000\.json/, (route) =>
    panne ? route.fulfill({ status: 503, body: 'indisponible' }) : route.continue(),
  );
  await openApp(page, { home: true, gps });
  await changerMission(page, 'lam');
  const tuile = page.getByRole('button', { name: /^Contrôle pose DSh/ });
  await expect(tuile).toContainText('Données indisponibles');
  await expect(tuile).not.toContainText('Rien de proche');
  await tuile.click();
  const controle = page.getByRole('dialog', { name: 'Pose d’un DSh' });
  await expect(controle).toContainText('Données indisponibles');
  await expect(controle).not.toContainText('Ni LGV');
  for (const caseACocher of await controle.getByRole('checkbox').all()) await caseACocher.check();
  await expect(controle).not.toContainText('Contrôles faits');
  panne = false;
  await page.context().setGeolocation({ ...gps, accuracy: 5 });
  await expect(controle).toContainText('Sémaphore 47');
  await expect(controle).toContainText('À vérifier');
});

test('Accueil : une erreur GPS retire le direct et seule une nouvelle position le rétablit', async ({ page }) => {
  await page.addInitScript(() => {
    const watch = navigator.geolocation.watchPosition.bind(navigator.geolocation);
    navigator.geolocation.watchPosition = (ok, erreur, options) => {
      window.addEventListener('panne-gps', () => erreur?.({ code: 2 } as GeolocationPositionError));
      return watch(ok, erreur, options);
    };
  });
  await openApp(page, { home: true });
  const position = page.getByRole('button', { name: /^Où suis-je/ });
  await expect(position).toContainText('En direct');
  await page.evaluate(() => window.dispatchEvent(new Event('panne-gps')));
  await expect(position).toContainText('GPS indisponible', { timeout: 3000 });
  await expect(position).not.toContainText('En direct');
  await page.context().setGeolocation({ ...pointAtPk('830000', 29.2), accuracy: 4 });
  await expect(position).toContainText('PK 29+');
  await expect(position).toContainText('En direct');
});

test('Accueil : une position trop ancienne expire même si le GPS ne retourne aucune erreur', async ({ page }) => {
  await page.addInitScript(() => {
    const watch = navigator.geolocation.watchPosition.bind(navigator.geolocation);
    navigator.geolocation.watchPosition = (ok, _err, options) => {
      let premiere = true;
      return watch((fix) => {
        if (premiere) ok(fix);
        premiere = false;
      }, null, options);
    };
  });
  await openApp(page, { home: true });
  const position = page.getByRole('button', { name: /^Où suis-je/ });
  await expect(position).toContainText('En direct');
  await expect(position).toContainText('GPS indisponible', { timeout: 12_000 });
  await expect(position).not.toContainText('En direct');
});
