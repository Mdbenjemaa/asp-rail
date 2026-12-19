import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FeatureCollection } from 'geojson';
import type { MapGeoJSONFeature } from 'maplibre-gl';
import { ActionBar } from './components/ActionBar';
import { AutourScreen, type AutourTab } from './components/AutourScreen';
import { Banner } from './components/Banner';
import { AroundCard, ErrorCard, HintCard, NextCard } from './components/Cards';
import { Icon } from './components/parts';
import { SearchScreen } from './components/SearchScreen';
import { AccesSheet, Disclaimer, FeatureCard, FilterSheet, InfoSheet, MenuSheet, Modal } from './components/Sheets';
import { partagesFeatures } from './partage/donnees';
import { PanneauPartage } from './partage/Panneau';
import { monAppareil, usePartages, useSession } from './partage/session';
import { useChantierPartage } from './partage/suivi';
import { posteFeatures } from './chaine/carte';
import { useCote } from './chaine/cote';
import { useSuiviPoste } from './chaine/lien';
import { posteDuJour, usePostes } from './chaine/poste';
import type { LocateState } from './components/state';
import { TargetSheet, type Origin, type TargetState } from './components/TargetSheet';
import { InstallBanner } from './components/Install';
import { OrientButton } from './components/OrientButton';
import { SignalementSheet, SignalementsSheet, SignalerSheet } from './components/Signalements';
import {
  signalementFeatures,
  type Lieu,
  type TypeId,
} from './lib/signalements';
import { accesFeature, accesFeatures, findAccesAt, type AccesSet } from './lib/acces';
import { useAcces } from './app/useAcces';
import { useSignalements } from './app/useSignalements';
import { useMiseEnPage } from './app/useMiseEnPage';
import { useTheme } from './app/useTheme';
import { setUpdateGate } from './lib/update';
import { setCourse, startCompass } from './lib/heading';
import { fmtLine, fmtPk } from './lib/format';
import { decodeGeom, parsePk, pkPres, pkRange, positionsAtPk } from './lib/pk';
import { REFUS_STOCKAGE } from './lib/collection';
import { creer } from './app/creation';
import { partageEnAttente } from './planning/partage';
import { cellsNear, dataUpdate, keepAround, loadCell, loadLine, loadManifest, OFFLINE_MESSAGE, type Manifest } from './lib/data';
import { distance, type LonLat } from './lib/geo';
import { acquire, follow, geoErrorMessage, type Acquisition, type Fix } from './lib/gps';
import { accesOnLine, aroundHere } from './lib/lineinfo';
import { PkFilter, type PkEstimate } from './lib/pkfilter';
import { keepScreenOn, type AwakeStatus } from './lib/wakelock';
import { DEFAULT_FILTERS, type FilterKey, type Filters } from './lib/layers';
import {
  awayFrom,
  cellsAround,
  coverage,
  matchInCells,
  pickFollowLine,
  pickLine,
  searchRadius,
  type Away,
  type LineCandidate,
} from './lib/locate';
import { loadPref, meFeatures, savePref } from './lib/me';
import { MapView, type FocusRequest } from './map/MapView';
import { PREVIEW } from './lib/env';
import type { Basemap } from './map/style';
import { chantierFeatures, emprise } from './asp/carte';
import { calculChantier, type Chantier } from './asp/chantier';
import type { Ctx, Here, Vue } from './asp/contexte';
import { Couche } from './asp/Couche';
import { aRegler, chantierDuJour } from './asp/etat';
import { definirActif, enregistrer as enregistrerChantier, useActif, useChantiers } from './asp/store';
import { avecAgentA, codesAgents, infoDeplacement, nouveauxProblemes } from './asp/dispositif';
import type { Resultat } from './asp/rules';
import type { LineDoc } from './lib/data';
import { BottomNav, type Onglet } from './components/BottomNav';
import { useAlerteDocuments } from './documents/stock';
import { entreprise, reviserVisible, useModules } from './access/entreprise';
import { useEnvoiDossiers } from './archive/envoi';
import { useActivite, ouvrirMission } from './asp/activite';
import { useRetour } from './lib/back';
import { useSauvegarde } from './sauvegarde/sauvegarde';
import { RecalageSheet } from './components/RecalageSheet';
import { useRecalPk } from './components/recalCarte';

type Panel = 'none' | 'filters' | 'info' | 'menu' | 'search' | 'autour' | 'acces' | 'signaler' | 'signalements' | 'partage' | 'recalage';

/** Dernière recherche de la voie la plus proche (pendant le suivi, refaite tous les 300 m). */
let awayCache: { at: LonLat; away: Away | null } | null = null;

/** Aucune ligne dans le rayon : voie la plus proche (jusqu'à 25 km), ou hors du réseau. */
async function farAway(m: Manifest, p: LonLat, known: Set<string>): Promise<Away | null> {
  if (awayCache && distance(awayCache.at, p) < 300) return awayCache.away;
  try {
    const cells = (await Promise.all(cellsNear(p, m.cellsPerDegree).map((k) => loadCell(k, known)))).filter((x) => x !== null);
    const away = awayFrom(cells, p, coverage(m.cells, m.cellsPerDegree));
    awayCache = { at: p, away };
    return away;
  } catch {
    // Sans réseau : on garde le message simple (« pas de ligne à moins de … m »).
    return null;
  }
}

/** ASP Rail : se repérer sur le réseau (ligne et PK) et préparer son dispositif d'annonce (chantiers, calculs, mémo). */
export default function App() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(() => ({ ...DEFAULT_FILTERS, ...loadPref<Partial<Filters>>('asp-filters', {}) }));
  const [basemap, setBasemap] = useState<Basemap>(() => loadPref<Basemap>('asp-basemap', 'plan'));
  const { theme, setTheme, night } = useTheme();
  const [ack, setAck] = useState(() => loadPref('asp-ack-v1', false));
  const [panel, setPanel] = useState<Panel>('none');
  const [autourTab, setAutourTab] = useState<AutourTab>('autour');
  const [loc, setLoc] = useState<LocateState>({ phase: 'idle' });
  const [typeFiltre, setTypeFiltre] = useState(() => loadPref<string>('asp-type-filtre', 'tout'));
  const [following, setFollowing] = useState(false);
  const [followPk, setFollowPk] = useState<PkEstimate | null>(null);
  /** Dernier sens de marche connu (on le garde pendant les arrêts). */
  const [followDir, setFollowDir] = useState<1 | -1 | 0>(0);
  const [followAt, setFollowAt] = useState<LonLat | null>(null);
  const [mapFree, setMapFree] = useState(false);
  /** Carte tournée dans la direction du téléphone (bouton boussole). */
  const [orient, setOrient] = useState(false);
  const [northSeq, setNorthSeq] = useState(0);
  // Fiche « Autour de toi » / « Prochain » réduite : le choix reste d'une ouverture à l'autre.
  const [cardFolded, setCardFolded] = useState(() => loadPref<boolean>('asp-fiche-reduite', false) === true);
  // Le message d'aide de la carte, fermé avec « ✕ » : il revient à la prochaine ouverture de l'appli.
  const [aideFermee, setAideFermee] = useState(false);
  const foldCard = (f: boolean) => {
    setCardFolded(f);
    savePref('asp-fiche-reduite', f);
  };
  /** Onglet ouvert (l'appli s'ouvre sur l'accueil) et écrans ouverts par-dessus. */
  const [tabChoisi, setTab] = useState<Onglet>('accueil');
  const modules = useModules();
  // Dossiers de fin de mission pas encore reçus par l'entreprise : ils partent dès qu'il y a du réseau.
  useEnvoiDossiers();
  // Sans mémo ni quiz pour l'entreprise, l'onglet « Réviser » n'existe pas.
  const tab: Onglet = tabChoisi === 'reviser' && !reviserVisible(modules) ? 'accueil' : tabChoisi;
  // PDF partagé depuis Gmail (Android) : l'appli s'ouvre sur « Mon planning », qui l'importe.
  const [pile, setPile] = useState<Vue[]>(() => (partageEnAttente() && (entreprise()?.modules.planning ?? true) ? [{ k: 'planning', partage: true }] : []));
  const actif = useActif();
  const actifCourant = useRef(actif);
  useEffect(() => {
    actifCourant.current = actif;
  });
  const chantiers = useChantiers();
  const [aspFC, setAspFC] = useState<FeatureCollection | null>(null);
  const [awake, setAwake] = useState<AwakeStatus | null>(null);
  const [me, setMe] = useState<FeatureCollection | null>(null);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  const [picked, setPicked] = useState<{ f: MapGeoJSONFeature; at: LonLat } | null>(null);
  const [target, setTarget] = useState<TargetState | null>(null);
  const [targetExpanded, setTargetExpanded] = useState(false);
  const { acces, importStatus, resnapAcces, importAcces, deleteSet, toggleSet } = useAcces(() => setFilters((f) => ({ ...f, acces: true })));
  const [toast, setToast] = useState<string | null>(null);
  /** Action « Annuler » proposée avec le message (déplacement d'un agent sur la carte). */
  const [annulerToast, setAnnulerToast] = useState<(() => void) | null>(null);
  /** Pendant qu'on déplace un agent du chantier sur la carte : son PK et sa distance aux points d'annonce. */
  const [glisseInfo, setGlisseInfo] = useState<string | null>(null);
  /** « Déplacer A1 » choisi dans sa fiche : le prochain toucher sur la carte le pose. */
  const [placer, setPlacer] = useState<{ id: string; code: string } | null>(null);
  const ligneChantier = useRef<LineDoc | null>(null);
  const glisse = useRef<{ c: Chantier; r: Resultat; avant: number | null; pk: number | null } | null>(null);
  /** Suivi : problème en cours (données de la zone indisponibles sans réseau…). */
  const [followIssue, setFollowIssue] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Peu de place entre le bandeau et la fiche du bas : boutons de la carte en ronds, sans texte.
  const { bottomZone, topZone, toolsCompact } = useMiseEnPage();

  const acquisition = useRef<Acquisition | null>(null);
  const stopFollow = useRef<(() => void) | null>(null);
  /** Numéro du suivi en cours : un calcul lancé par un suivi arrêté entre-temps est ignoré. */
  const followGen = useRef(0);
  const pkFilter = useRef(new PkFilter());
  /** Dernier endroit autour duquel les données ont été gardées sur le téléphone (et si c'est fini). */
  const kept = useRef<{ at: LonLat; time: number; ok: boolean } | null>(null);
  const followLine = useRef<string | null>(null);
  const releaseAwake = useRef<(() => void) | null>(null);
  const lastFix = useRef<{ fix: Fix; mode: 'gps' | 'manuel' | 'suivi'; forced?: string } | null>(null);

  useEffect(() => {
    let done = false;
    const load = () =>
      loadManifest().then(
        (m) => {
          if (done) return;
          done = true;
          setManifest(m);
          setDataError(null);
          if (dataUpdate.changed) showToast('Nouvelles données PK chargées.');
          void resnapAcces(m);
        },
        (e: Error) =>
          setDataError(
            e.message === OFFLINE_MESSAGE
              ? 'pas de réseau, et les données PK ne sont pas encore sur ce téléphone. Ouvre l’appli une première fois avec du réseau.'
              : e.message,
          ),
      );
    void load();
    // Réseau revenu : on réessaie.
    const retry = () => {
      if (!done) void load();
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => savePref('asp-filters', filters), [filters]);
  useEffect(() => savePref('asp-basemap', basemap), [basemap]);

  const focusOn = useCallback((center: LonLat, zoom?: number) => setFocus((f) => ({ center, zoom, seq: (f?.seq ?? 0) + 1 })), []);

  /** Rattache une position aux lignes proches et prépare l'affichage. */
  const analyse = useCallback(
    async (fix: Fix, mode: 'gps' | 'manuel' | 'suivi', forcedCode?: string, recenter = true, prefer?: string | null): Promise<LineCandidate | null> => {
      const m = manifest ?? (await loadManifest());
      if (!manifest) {
        setManifest(m);
        setDataError(null);
      }
      lastFix.current = { fix, mode, forced: forcedCode };
      const radius = searchRadius(fix.accuracy);
      const known = new Set(m.cells);
      const cells = (
        await Promise.all(cellsAround(fix.lonlat, radius, m.cellsPerDegree).map((k) => loadCell(k, known)))
      ).filter((c) => c !== null);
      const match = matchInCells(cells, fix.lonlat, radius);
      const chosen =
        (forcedCode && match.lines.find((l) => l.code === forcedCode)) ||
        (mode === 'suivi' ? pickFollowLine(match.lines, prefer, fix.accuracy) : pickLine(match.lines));
      const doc = chosen ? await loadLine(chosen.code).catch(() => null) : null;
      const away = chosen ? null : await farAway(m, fix.lonlat, known);
      setLoc({ phase: 'result', fix, mode, radius, match, chosen: chosen ?? null, doc, away });
      setMe(meFeatures(fix.lonlat, fix.accuracy, chosen?.point ?? null, mode !== 'manuel'));
      if (recenter) focusOn(fix.lonlat, mode === 'suivi' ? undefined : 17);
      // Données autour gardées sur le téléphone (une fois tous les 3 km, ou une minute après un échec) :
      // la suite marche sans réseau.
      const k = kept.current;
      if (!k || distance(k.at, fix.lonlat) > 3000 || (!k.ok && Date.now() - k.time > 60_000)) {
        const entry = { at: fix.lonlat, time: Date.now(), ok: false };
        kept.current = entry;
        const near = matchInCells(cells, fix.lonlat, 2500).lines.map((l) => l.code);
        setTimeout(() => {
          keepAround(fix.lonlat, near).then(
            (ok) => (entry.ok = ok),
            () => undefined,
          );
        }, 1500);
      }
      return chosen ?? null;
    },
    [manifest, focusOn],
  );

  const showToast = (text: string, annuler: (() => void) | null = null) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text);
    setAnnulerToast(() => annuler);
    // Le temps de lire : 4 s, plus pour les longues explications (jusqu'à 10 s). Un toucher la ferme. Un seul à la fois.
    toastTimer.current = setTimeout(() => setToast(null), Math.min(10_000, Math.max(4_000, text.length * 55)));
  };

  /** Mes signalements (gardés sur le téléphone) et celui ouvert. */
  const { signals, openSignal, setOpenSignal, sendSignal, newSignal, removeSignal } = useSignalements({
    onToast: (t) => showToast(t),
    onCree: () => {
      setFilters((f) => ({ ...f, signalements: true }));
      setPanel('none');
    },
  });

  // Le téléphone a refusé un enregistrement (stockage plein) : on le dit, au lieu de laisser croire que c'est gardé.
  const toastRefus = useRef(showToast);
  useEffect(() => {
    toastRefus.current = showToast;
  });
  useEffect(() => {
    const f = () => toastRefus.current('Le téléphone a refusé l’enregistrement : stockage plein ? Exporte puis supprime d’anciennes missions ou fiches.');
    window.addEventListener(REFUS_STOCKAGE, f);
    return () => window.removeEventListener(REFUS_STOCKAGE, f);
  }, []);

  const gpsBlocked = () =>
    showToast('Le GPS est bloqué dans cet aperçu. Cherche une gare, puis appuie longuement sur la carte à côté des voies : l’appli calcule le PK de ce point.');

  const locate = () => {
    if (PREVIEW) return gpsBlocked();
    startCompass();
    stopFollowing();
    setPicked(null);
    setTarget(null);
    setLoc({ phase: 'acquiring', fix: null, elapsed: 0 });
    const acq = acquire((fix, elapsed) => {
      setLoc({ phase: 'acquiring', fix, elapsed });
      setMe(meFeatures(fix.lonlat, fix.accuracy, null));
    });
    acquisition.current = acq;
    acq.promise
      .then((fix) => {
        // Le réseau peut être lent : on dit que le PK est en calcul.
        setLoc({ phase: 'acquiring', fix, elapsed: 0, computing: true });
        return analyse(fix, 'gps');
      })
      .catch((e) => setLoc({ phase: 'error', message: geoErrorMessage(e) }))
      .finally(() => {
        acquisition.current = null;
      });
  };

  const analyseRef = useRef(analyse);
  analyseRef.current = analyse;

  const stopFollowing = () => {
    followGen.current++;
    stopFollow.current?.();
    stopFollow.current = null;
    setFollowIssue(null);
    releaseAwake.current?.();
    releaseAwake.current = null;
    followLine.current = null;
    setFollowing(false);
    setFollowPk(null);
    setFollowDir(0);
    setFollowAt(null);
    setMapFree(false);
    setAwake(null);
  };

  /**
   * Suivi en direct : chaque position GPS est rattachée à la ligne en cours, le PK est lissé
   * puis affiché au mètre. La carte reste libre ; elle ne bouge que si le point va sortir de l'écran.
   */
  const startFollowing = () => {
    if (PREVIEW) return gpsBlocked();
    if (!('geolocation' in navigator)) return showToast('Ce téléphone ne donne pas accès au GPS.');
    startCompass();
    acquisition.current?.cancel();
    stopFollowing();
    setFollowing(true);
    setPicked(null);
    pkFilter.current.reset();
    followLine.current = loc.phase === 'result' ? (loc.chosen?.code ?? null) : null;
    if (lastFix.current) focusOn(lastFix.current.fix.lonlat);
    releaseAwake.current = keepScreenOn(setAwake);
    const gen = followGen.current;
    const alive = () => gen === followGen.current;
    // Les positions arrivent parfois plus vite que le calcul : on traite toujours la plus récente.
    let pending: Fix | null = null;
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      try {
        while (pending && alive()) {
          const fix: Fix = pending;
          pending = null;
          try {
            const chosen = await analyseRef.current(fix, 'suivi', lastFix.current?.forced, false, followLine.current);
            if (!alive()) break;
            followLine.current = chosen?.code ?? null;
            const est = chosen ? pkFilter.current.update(chosen.code, chosen.pk, fix.accuracy, fix.time) : null;
            setFollowPk(est);
            if (est && est.dir !== 0) setFollowDir(est.dir);
            setFollowIssue(null);
          } catch (e) {
            // Zone pas encore sur le téléphone et pas de réseau : on montre la position, le PK attend.
            if (!alive()) break;
            setFollowIssue(e instanceof Error ? e.message : 'Données indisponibles ici.');
            setMe(meFeatures(fix.lonlat, fix.accuracy, null));
          }
          setFollowAt(fix.lonlat);
        }
      } finally {
        running = false;
      }
    };
    stopFollow.current = follow(
      (fix) => {
        if (!alive()) return;
        setCourse(fix.course, fix.speed);
        pending = fix;
        void run();
      },
      (e) => {
        // Tunnel, tranchée : le GPS se tait un moment, le suivi continue. Seul un refus l'arrête.
        if (e.code === e.PERMISSION_DENIED) {
          setLoc({ phase: 'error', message: geoErrorMessage(e) });
          stopFollowing();
        }
      },
    );
  };

  const recenter = () => {
    setMapFree(false);
    const at = followAt ?? lastFix.current?.fix.lonlat;
    if (at) focusOn(at);
  };

  const placeHere = (at: LonLat) => {
    stopFollowing();
    setPicked(null);
    setTarget(null);
    const now = Date.now();
    analyse({ lonlat: at, accuracy: 5, samples: 1, time: now, received: now }, 'manuel').catch((e: Error) =>
      setLoc({ phase: 'error', message: e.message }),
    );
  };

  const closeLocate = () => {
    acquisition.current?.cancel();
    stopFollowing();
    setLoc({ phase: 'idle' });
    setMe(null);
    lastFix.current = null;
  };

  const toggleFilter = (k: FilterKey) => setFilters((f) => ({ ...f, [k]: !f[k] }));

  /** Va voir un élément sur la carte (pendant le suivi, la carte devient libre jusqu'à « Recentrer »). */
  const showOnMap = (at: LonLat, zoom = 17) => {
    setPanel('none');
    if (following) setMapFree(true);
    focusOn(at, zoom);
  };

  /** « Aller au PK » : position du PK sur la ligne, distance depuis ma position, accès proches. */
  const goToPk = async (code: string, input: number | string) => {
    const pk = typeof input === 'number' ? input : parsePk(input);
    if (pk === null) return showToast('PK non reconnu : écris par exemple 45,2 ou 45+200.');
    try {
      const doc = await loadLine(code);
      const positions = positionsAtPk(doc, pk);
      if (!positions.length) {
        const [lo, hi] = pkRange(doc);
        return showToast(`Le PK ${fmtPk(pk)} n’est pas sur la ligne ${fmtLine(code)} (PK ${fmtPk(lo)} à ${fmtPk(hi)}).`);
      }
      setPicked(null);
      setPanel('none');
      setTargetExpanded(false);
      setTarget({ code, pk, doc, positions, idx: 0, dest: { name: `PK ${fmtPk(pk)}`, lonlat: positions[0].lonlat } });
      focusOn(positions[0].lonlat, 15);
    } catch {
      showToast('Ligne indisponible pour le moment (pas de réseau ?).');
    }
  };

  /** Une ligne cherchée par son numéro : on la montre en entier. */
  const showLine = async (code: string) => {
    try {
      const doc = await loadLine(code);
      let w = Infinity;
      let s = Infinity;
      let e = -Infinity;
      let n = -Infinity;
      for (const t of doc.troncons) {
        for (const [lon, lat] of t.g ? decodeGeom(t.g) : []) {
          w = Math.min(w, lon);
          e = Math.max(e, lon);
          s = Math.min(s, lat);
          n = Math.max(n, lat);
        }
      }
      if (!Number.isFinite(w)) return showToast(`Tracé de la ligne ${fmtLine(code)} indisponible.`);
      setPanel('none');
      if (following) setMapFree(true);
      setFocus((f) => ({ center: [(w + e) / 2, (s + n) / 2], bounds: [[w, s], [e, n]], seq: (f?.seq ?? 0) + 1 }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ligne indisponible.');
    }
  };

  const recalPk = useRecalPk();
  /** Après un recalage ajouté ou supprimé : le PK de la dernière position est recalculé. */
  const recalculerPk = (code: string) => {
    pkFilter.current.reset();
    const l = lastFix.current;
    if (l) analyse(l.fix, l.mode, l.forced ?? code, false, code).catch((e: Error) => showToast(e.message));
  };
  const res = loc.phase === 'result' ? loc : null;
  const chosen = res?.chosen ?? null;
  const chosenCode = chosen?.code ?? null;
  const herePk = chosen ? (following && followPk ? followPk.pk : chosen.pk) : null;
  /** Listes d'accès activées : les seules affichées sur la carte, dans les recherches et autour du PK. */
  const accesOn = useMemo(() => acces.filter((s) => !s.hidden), [acces]);
  const accesHere = useMemo(() => (chosenCode ? accesOnLine(accesOn, chosenCode) : []), [accesOn, chosenCode]);
  const resDoc = res?.doc ?? null;
  const around = useMemo(
    () => (resDoc && herePk !== null ? aroundHere(resDoc, herePk, filters, typeFiltre, accesHere) : null),
    [resDoc, herePk, filters, typeFiltre, accesHere],
  );

  const origin: Origin | null = res && chosen ? { code: chosen.code, pk: chosen.pk, lonlat: res.fix.lonlat } : null;

  /** Où l'on est, pour un signalement : ligne, PK (celui du suivi s'il tourne), voie la plus proche. */
  const lieu: Lieu | null = res
    ? {
        lonlat: res.fix.lonlat,
        accuracy: res.fix.accuracy,
        manuel: res.mode === 'manuel',
        code: chosen?.code,
        pk: chosen ? Math.round((herePk ?? chosen.pk) * 1000) / 1000 : undefined,
        ligne: (chosen && manifest?.lines[chosen.code]?.n) || undefined,
        voie: chosen ? res.match.tracks.find((t) => t.code === chosen.code && t.name)?.name : undefined,
      }
    : null;
  const signalFC = useMemo(() => signalementFeatures(signals), [signals]);

  const [signalerType, setSignalerType] = useState<TypeId | undefined>();
  const openSignaler = (type?: TypeId) => {
    setSignalerType(type);
    setPanel('signaler');
    if (loc.phase === 'idle' || loc.phase === 'error') locate();
  };

  const targetFC = useMemo<FeatureCollection | null>(() => {
    if (!target) return null;
    const at = target.positions[target.idx].lonlat;
    return {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { label: `PK ${fmtPk(target.pk)}`, n: `PK ${fmtPk(target.pk)}`, c: target.code }, geometry: { type: 'Point', coordinates: at } }],
    };
  }, [target]);
  const accesFC = useMemo(() => accesFeatures(acces), [acces]);
  // Chantier partagé : lecture et envoi tant que l'appli est ouverte ; ce que partagent les autres, sur la carte.
  useChantierPartage(true);
  const sessionPartage = useSession();
  const { partages } = usePartages();
  const partageFC = useMemo(() => (sessionPartage ? partagesFeatures(partages, monAppareil()) : null), [sessionPartage, partages]);

  // Agent de la chaîne d'annonce : son poste (et ce qu'il doit voir) sur la carte, à la place du chantier de l'ASP.
  const activiteCarte = useActivite();
  const coteAnnonce = useCote();
  const postes = usePostes();
  const posteCarte = activiteCarte === 'asp' && coteAnnonce === 'chaine' ? posteDuJour(postes) : null;
  useSuiviPoste(showToast);
  // Missions en cours copiées sur le serveur jusqu'à leur clôture (téléphone perdu ou cassé).
  useSauvegarde();
  useEffect(() => {
    if (!posteCarte) return;
    let cancel = false;
    // Sans ligne : rien à dessiner.
    (posteCarte.ligne ? loadLine(posteCarte.ligne) : Promise.reject(new Error('sans ligne'))).then(
      (doc) => !cancel && setAspFC(posteFeatures(posteCarte, doc)),
      () => !cancel && setAspFC(null),
    );
    return () => {
      cancel = true;
    };
  }, [posteCarte]);

  // Chantier affiché sur la carte : zone de travail, points d'annonce et agents, recalculés à chaque modification.
  useEffect(() => {
    if (posteCarte) return;
    if (!actif || !actif.ligne) {
      setAspFC(null);
      return;
    }
    let cancel = false;
    loadLine(actif.ligne).then(
      (doc) => {
        if (cancel) return;
        ligneChantier.current = doc;
        setAspFC(chantierFeatures(actif, doc, calculChantier(actif)));
      },
      () => !cancel && setAspFC(null),
    );
    return () => {
      cancel = true;
    };
  }, [actif, posteCarte]);

  /** Montre un chantier sur la carte : zone, points d'annonce et dispositif, cadrés à l'écran. */
  const showChantier = async (c: Chantier) => {
    definirActif(c.id);
    setFilters((f) => (f.chantier ? f : { ...f, chantier: true }));
    setPanel('none');
    setPicked(null);
    setTarget(null);
    if (!c.ligne) return showToast('Indique la ligne du chantier pour le voir sur la carte.');
    try {
      const doc = await loadLine(c.ligne);
      ligneChantier.current = doc;
      const fc = chantierFeatures(c, doc, calculChantier(c));
      setAspFC(fc);
      const box = emprise(fc);
      if (!box) return showToast('Zone introuvable sur la ligne : vérifie les PK du chantier.');
      // Les trois premières fois : comment déplacer un agent.
      const vus = loadPref<number>('asp-astuce-glisser', 0);
      if (vus < 3 && c.agents.some((a) => a.pk !== null)) {
        savePref('asp-astuce-glisser', vus + 1);
        showToast('Astuce : appui long sur un agent (A1, R1…), puis glisse-le le long de la voie : son PK suit. Ou touche-le, puis « Déplacer ».');
      }
      if (following) setMapFree(true);
      setFocus((f) => ({ center: [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2], bounds: box, seq: (f?.seq ?? 0) + 1 }));
    } catch {
      showToast('Ligne indisponible pour le moment (pas de réseau ?).');
    }
  };

  /** Va sur la carte (les écrans ouverts par-dessus se ferment). */
  const toMap = () => {
    setPile([]);
    setTab('carte');
  };
  const ouvrirCreation = (quoi: 'chantier' | 'pn' | 'lam' | 'rso') => {
    // Créer, c'est aussi entrer dans la mission : on y revient en fermant l'écran de création.
    ouvrirMission(quoi === 'chantier' ? 'asp' : quoi);
    const r = creer(quoi);
    setPile((s) => [...s, r.vue]);
    if (r.prerempli) showToast(`Prérempli depuis ton planning ETF : ${r.prerempli}. Modifie si besoin.`);
  };
  const nouveau = () => ouvrirCreation('chantier');
  const nouvelleMissionLam = () => ouvrirCreation('lam');
  const nouvelleMissionPn = () => ouvrirCreation('pn');
  const nouvelleMissionRso = () => ouvrirCreation('rso');
  const activite = useActivite();

  const showSet = (set: AccesSet) => {
    if (!set.items.length) return;
    const lon = set.items.reduce((a, x) => a + x.lonlat[0], 0) / set.items.length;
    const lat = set.items.reduce((a, x) => a + x.lonlat[1], 0) / set.items.length;
    setPanel('none');
    focusOn([lon, lat], 11);
  };

  /** Un de mes accès trouvé dans la recherche : on le montre sur la carte avec sa fiche. */
  const openAcces = (at: LonLat) => {
    const hit = findAccesAt(acces, at);
    // Accès d'une liste désactivée (vu dans « Mes accès ») : on réactive sa liste pour qu'il apparaisse.
    if (hit?.set.hidden) toggleSet(hit.set.id);
    setPanel('none');
    setFilters((f) => (f.acces ? f : { ...f, acces: true }));
    if (hit) setPicked({ f: { ...accesFeature(hit.a, hit.set.name), layer: { id: 'u-acces' } } as unknown as MapGeoJSONFeature, at });
    if (following) setMapFree(true);
    focusOn(at, 17);
  };

  const openAutour = (tab: AutourTab) => {
    setAutourTab(tab);
    setPanel('autour');
  };

  // Nouvelle version de l'appli : rechargement seulement au repos (jamais pendant un suivi ou un repérage).
  const updateBusy = following || loc.phase === 'acquiring' || !!importStatus?.busy;
  const updateIdle = panel === 'none' && !pile.length && !target && !picked && (loc.phase === 'idle' || loc.phase === 'error');
  useEffect(() => setUpdateGate({ busy: updateBusy, idle: updateIdle }), [updateBusy, updateIdle]);

  const here = useMemo<Here | null>(
    () =>
      chosen && herePk !== null && res
        ? { code: chosen.code, pk: herePk, ligneNom: manifest?.lines[chosen.code]?.n ?? null, at: res.fix.time, manuel: res.mode === 'manuel' }
        : null,
    [chosen, herePk, manifest, res],
  );
  const ctx: Ctx = {
    manifest,
    here,
    locating: loc.phase === 'acquiring',
    locError: loc.phase === 'error' ? loc.message : null,
    onLocate: locate,
    onToast: showToast,
    onGoPk: (code, pk) => {
      toMap();
      void goToPk(code, pk);
    },
    onShowMap: (c) => {
      toMap();
      void showChantier(c);
    },
    onVoirPoint: (at) => {
      setPanel('none');
      toMap();
      focusOn(at, 15);
    },
    open: (v) => setPile((s) => [...s, v]),
    back: () => setPile((s) => s.slice(0, -1)),
    replace: (v) => setPile((s) => [...s.slice(0, -1), v]),
  };
  // Bouton retour du téléphone : ferme la fenêtre ouverte, sinon revient à l'accueil.
  useRetour(tab !== 'accueil', () => setTab('accueil'));
  useRetour(panel !== 'none', () => setPanel('none'));
  useRetour(!!openSignal, () => setOpenSignal(null));
  const showNav = !pile.length && !following;
  const mapShown = tab === 'carte' && !pile.length;
  const jour = chantierDuJour(chantiers, actif);
  const jourARegler = jour ? aRegler(jour, calculChantier(jour)).length > 0 : false;
  // Documents : à lire, périmés, à renouveler (relus toutes les 5 minutes) → point sur l'onglet.
  const alerteDocs = useAlerteDocuments().texte;

  // Le bandeau du haut, et la fiche du bas selon la situation.
  const bannerShown = following || loc.phase === 'acquiring' || loc.phase === 'result';
  const bannerHasMenu = bannerShown && !following;
  let card: ReactNode = null;
  if (picked && loc.phase !== 'acquiring') {
    card = (
      <FeatureCard
        feature={picked.f}
        at={picked.at}
        manifest={manifest}
        onPlaceHere={placeHere}
        onClose={() => setPicked(null)}
        onChantier={
          typeof picked.f.properties?.poste === 'string'
            ? () => setPile([{ k: 'poste', id: picked.f.properties.poste as string }])
            : picked.f.layer.id.startsWith('u-asp') && actif
              ? () => setPile([{ k: 'fiche', id: actif.id }])
              : undefined
        }
        onDeplacer={
          /^u-asp-agent/.test(picked.f.layer.id) && typeof picked.f.properties?.aid === 'string' && actif
            ? () => {
                const id = picked.f.properties.aid as string;
                setPicked(null);
                setPlacer({ id, code: codesAgents(actif.agents).get(id) ?? 'l’agent' });
              }
            : undefined
        }
      />
    );
  } else if (target) {
    card = (
      <TargetSheet
        target={target}
        origin={origin}
        acces={accesOn}
        filters={filters}
        expanded={targetExpanded}
        onToggleExpand={() => setTargetExpanded((e) => !e)}
        onPosition={(idx) => setTarget((t) => t && { ...t, idx, dest: { name: `PK ${fmtPk(t.pk)}`, lonlat: t.positions[idx].lonlat } })}
        onDest={(dest) => setTarget((t) => t && { ...t, dest })}
        onFocus={(at) => focusOn(at, 16)}
        onClose={() => setTarget(null)}
      />
    );
  } else if (loc.phase === 'error') {
    card = <ErrorCard message={loc.message} onClose={closeLocate} />;
  } else if (around && following) {
    card = (
      <NextCard around={around} dir={followDir} onFocus={(at) => showOnMap(at)} onAll={() => openAutour('autour')} folded={cardFolded} onFold={foldCard} />
    );
  } else if (around) {
    card = <AroundCard around={around} onFocus={(at) => showOnMap(at)} onAll={() => openAutour('autour')} folded={cardFolded} onFold={foldCard} />;
  } else if (loc.phase === 'idle' && !following && !aideFermee) {
    card = (
      <HintCard
        onClose={() => setAideFermee(true)}
        text={
          PREVIEW
            ? 'Aperçu sans GPS : appui long sur la carte, près des voies = me placer ici.'
            : 'Appuie sur « Me repérer » pour voir ta ligne et ton PK, ou fais un appui long sur la carte près des voies.'
        }
      />
    );
  }

  /**
   * Agent du chantier déplacé à la main sur la carte : posé sur la voie du chantier, son PK suit ; au relâcher, il est
   * enregistré (avec « Annuler ») et ce qui devient à régler est signalé.
   */
  // L'agent à placer n'existe plus (autre chantier, agent retiré) : le mode s'arrête de lui-même.
  const placerVu = placer && actif?.agents.some((a) => a.id === placer.id) ? placer : null;

  const agentDeplace = (id: string, at: LonLat, phase: 'debut' | 'move' | 'fin' | 'annule'): LonLat | null => {
    const doc = ligneChantier.current;
    // Le chantier tel qu'il était avant de prendre l'agent (son trait revient avec lui).
    const remettre = () => {
      const g0 = glisse.current;
      glisse.current = null;
      setGlisseInfo(null);
      if (g0 && doc) setAspFC(chantierFeatures(g0.c, doc, g0.r));
    };
    if (phase === 'annule') {
      // Deux doigts : on zoome, l'agent reste où il était (le mode « placer » continue).
      remettre();
      return null;
    }
    if (phase === 'fin') setPlacer(null);
    if (!actif || !doc || doc.code !== actif.ligne) return null;
    if (phase === 'debut') glisse.current = { c: actif, r: calculChantier(actif), avant: actif.agents.find((a) => a.id === id)?.pk ?? null, pk: null };
    const g = glisse.current;
    if (!g) return null;
    const p = pkPres(doc, at);
    if (!p) {
      if (phase === 'fin') remettre();
      return null;
    }
    const pk = Math.round(p.pk * 1000) / 1000;
    if (phase !== 'fin') {
      setGlisseInfo(infoDeplacement(g.c, g.r, id, pk));
      // Son trait jusqu'au point d'annonce suit, et sa distance avec.
      if (g.pk !== pk) setAspFC(chantierFeatures(avecAgentA(g.c, id, pk), doc, g.r));
      g.pk = pk;
      return p.point;
    }
    g.pk = pk;
    setGlisseInfo(null);
    glisse.current = null;
    if (g.avant !== null && Math.abs(g.avant - pk) < 0.0005) return p.point;
    const apres = avecAgentA(g.c, id, pk);
    enregistrerChantier(apres);
    const code = codesAgents(g.c.agents).get(id) ?? 'Agent';
    const soucis = nouveauxProblemes(g.c, apres, g.r);
    showToast(
      `${code} déplacé au PK ${fmtPk(pk)}${g.avant !== null ? ` (avant : ${fmtPk(g.avant)})` : ''}.${soucis.length ? ` À vérifier : ${soucis.join(' ')}` : ''}`,
      () => {
        const ici = actifCourant.current;
        if (ici && ici.id === g.c.id) enregistrerChantier(avecAgentA(ici, id, g.avant ?? pk));
        setToast(null);
      },
    );
    return p.point;
  };

  return (
    <div className={`app ${showNav ? 'has-nav' : ''}`}>
      <MapView
        basemap={basemap}
        night={night}
        filters={filters}
        me={me}
        target={targetFC}
        acces={accesFC}
        focus={focus}
        keepInView={following && !mapFree ? followAt : null}
        orient={orient && !!me}
        northSeq={northSeq}
        onUserRotate={() => setOrient(false)}
        signal={signalFC}
        asp={aspFC}
        partage={partageFC}
        recal={recalPk}
        onUserMove={() => {
          if (stopFollow.current) setMapFree(true);
        }}
        onFeature={(f, at) => {
          if (f.layer.id === 'u-signal') {
            const s = signals.find((x) => x.id === f.properties?.id);
            if (s) return setOpenSignal(s);
          }
          setPicked({ f, at });
        }}
        onLongPress={(at) => placeHere(at)}
        onMapTap={() => setPicked(null)}
        onAgentDrag={agentDeplace}
        placerAgent={placerVu?.id ?? null}
      />

      <div ref={topZone} className={`top-zone ${bannerShown ? 'has-banner' : ''}${toolsCompact ? ' compact' : ''}`}>
        <Banner
          state={loc}
          manifest={manifest}
          following={following}
          followPk={followPk}
          followIssue={followIssue}
          awake={awake}
          onMenu={() => setPanel('menu')}
          onDetails={() => openAutour('ligne')}
          onUseFix={() => acquisition.current?.cancel()}
        />
        {dataError && <div className="toast error">Données indisponibles : {dataError}</div>}
        {glisseInfo && mapShown && (
          <div className="toast glisse" role="status" aria-live="polite">
            {glisseInfo}
          </div>
        )}
        {placerVu && !glisseInfo && mapShown && (
          <div className="toast glisse" role="status">
            Touche la voie là où tu veux {placerVu.code}, ou glisse le doigt : il suit. Deux doigts pour zoomer.
            <button className="toast-action" onClick={() => setPlacer(null)}>
              Annuler
            </button>
          </div>
        )}
        {toast && mapShown && !glisseInfo && !placerVu && (
          <div className="toast" role="status" onClick={() => setToast(null)}>
            {toast}
            {annulerToast && (
              <button
                className="toast-action"
                onClick={(e) => {
                  e.stopPropagation();
                  annulerToast();
                }}
              >
                Annuler
              </button>
            )}
          </div>
        )}
        <div className="tools-row">
          {me ? (
            <OrientButton orient={orient} onToggle={setOrient} onResetNorth={() => setNorthSeq((n) => n + 1)} onMessage={showToast} />
          ) : (
            <span />
          )}
        <div className="map-tools">
          {!bannerHasMenu && (
            <button className="tool-btn round" onClick={() => setPanel('menu')} aria-label="Menu : affichage jour ou nuit, installer, à propos">
              <Icon name="dots" size={22} />
            </button>
          )}
          <button className="tool-btn" onClick={() => setPanel('filters')} aria-label="Couches et fond de carte">
            <Icon name="layers" />
            <span>Couches</span>
          </button>
          <button className="tool-btn" onClick={() => setPanel('acces')} aria-label="Mes accès : afficher, chercher, importer">
            <Icon name="door" />
            <span>Accès</span>
          </button>
        </div>
        </div>
      </div>

      <div className="bottom-zone" ref={bottomZone}>
        {card}
        <ActionBar
          following={following}
          acquiring={loc.phase === 'acquiring'}
          mapFree={mapFree}
          onSearch={() => setPanel('search')}
          onFollow={startFollowing}
          onLocate={locate}
          onRecenter={recenter}
          onStop={stopFollowing}
        />
      </div>

      <Couche
        tab={tab}
        pile={pile}
        ctx={ctx}
        onNew={nouveau}
        onNewMission={nouvelleMissionPn}
        onNewMissionLam={nouvelleMissionLam}
        onNewMissionRso={nouvelleMissionRso}
        onMenu={() => setPanel('menu')}
        onWhere={() => {
          toMap();
          if (loc.phase !== 'acquiring') locate();
        }}
        onTab={setTab}
      />
      {showNav && (
        <BottomNav tab={tab} onTab={setTab} alerte={activite === 'asp' && jourARegler} alerteDocs={alerteDocs} activite={activite} sansReviser={!reviserVisible(modules)} />
      )}

      {panel === 'search' && (
        <SearchScreen
          manifest={manifest}
          currentLine={chosenCode}
          acces={accesOn}
          onGo={(at, zoom) => showOnMap(at, zoom)}
          onLine={(code) => void showLine(code)}
          onPk={(code, pk) => void goToPk(code, pk)}
          onAcces={openAcces}
          onClose={() => setPanel('none')}
        />
      )}
      {panel === 'autour' && res && herePk !== null && (
        <AutourScreen
          state={res}
          pk={herePk}
          manifest={manifest}
          filters={filters}
          acces={accesOn}
          typeFiltre={typeFiltre}
          onTypeFiltre={(k) => {
            setTypeFiltre(k);
            savePref('asp-type-filtre', k);
          }}
          tab={autourTab}
          onTab={setAutourTab}
          onFocus={(at) => showOnMap(at)}
          onChoose={(code) => {
            if (lastFix.current) analyse(lastFix.current.fix, lastFix.current.mode, code, false).catch((e: Error) => showToast(e.message));
          }}
          onGoPk={(code, text) => void goToPk(code, text)}
          onSignalerErreur={() => openSignaler('appli')}
          onRecaler={() => setPanel('recalage')}
          onClose={() => setPanel('none')}
        />
      )}
      {panel === 'recalage' && res && chosen && herePk !== null && (
        <RecalageSheet
          code={chosen.code}
          pkAppli={chosen.pkAppli ?? chosen.pk}
          pkAffiche={herePk}
          precision={res.fix.accuracy}
          lonlat={res.fix.lonlat}
          points={res.doc?.points ?? null}
          manuel={res.mode === 'manuel'}
          onFait={(texte) => {
            setPanel('none');
            showToast(texte);
            recalculerPk(chosen.code);
          }}
          onSupprime={() => recalculerPk(chosen.code)}
          onClose={() => setPanel('autour')}
        />
      )}
      {panel === 'filters' && (
        <FilterSheet
          filters={filters}
          basemap={basemap}
          onToggle={toggleFilter}
          onBasemap={setBasemap}
          onOpenAcces={() => setPanel('acces')}
          onClose={() => setPanel('none')}
        />
      )}
      {panel === 'acces' && (
        <AccesSheet
          sets={acces}
          shown={filters.acces}
          onToggleShown={() => toggleFilter('acces')}
          status={importStatus}
          onImport={(src) => void importAcces(src)}
          onDeleteSet={deleteSet}
          onShowSet={showSet}
          onToggleSet={toggleSet}
          onPick={openAcces}
          onClose={() => setPanel('none')}
        />
      )}
      {panel === 'partage' && (
        <Modal title="Chantier partagé" onClose={() => setPanel('none')}>
          {activite === 'rso' ? (
            <p className="ds-hint">La mission RSO ne se partage pas encore sur un chantier partagé. Choisis une autre mission pour rejoindre ou partager.</p>
          ) : (
            <PanneauPartage ctx={ctx} activite={activite} onVoir={ctx.onVoirPoint} />
          )}
        </Modal>
      )}
      {panel === 'menu' && (
        <MenuSheet
          theme={theme}
          onTheme={setTheme}
          located={loc.phase === 'result'}
          onClear={() => {
            closeLocate();
            setPanel('none');
          }}
          onInfo={() => setPanel('info')}
          onPartage={() => setPanel('partage')}
          partage={sessionPartage?.nom ?? null}
          signalements={signals.length}
          onSignalements={() => {
            setTab('carte');
            setPanel('signalements');
          }}
          onSignaler={() => {
            setTab('carte');
            openSignaler();
          }}
onToast={showToast}
                    onSignalerErreur={() => {
            setTab('carte');
            openSignaler('appli');
          }}
          onClose={() => setPanel('none')}
        />
      )}
      {panel === 'signaler' && (
        <SignalerSheet
          lieu={lieu}
          typeInitial={signalerType}
          version={`Appli du ${new Date(__BUILD__).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · données PK du ${manifest ? new Date(`${manifest.version.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR') : 'inconnu'}`}
          locating={loc.phase === 'acquiring'}
          onLocate={locate}
          onSave={newSignal}
          onClose={() => setPanel('none')}
        />
      )}
      {panel === 'signalements' && (
        <SignalementsSheet
          list={signals}
          onOpen={(s) => {
            setPanel('none');
            setOpenSignal(s);
          }}
          onNew={() => openSignaler()}
          onClose={() => setPanel('none')}
        />
      )}
      {openSignal && (
        <SignalementSheet
          s={openSignal}
          onSend={() => sendSignal(openSignal)}
          onShow={() => {
            showOnMap(openSignal.lonlat, 17);
            setOpenSignal(null);
          }}
          onDelete={() => {
            if (!window.confirm('Supprimer ce signalement du téléphone ? Les photos seront effacées.')) return;
            const id = openSignal.id;
            removeSignal(id);
            setOpenSignal(null);
          }}
          onClose={() => setOpenSignal(null)}
        />
      )}
      {panel === 'info' && <InfoSheet manifest={manifest} onClose={() => setPanel('none')} />}
      {ack && !PREVIEW && panel === 'none' && !following && !pile.length && (tab === 'carte' || tab === 'accueil') && (
        <div className={tab === 'accueil' ? 'ib-home' : ''}>
          <InstallBanner />
        </div>
      )}
      {toast && !mapShown && (
        <div className="ds-snack" role="status" onClick={() => setToast(null)}>
          {toast}
        </div>
      )}
      {!ack && (
        <Disclaimer
          onAccept={() => {
            savePref('asp-ack-v1', true);
            setAck(true);
          }}
        />
      )}
    </div>
  );
}
