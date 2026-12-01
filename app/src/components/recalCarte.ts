/** Repères PK de la carte recalés sur les panneaux relevés sur ce téléphone (voir lib/recalage). */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Feature, Point } from 'geojson';
import { loadLine } from '../lib/data';
import { fmtPk } from '../lib/format';
import { lineBetween, positionsAtPk } from '../lib/pk';
import { abonnerRecalages, revisionRecalages, versTerrain, zonesRecalees } from '../lib/recalage';
import type { RecalPk } from '../map/style';

/** Marge autour d'une zone recalée où les PK de la carte sont remplacés (degrés, environ 50 m). */
const MARGE = 0.0006;

export async function calculerRecalPk(): Promise<RecalPk> {
  const features: Feature<Point>[] = [];
  const zones: RecalPk['zones'] = [];
  for (const z of zonesRecalees()) {
    const doc = await loadLine(z.code).catch(() => null);
    if (!doc) continue;
    const lo = versTerrain(z.code, z.lo);
    const hi = versTerrain(z.code, z.hi);
    for (let k = Math.ceil((lo - 0.1) * 10); k <= Math.floor((hi + 0.1) * 10); k++) {
      const pk = k / 10;
      const at = positionsAtPk(doc, pk)[0];
      if (!at) continue;
      const km = k % 10 === 0;
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at.lonlat }, properties: { p: km ? String(Math.round(pk)) : fmtPk(pk), km, c: z.code } });
    }
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const part of lineBetween(doc, lo, hi)) {
      for (const [x, y] of part) {
        w = Math.min(w, x);
        s = Math.min(s, y);
        e = Math.max(e, x);
        n = Math.max(n, y);
      }
    }
    if (w === Infinity) continue;
    w -= MARGE;
    s -= MARGE;
    e += MARGE;
    n += MARGE;
    zones.push({ code: z.code, poly: [[w, s], [e, s], [e, n], [w, n], [w, s]] });
  }
  return { fc: { type: 'FeatureCollection', features }, zones };
}

/** À jour après chaque recalage ajouté ou supprimé. */
export function useRecalPk(): RecalPk | null {
  const rev = useSyncExternalStore(abonnerRecalages, revisionRecalages);
  const [val, setVal] = useState<RecalPk | null>(null);
  useEffect(() => {
    let fini = false;
    calculerRecalPk().then(
      (r) => {
        if (!fini) setVal(r.zones.length ? r : null);
      },
      () => undefined,
    );
    return () => {
      fini = true;
    };
  }, [rev]);
  return val;
}
