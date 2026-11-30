/**
 * Présence d'un agent sur un chantier partagé, envoyée d'office dès qu'il l'a rejoint : son chantier, sa mission ou
 * son poste du jour, son état (mission ouverte, en poste, finie) et où (PK, lieu). Pas de position GPS.
 * Le chef d'équipe et l'administrateur la voient ; l'agent en est prévenu dans le panneau du chantier partagé.
 */
import type { Donnees } from './donnees';
import type { Activite, Equipe, MembreEquipe, NiveauPresence, Presence } from './session';

/** Une mission (ou un poste) candidate, avec ce qu'elle partagerait. */
export interface Candidate {
  activite: Activite;
  d: Donnees;
}

const RANG: Record<Donnees['niveau'], number> = { 'en-place': 3, attente: 2, fini: 1 };

export const SANS_MISSION: Presence = { activite: null, titre: '', etat: 'Pas de mission en cours', niveau: 'aucune', details: [] };

/**
 * La présence à envoyer : la mission partagée si l'agent en partage une, sinon la plus avancée de ses missions
 * du jour (en poste, puis ouverte, puis finie), à égalité celle de son activité.
 */
export function choisirPresence(candidates: Candidate[], prefere: Activite | null, partagee: Candidate | null = null): Presence {
  const c =
    partagee ??
    [...candidates].sort((a, b) => RANG[b.d.niveau] - RANG[a.d.niveau] || Number(b.activite === prefere) - Number(a.activite === prefere))[0];
  if (!c) return SANS_MISSION;
  return {
    activite: c.activite,
    titre: c.d.titre.slice(0, 120),
    etat: c.d.etat.slice(0, 160),
    niveau: c.d.niveau as NiveauPresence,
    details: c.d.details.slice(0, 3).map((x) => x.slice(0, 120)),
  };
}

/** Une mission compte pour aujourd'hui : du jour, ou touchée depuis moins de 18 heures (poste de nuit). */
export const duJour = (x: { date: string; updated: number }, aujourdhui: string, now: number) => x.date === aujourdhui || now - x.updated < 18 * 3600_000;

/** Libellé court de l'état, pour le chef et l'administrateur. */
export const NIVEAU_TEXTE: Record<NiveauPresence, string> = {
  aucune: 'Sur le chantier',
  attente: 'Mission ouverte',
  'en-place': 'En poste',
  fini: 'Mission finie',
};

export const hm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function etatMembre(m: MembreEquipe): string {
  if (m.niveau === 'en-place') return m.enPosteDepuis ? `En poste depuis ${hm(m.enPosteDepuis)}` : 'En poste';
  if (m.niveau === 'aucune') return `Sur le chantier depuis ${hm(m.rejointLe)}`;
  return NIVEAU_TEXTE[m.niveau];
}

/** Présents et manquants du dernier appel, parmi les agents du chantier. */
export function bilanAppel(eq: Equipe): { presents: { nom: string; t: number; appareil: string }[]; manquants: MembreEquipe[] } {
  if (!eq.appel) return { presents: [], manquants: [] };
  const ont = new Set(eq.appel.reponses.map((r) => r.appareil));
  return { presents: eq.appel.reponses, manquants: eq.membres.filter((m) => !ont.has(m.appareil)) };
}

