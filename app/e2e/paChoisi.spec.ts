import type { Page } from '@playwright/test';
import { expect, openApp, shot, test } from './helpers';

const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Chantier du jour (fictif) : V1 vers les PK croissants à 160 km/h, zone PK 28+718 → 28+768 : minimum 450 m, PK 28+268. */
const CHANTIER = {
  id: 'c-pa',
  created: Date.now(),
  updated: Date.now(),
  nom: 'Traverses',
  date: aujourdhui(),
  ligne: '830000',
  pkDebut: 28.718,
  pkFin: 28.768,
  voies: [{ id: 'v1', nom: 'V1', sens: 'croissant', vitesse: 160, role: 'travail', interdite: false }],
  agents: [],
};

/** Les points d'annonce dessinés sur la carte : choisis (u-asp-pa) et minimum calculé (u-asp-pa-min). */
async function pointsCarte(page: Page) {
  const h = await page.waitForFunction(
    () => {
      type M = import('maplibre-gl').Map;
      const m = (window as unknown as { __aspMap?: M }).__aspMap;
      // Pendant le zoom, plusieurs tuiles peuvent encore afficher le même point.
      if (!m?.getLayer('u-asp-pa') || m.isMoving() || !m.loaded()) return null;
      const pa = m.queryRenderedFeatures({ layers: ['u-asp-pa'] }).map((f) => f.properties as { label: string; pk: string; trop: number });
      const min = m.queryRenderedFeatures({ layers: ['u-asp-pa-min'] }).map((f) => f.properties as { label: string; pk: string });
      return pa.length ? { pa, min } : null;
    },
    undefined,
    { timeout: 15_000 },
  );
  return (await h.jsonValue())!;
}

test('point d’annonce choisi par l’ASP : il tape le PK, la carte montre son point et le minimum calculé ; trop près, alerte rouge', async ({ page }) => {
  await openApp(page, { home: true, storage: { 'asp-chantiers-v1': [CHANTIER], 'asp-activite': 'asp' } });
  const hero = page.getByRole('region', { name: 'Mon chantier' });
  await expect(hero.locator('.ds-pa').first()).toContainText('450 m');
  await expect(hero.locator('.ds-pa').first()).toContainText('PK 28+268');

  // Plus loin que le minimum : 618 m.
  await hero.getByRole('button', { name: 'Choisir le point d’annonce V1 ▲' }).click();
  const choix = page.getByRole('dialog', { name: 'Point d’annonce V1 ▲' });
  const champ = choix.getByLabel('PK du point d’annonce V1 ▲');
  await expect(champ).toHaveValue('28+268');
  await expect(choix).toContainText('Minimum calculé : 450 m avant, au PK 28+268.');
  await champ.fill('29+000');
  await expect(choix.getByRole('alert')).toContainText('Il doit être avant le chantier');
  await expect(choix.getByRole('button', { name: 'Enregistrer ce point d’annonce' })).toBeDisabled();
  await champ.fill('28+100');
  await expect(choix.getByRole('status')).toContainText('À 618 m du chantier (minimum 450 m).');
  await shot(page, '06-pa-choisir');
  await choix.getByRole('button', { name: 'Enregistrer ce point d’annonce' }).click();
  await expect(choix).toBeHidden();
  await expect(hero.locator('.ds-pa').first()).toContainText('618 m');
  await expect(hero.locator('.ds-pa').first()).toContainText('PK 28+100');
  await expect(hero).toContainText('Choisi par l’ASP · minimum calculé 450 m, PK 28+268.');

  // Sur la carte : le point choisi, et le minimum calculé.
  await hero.getByRole('button', { name: 'Voir sur la carte' }).click();
  let pts = await pointsCarte(page);
  const choisis = await page.evaluate(async () => {
    const m = (window as unknown as { __aspMap: import('maplibre-gl').Map }).__aspMap;
    const source = m.getSource<import('maplibre-gl').GeoJSONSource>('asp')!;
    const data = await source.getData();
    return data.type === 'FeatureCollection' ? data.features.filter((f) => f.properties?.role === 'pa').map((f) => f.properties?.pk) : [];
  });
  expect(choisis).toEqual(['28+100']);
  expect(pts.pa).toEqual([expect.objectContaining({ label: 'PA V1 ▲ (choisi)', pk: '28+100', trop: 0 })]);
  await expect.poll(async () => (await pointsCarte(page)).min.map((x) => x.pk)).toEqual(['28+268']);
  await shot(page, '07-pa-carte');

  // Trop près : gardé, mais en rouge partout.
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' }).click();
  await hero.getByRole('button', { name: 'Changer le point d’annonce V1 ▲' }).click();
  await champ.fill('28+500');
  await expect(choix.getByRole('alert')).toContainText('À 218 m du chantier : 232 m plus près que le minimum calculé.');
  await choix.getByRole('button', { name: 'Enregistrer ce point d’annonce' }).click();
  await expect(hero.locator('.ds-pa-trop')).toContainText('232 m trop près du chantier');
  await expect(hero.getByRole('button', { name: /à régler/ })).toBeVisible();
  await hero.getByRole('button', { name: 'Voir sur la carte' }).click();
  pts = await pointsCarte(page);
  expect(pts.pa).toEqual([expect.objectContaining({ pk: '28+500', trop: 1 })]);

  // Revenir au point calculé.
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil' }).click();
  await hero.getByRole('button', { name: 'Changer le point d’annonce V1 ▲' }).click();
  await choix.getByRole('button', { name: 'Revenir au point calculé' }).click();
  await expect(hero.locator('.ds-pa').first()).toContainText('450 m');
  await expect(hero).not.toContainText('Choisi par l’ASP');
});
