/**
 * Position en direct pour l'accueil : ligne, PK et vitesse de la ligne, mis à jour en continu tant que l'accueil
 * est affiché, seulement si le téléphone a déjà autorisé la position (aucune demande au démarrage). Le GPS
 * s'arrête dès qu'on quitte l'accueil ou que l'appli passe en arrière-plan, pour la batterie.
 */
import { useEffect, useState } from 'react';
import { loadCell, loadLine, loadManifest, type Manifest } from '../lib/data';
import { follow, SILENCE_GPS_MS, type Fix } from '../lib/gps';
import { cellsAround, matchInCells, pickFollowLine, searchRadius } from '../lib/locate';
import { signalProche, type SignalProche } from '../lam/mission';
import { pnsProches, type PnProche } from '../pn/mission';
import { cadence, estLgv } from '../lib/cadence';
import { vmaxEntre } from './lignes';

export interface Direct {
  code: string;
  nom: string | null;
  /** PK au droit de l'agent (km). */
  pk: number;
  /** Distance entre l'agent et l'axe de la ligne (m). */
  ecart: number;
  /** Précision annoncée par le GPS (m). */
  precision: number;
  /** PK corrigé par un recalage sur un panneau PK fait sur ce téléphone. */
  recale: boolean;
  /** Vitesse de la ligne à cet endroit, d'après les données ouvertes (km/h). */
  vmax: number | null;
  /** Une fiche absente ne permet pas de conclure à l’absence de PN ou de signal. */
  ficheDisponible: boolean;
  /** PN de la ligne le plus proche. */
  pn: PnProche | null;
  /** Signal (carré, sémaphore, manœuvre) le plus proche. */
  signal: SignalProche | null;
  /** Ligne à grande vitesse (nom de la ligne, ou vitesse au-delà de 220 km/h). */
  lgv: boolean;
  t: number;
}

/** arret : GPS pas encore autorisé (il faut toucher) · recherche · ok · loin : aucune ligne à moins de 300 m · erreur. */
export type EtatDirect = 'arret' | 'recherche' | 'ok' | 'loin' | 'erreur' | 'donnees';

/** Une ligne à plus de 300 m : on ne la donne pas comme « ta » ligne. */
const ECART_MAX = 300;

async function rattacher(fix: Fix, m: Manifest, prefer: string | null): Promise<Omit<Direct, 't'> | null> {
  const radius = Math.max(searchRadius(fix.accuracy), 150);
  const known = new Set(m.cells);
  const cells = (await Promise.all(cellsAround(fix.lonlat, radius, m.cellsPerDegree).map((k) => loadCell(k, known)))).filter((c) => c !== null);
  const best = pickFollowLine(matchInCells(cells, fix.lonlat, radius).lines, prefer, fix.accuracy);
  if (!best || best.dist > ECART_MAX) return null;
  const fiche = await loadLine(best.code).catch(() => null);
  const doc = fiche?.code === best.code && Array.isArray(fiche.points) ? fiche : null;
  const nom = m.lines[best.code]?.n ?? null;
  const vmax = doc ? vmaxEntre(doc, best.pk, best.pk) : null;
  return {
    code: best.code,
    nom,
    pk: best.pk,
    ecart: best.dist,
    precision: fix.accuracy,
    recale: !!best.recale,
    vmax,
    ficheDisponible: doc !== null,
    pn: doc ? (pnsProches(doc.points, best.pk, 1)[0] ?? null) : null,
    signal: doc ? signalProche(doc.points, best.pk) : null,
    lgv: estLgv(nom, vmax),
  };
}

/** La position a-t-elle déjà été autorisée ? (sans rien demander) */
async function autorise(): Promise<boolean> {
  try {
    const p = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    return p?.state === 'granted';
  } catch {
    return false;
  }
}

export function usePositionDirecte(actif: boolean): { etat: EtatDirect; pos: Direct | null } {
  const [direct, setDirect] = useState<{ etat: EtatDirect; pos: Direct | null }>({ etat: 'arret', pos: null });
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState === 'visible');

  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!actif || !visible || !('geolocation' in navigator)) return;
    let stop: (() => void) | null = null;
    let fini = false;
    let ligne: string | null = null;
    let expiration: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    const effacer = (etat: EtatDirect) => {
      clearTimeout(expiration);
      ligne = null;
      setDirect({ etat, pos: null });
    };
    const panne = () => {
      if (fini) return;
      // Écarte aussi le rattachement en vol et les anciennes mesures encore en attente.
      generation++;
      effacer('erreur');
    };
    void autorise().then((ok) => {
      if (fini || !ok) return;
      effacer('recherche');
      const file = cadence<{ fix: Fix; session: number }>(async ({ fix, session }) => {
        if (fini || session !== generation) return;
        try {
          const m = await loadManifest();
          if (fini || session !== generation) return;
          const r = await rattacher(fix, m, ligne);
          if (fini || session !== generation) return;
          const t = Math.min(fix.time, fix.received);
          const reste = t + SILENCE_GPS_MS - Date.now();
          if (reste <= 0) return effacer('erreur');
          if (!r) return effacer('loin');
          ligne = r.code;
          clearTimeout(expiration);
          expiration = setTimeout(() => effacer('erreur'), reste);
          setDirect({ etat: 'ok', pos: { ...r, t } });
        } catch {
          if (!fini && session === generation) effacer('donnees');
        }
      });
      const arretGps = follow((fix) => file.pousser({ fix, session: generation }), panne);
      stop = () => {
        arretGps();
        file.arreter();
      };
    });
    return () => {
      fini = true;
      stop?.();
      effacer('arret');
    };
  }, [actif, visible]);

  return direct;
}
