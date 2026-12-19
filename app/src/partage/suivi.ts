/**
 * Le chantier partagé tourne tout seul tant que l'appli est ouverte : lecture de ce que partagent les autres
 * toutes les 30 secondes (et au retour sur l'appli), et envoi de ce que ce téléphone partage dès qu'il change
 * (au moins toutes les 2 minutes, pour dire « toujours là »). Un lien « #chantier=K7P-3QX » fait rejoindre la session.
 * La présence de l'agent (sa mission du jour et son état, sans position GPS) part d'office, au même rythme.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useActivite } from '../asp/activite';
import { calculChantier } from '../asp/chantier';
import { chantierDuJour, today } from '../asp/etat';
import { useActif, useChantiers } from '../asp/store';
import { missionLamDuJour, useMissionsLam } from '../lam/mission';
import { loadLine } from '../lib/data';
import { nomAgent } from '../lib/signature';
import { missionDuJour, useMissions } from '../pn/mission';
import { posteDuJour, posteParId, usePostes } from '../chaine/poste';
import { donneesChantier, donneesLam, donneesPn, donneesPoste, type Donnees } from './donnees';
import { choisirPresence, duJour, type Candidate } from './presence';
import { envoyer, envoyerPresence, magasin, monIdentite, RAISON_TEXTE, rafraichir, rejoindre, sessionFromHash, useMonPartage, useSession, type Presence } from './session';

const LECTURE_MS = 30_000;
const RAPPEL_MS = 120_000;

/** Dernier envoi de ce que partage ce téléphone. */
const envoiStore = magasin<{ t: number | null; erreur: string | null }>(() => ({ t: null, erreur: null }));
export const useEnvoi = () => useSyncExternalStore(envoiStore.abonner, envoiStore.get);

/** Ce que partage ce téléphone, construit depuis le chantier ou la mission choisi (null s'il n'existe plus). */
function useMesDonnees(): (() => Promise<Donnees | null>) | null {
  const moi = useMonPartage();
  const chantiers = useChantiers();
  const missions = useMissions();
  const lams = useMissionsLam();
  const postes = usePostes();
  return useMemo(() => construireMes(moi, chantiers, missions, lams, postes), [moi, chantiers, missions, lams, postes]);
}

function construireMes(
  moi: ReturnType<typeof useMonPartage>,
  chantiers: ReturnType<typeof useChantiers>,
  missions: ReturnType<typeof useMissions>,
  lams: ReturnType<typeof useMissionsLam>,
  postes: ReturnType<typeof usePostes>,
): (() => Promise<Donnees | null>) | null {
  if (!moi?.actif) return null;
  if (moi.activite === 'chaine') {
    const p = postes.find((x) => x.id === moi.id) ?? posteParId(moi.id);
    if (!p) return null;
    return async () => donneesPoste(p, p.ligne ? await loadLine(p.ligne).catch(() => null) : null);
  }
  if (moi.activite === 'asp') {
    const c = chantiers.find((x) => x.id === moi.id);
    if (!c) return null;
    return async () => donneesChantier(c, calculChantier(c), c.ligne ? await loadLine(c.ligne).catch(() => null) : null);
  }
  if (moi.activite === 'pn') {
    const m = missions.find((x) => x.id === moi.id);
    if (!m) return null;
    return async () => donneesPn(m, m.pn.ligne ? await loadLine(m.pn.ligne).catch(() => null) : null);
  }
  const m = lams.find((x) => x.id === moi.id);
  if (!m) return null;
  return async () => donneesLam(m, m.lieu.ligne ? await loadLine(m.lieu.ligne).catch(() => null) : null);
}

/** Présence de ce téléphone : sa mission du jour (ou celle qu'il partage) et son état, sans carte. Rend une fonction :
 *  « du jour » dépend de l'heure, lue au moment de l'envoi. */
function useMaPresence(): () => Presence {
  const moi = useMonPartage();
  const chantiers = useChantiers();
  const actif = useActif();
  const missions = useMissions();
  const lams = useMissionsLam();
  const postes = usePostes();
  const activite = useActivite();
  return useMemo(() => () => {
    const now = Date.now();
    const auj = today();
    const cands: Candidate[] = [];
    const poste = posteDuJour(postes);
    if (poste && duJour(poste, auj, now)) cands.push({ activite: 'chaine', d: donneesPoste(poste, null) });
    const chantier = chantierDuJour(chantiers, actif);
    if (chantier && duJour(chantier, auj, now)) cands.push({ activite: 'asp', d: donneesChantier(chantier, calculChantier(chantier), null) });
    const pn = missionDuJour(missions);
    if (pn && duJour(pn, auj, now)) cands.push({ activite: 'pn', d: donneesPn(pn, null) });
    const lam = missionLamDuJour(lams);
    if (lam && duJour(lam, auj, now)) cands.push({ activite: 'lam', d: donneesLam(lam, null) });
    let partagee: Candidate | null = null;
    if (moi?.actif) {
      if (moi.activite === 'chaine') {
        const x = postes.find((y) => y.id === moi.id);
        if (x) partagee = { activite: 'chaine', d: donneesPoste(x, null) };
      } else if (moi.activite === 'asp') {
        const x = chantiers.find((y) => y.id === moi.id);
        if (x) partagee = { activite: 'asp', d: donneesChantier(x, calculChantier(x), null) };
      } else if (moi.activite === 'pn') {
        const x = missions.find((y) => y.id === moi.id);
        if (x) partagee = { activite: 'pn', d: donneesPn(x, null) };
      } else {
        const x = lams.find((y) => y.id === moi.id);
        if (x) partagee = { activite: 'lam', d: donneesLam(x, null) };
      }
    }
    // La mission RSO n'est pas encore partagée sur un chantier partagé.
    return choisirPresence(cands, activite === 'rso' ? null : activite, partagee);
  }, [moi, chantiers, actif, missions, lams, postes, activite]);
}

export function useChantierPartage(ouvert: boolean) {
  const session = useSession();
  const moi = useMonPartage();
  const construire = useMesDonnees();
  const maPresence = useMaPresence();
  const [rappel, setRappel] = useState(0);
  const dernier = useRef<{ cle: string; t: number } | null>(null);
  const dernierePresence = useRef<{ cle: string; t: number } | null>(null);

  // Lien reçu : « …#chantier=K7P-3QX » → rejoindre, puis l'adresse est nettoyée.
  useEffect(() => {
    if (!ouvert) return;
    const code = sessionFromHash(location.hash);
    if (!code) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    void rejoindre(code).then(
      (raison) => envoiStore.set({ ...envoiStore.get(), erreur: raison ? RAISON_TEXTE[raison] : null }),
      () => envoiStore.set({ ...envoiStore.get(), erreur: 'Pas de réseau : impossible de rejoindre le chantier partagé.' }),
    );
  }, [ouvert]);

  // Lecture régulière tant que l'appli est visible.
  useEffect(() => {
    if (!ouvert || !session) return;
    void rafraichir();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void rafraichir();
    }, LECTURE_MS);
    const retour = () => {
      if (document.visibilityState === 'visible') {
        void rafraichir();
        setRappel((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', retour);
    const rappeler = setInterval(() => setRappel((n) => n + 1), RAPPEL_MS);
    return () => {
      clearInterval(t);
      clearInterval(rappeler);
      document.removeEventListener('visibilitychange', retour);
    };
  }, [ouvert, session]);

  // Présence : envoyée d'office à qui a rejoint le chantier, quand elle change ou pour dire « toujours là ».
  useEffect(() => {
    if (!ouvert || !session) return;
    let annule = false;
    const attente = setTimeout(() => {
      const qui = monIdentite(nomAgent());
      const presence = maPresence();
      const cle = JSON.stringify([session.code, presence, qui]);
      const d = dernierePresence.current;
      if (d && d.cle === cle && Date.now() - d.t < RAPPEL_MS - 5_000) return;
      envoyerPresence(presence, qui).then(
        (raison) => {
          if (!annule && !raison) dernierePresence.current = { cle, t: Date.now() };
        },
        () => undefined, // pas de réseau : nouvel essai au prochain rappel
      );
    }, 800);
    return () => {
      annule = true;
      clearTimeout(attente);
    };
  }, [ouvert, session, maPresence, moi, rappel]);

  // Envoi de ce que partage ce téléphone, quand ça change ou pour dire « toujours là ».
  useEffect(() => {
    if (!ouvert || !session || !construire || !moi?.actif) return;
    let annule = false;
    const attente = setTimeout(() => void publier(), 1200);
    const publier = async () => {
      const donnees = await construire();
      if (annule || !donnees) return;
      const cle = JSON.stringify([donnees, moi.nom, moi.tel, moi.activite]);
      if (dernier.current && dernier.current.cle === cle && Date.now() - dernier.current.t < RAPPEL_MS - 5_000) return;
      try {
        const raison = await envoyer(donnees);
        if (annule) return;
        if (raison) {
          envoiStore.set({ t: envoiStore.get().t, erreur: RAISON_TEXTE[raison] });
          return;
        }
        dernier.current = { cle, t: Date.now() };
        envoiStore.set({ t: Date.now(), erreur: null });
        void rafraichir();
      } catch {
        if (!annule) envoiStore.set({ t: envoiStore.get().t, erreur: 'Pas de réseau : ton partage sera envoyé dès que possible.' });
      }
    };
    return () => {
      annule = true;
      clearTimeout(attente);
    };
  }, [ouvert, session, construire, moi, rappel]);
}
