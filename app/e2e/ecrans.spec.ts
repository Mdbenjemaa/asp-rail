import type { Page } from '@playwright/test';
import { expect, locate, openApp, shot, test } from './helpers';

/** Tailles d'écran : rien ne dépasse, les onglets sont en bas ou à gauche, le contenu reste aligné. */
const TAILLES = [
  { nom: 'petit téléphone', width: 320, height: 568, menu: 'bas' },
  { nom: 'téléphone couché', width: 844, height: 390, menu: 'gauche' },
  { nom: 'tablette debout', width: 820, height: 1180, menu: 'bas' },
  { nom: 'tablette couchée', width: 1024, height: 768, menu: 'gauche' },
  { nom: 'ordinateur', width: 1440, height: 900, menu: 'gauche' },
] as const;

/** Éléments qui sortent de l'écran par les côtés (hors carte et zones qui défilent exprès). */
const debordements = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#root *')]
      .filter((e) => !e.closest('.map, .ds-chips.scroll, .type-chips, .asp-table-wrap, .rv-cartes, svg'))
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (r.right > innerWidth + 1 || r.left < -1);
      })
      .map((e) => `${e.tagName}.${String(e.className)}`),
  );

const boite = async (page: Page, css: string) => (await page.locator(css).first().boundingBox())!;

for (const t of TAILLES) {
  test.describe(`${t.nom} (${t.width} × ${t.height})`, () => {
    test.use({ viewport: { width: t.width, height: t.height } });

    test('onglets, carte, fiche et recherche tiennent dans l’écran', async ({ page }) => {
      await openApp(page, { home: true, general: true });
      const nav = page.getByRole('navigation', { name: 'Navigation principale' });
      for (const onglet of ['Calcul', 'Documents', 'Réviser', 'Accueil']) {
        await nav.getByRole('button', { name: onglet }).click();
        expect(await debordements(page), onglet).toEqual([]);
      }
      // Les titres de partie sont alignés avec les cartes (et non au bord de l'écran).
      const titre = await boite(page, '.ds-page .ds-section-title');
      const carte = await boite(page, '.ac-missions');
      expect(Math.abs(titre.x - carte.x)).toBeLessThan(12);

      const barre = (await nav.boundingBox())!;
      if (t.menu === 'bas') expect(barre.width).toBe(t.width);
      else {
        expect(barre.height).toBe(t.height);
        expect(carte.x).toBeGreaterThan(barre.width);
      }

      // Carte avec sa position : le bandeau, la fiche, les boutons et le menu ne se couvrent pas.
      await nav.getByRole('button', { name: 'Carte' }).click();
      await locate(page);
      expect(await debordements(page), 'Carte').toEqual([]);
      await shot(page, `70-ecran-${t.width}-carte`);
      const zones = [barre, await boite(page, '.top-zone .banner'), await boite(page, '.bottom-zone'), await boite(page, '.map-tools')];
      for (const [i, a] of zones.entries())
        for (const b of zones.slice(i + 1))
          expect(a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1, JSON.stringify([a, b])).toBe(true);

      await page.getByRole('button', { name: 'Suivre le PK' }).click();
      await expect(nav).toHaveCount(0);
      expect(await debordements(page), 'Suivi').toEqual([]);
      await shot(page, `71-ecran-${t.width}-suivi`);
      await page.getByRole('button', { name: /Arrêter/ }).click();
      await page.getByRole('button', { name: 'Rechercher' }).click();
      expect(await debordements(page), 'Recherche').toEqual([]);
      await shot(page, `72-ecran-${t.width}-recherche`);
    });
  });
}
