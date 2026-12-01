/**
 * Chantier partagé : l'administrateur crée une session de chantier (un code de 6 signes) et l'envoie aux
 * intervenants (ASP, agent PN, AP LAM / S9). Ceux qui l'ont rejoint voient sur leur carte ce que chacun partage,
 * et chacun choisit, d'un interrupteur, de partager son chantier ou sa mission. Tout passe par des fonctions du
 * serveur qui vérifient le code d'accès : rien n'est lisible sans lui.
 */
import { useSyncExternalStore } from 'react';
import { appareilId, estDemo, loadAccess } from '../access/gate';
import { demoRpc } from '../demo/serveur';
import { loadPref, savePref } from '../lib/me';
import { magasin } from '../lib/magasin';
import { SB_KEY, SB_URL } from '../lib/server';
import type { Donnees } from './donnees';

/** asp : chantier de l'ASP ; chaine : poste d'un annonceur, répétiteur ou sentinelle. */
export type Activite = 'asp' | 'pn' | 'lam' | 'chaine';

interface Session {
  /** Code de la session, 6 signes (« K7P3QX »). */
  code: string;
  nom: string;
  /** Fin de la session (ms). */
  fin: number;
}

/** Ce que ce téléphone partage : quoi (chantier ou mission), sous quel nom, avec quel téléphone. */
export interface MonPartage {
  actif: boolean;
  activite: Activite;
  /** Chantier ou mission partagé. */
  id: string;
  nom: string;
  tel: string;
}

/** Ce qu'un intervenant partage, tel que reçu du serveur. */
export interface Partage {
  appareil: string;
  activite: Activite;
  nom: string;
  tel: string;
  /** Entreprise de son code d'accès (un chantier peut réunir plusieurs entreprises). */
  entreprise?: string;
  donnees: Donnees;
  /** Dernière mise à jour (ms). */
  maj: number;
}

const SESSION = 'asp-session';
const MON_PARTAGE = 'asp-partage-moi';

/** Six signes sans ambiguïté : « k7p 3qx » → « K7P3QX ». */
export const cleanSession = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
/** Affichage : « K7P-3QX ». */
export const formatSession = (s: string) => {
  const c = cleanSession(s);
  return c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c;
};
/** Code reçu dans un lien : « …/asp-rail/#chantier=K7P-3QX ». */
export function sessionFromHash(hash: string): string | null {
  const m = /[#&]chantier=([A-Za-z0-9-]{6,7})(?:&|$)/.exec(hash);
  return m ? cleanSession(m[1]) : null;
}
export const lienSession = (code: string) => `${location.origin}${import.meta.env.BASE_URL}#chantier=${formatSession(code)}`;

/* ---------- Petits magasins partagés par l'accueil, la carte et l'interrupteur ---------- */

export { magasin };


const lireSession = (): Session | null => {
  const s = loadPref<Session | null>(SESSION, null);
  return s && typeof s.code === 'string' && typeof s.fin === 'number' ? s : null;
};
const sessionStore = magasin(lireSession);
const monPartageStore = magasin(() => loadPref<MonPartage | null>(MON_PARTAGE, null));
interface Etat {
  partages: Partage[];
  /** Dernière lecture réussie (ms). */
  lu: number | null;
  erreur: string | null;
  appel: AppelEnCours | null;
}
/** Appel des présents lancé par un chef d'équipe sur ce chantier. */
export interface AppelEnCours {
  id: string;
  par: string;
  lanceLe: number;
  finLe: number;
  /** Ce téléphone a déjà répondu « Présent ». */
  repondu: boolean;
}
const etatStore = magasin<Etat>(() => ({ partages: [], lu: null, erreur: null, appel: null }));

/** Ce code d'accès est celui d'un chef d'équipe (coché par l'administrateur). */
const chefStore = magasin<boolean>(() => !!(loadAccess()?.chef || loadAccess()?.demo));
export const useChef = () => useSyncExternalStore(chefStore.abonner, chefStore.get);
export const definirChef = (v: boolean) => {
  if (chefStore.get() !== v) chefStore.set(v);
};

export const useSession = () => useSyncExternalStore(sessionStore.abonner, sessionStore.get);
export const useMonPartage = () => useSyncExternalStore(monPartageStore.abonner, monPartageStore.get);
export const usePartages = () => useSyncExternalStore(etatStore.abonner, etatStore.get);

export function definirMonPartage(p: MonPartage | null) {
  savePref(MON_PARTAGE, p);
  monPartageStore.set(p);
}

/* ---------- Serveur ---------- */

async function rpc<T>(nom: string, corps: Record<string, unknown>): Promise<T> {
  // Code démo : un faux serveur sur le téléphone répond à la place du vrai (équipe fictive, rien n'est envoyé).
  if (estDemo()) return (await demoRpc(nom, corps)) as T;
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${nom}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`Serveur indisponible (${res.status})`);
  return (await res.json()) as T;
}

const codeAcces = () => loadAccess()?.code ?? '';

export type RaisonRefus = 'acces' | 'inconnu' | 'fin' | 'plein' | 'donnees' | 'appareil' | 'chef' | 'appel' | 'trop_tot';
export const RAISON_TEXTE: Record<RaisonRefus, string> = {
  acces: 'Ton code d’accès n’est plus actif.',
  inconnu: 'Code chantier inconnu : vérifie les 6 signes.',
  fin: 'Ce chantier partagé est terminé.',
  plein: 'Trop d’intervenants partagent déjà sur ce chantier (40 au plus).',
  donnees: 'Partage refusé : trop de données.',
  appareil: 'Téléphone non reconnu : relance l’appli.',
  chef: 'Réservé au chef d’équipe : l’administrateur le règle sur ton code.',
  appel: 'Cet appel est terminé.',
  trop_tot: 'Un appel vient d’être lancé : attends un instant.',
};

/** Rejoint une session de chantier. Rend la raison du refus, ou null si c'est bon. */
export async function rejoindre(code: string): Promise<RaisonRefus | null> {
  const r = await rpc<{ ok: boolean; raison?: RaisonRefus; code?: string; nom?: string; expire_le?: string }>('asp_rejoindre_session', {
    p_code: codeAcces(),
    p_session: cleanSession(code),
  });
  if (!r.ok) return r.raison ?? 'inconnu';
  const s: Session = { code: r.code ?? cleanSession(code), nom: r.nom ?? 'Chantier partagé', fin: Date.parse(r.expire_le ?? '') || Date.now() + 86_400_000 };
  savePref(SESSION, s);
  sessionStore.set(s);
  etatStore.set({ partages: [], lu: null, erreur: null, appel: null });
  void rafraichir();
  return null;
}

/** Quitte la session : ce que ce téléphone partageait est retiré. */
export async function quitter() {
  const s = sessionStore.get();
  const p = monPartageStore.get();
  if (s && p?.actif) await envoyer(null).catch(() => undefined);
  if (s) await envoyerPresence(null).catch(() => undefined);
  definirMonPartage(p ? { ...p, actif: false } : null);
  savePref(SESSION, null);
  sessionStore.set(null);
  etatStore.set({ partages: [], lu: null, erreur: null, appel: null });
}

/** Lit ce que partagent les intervenants. */
export async function rafraichir(): Promise<void> {
  const s = sessionStore.get();
  if (!s) return;
  try {
    const r = await rpc<{
      ok: boolean;
      raison?: RaisonRefus;
      nom?: string;
      expire_le?: string;
      partages?: (Omit<Partage, 'maj'> & { maj: string })[];
      appel?: { id: string; par: string; lance_le: string; fin_le: string; repondu: boolean } | null;
    }>('asp_voir_session', {
      p_code: codeAcces(),
      p_session: s.code,
      p_appareil: monAppareil(),
    });
    if (!r.ok) {
      if (r.raison === 'fin') {
        // Session terminée par l'administrateur (ou arrivée à sa fin) : on la quitte.
        savePref(SESSION, null);
        sessionStore.set(null);
        definirMonPartage(monPartageStore.get() ? { ...monPartageStore.get()!, actif: false } : null);
        etatStore.set({ partages: [], lu: null, erreur: RAISON_TEXTE.fin, appel: null });
        return;
      }
      etatStore.set({ ...etatStore.get(), erreur: RAISON_TEXTE[r.raison ?? 'acces'] });
      return;
    }
    const partages = (r.partages ?? []).map((p) => ({ ...p, maj: Date.parse(p.maj) || Date.now() })).filter((p) => p.donnees && typeof p.donnees === 'object');
    const a = r.appel;
    const appel: AppelEnCours | null = a ? { id: a.id, par: a.par || 'Ton chef d’équipe', lanceLe: Date.parse(a.lance_le), finLe: Date.parse(a.fin_le), repondu: !!a.repondu } : null;
    etatStore.set({ partages, lu: Date.now(), erreur: null, appel });
  } catch {
    etatStore.set({ ...etatStore.get(), erreur: 'Pas de réseau : la carte montre la dernière mise à jour.' });
  }
}

/** Envoie ce que ce téléphone partage (null : arrête de partager). */
export async function envoyer(donnees: Donnees | null): Promise<RaisonRefus | null> {
  const s = sessionStore.get();
  const p = monPartageStore.get();
  if (!s) return 'fin';
  const r = await rpc<{ ok: boolean; raison?: RaisonRefus }>('asp_partager', {
    p_code: codeAcces(),
    p_appareil: appareilId(),
    p_session: s.code,
    p_activite: p?.activite ?? 'asp',
    p_nom: p?.nom ?? '',
    p_tel: p?.tel ?? '',
    p_donnees: donnees,
  });
  return r.ok ? null : (r.raison ?? 'donnees');
}

/** Ce téléphone (pour ne pas se montrer à soi-même). */
export const monAppareil = () => {
  try {
    return appareilId();
  } catch {
    return '';
  }
};

/* ---------- Présence (envoyée d'office à qui a rejoint le chantier), appel des présents, équipe du chef ---------- */

/** aucune : rejoint, sans mission ; attente : mission ouverte ; en-place : en poste ; fini : mission finie. */
export type NiveauPresence = 'aucune' | 'attente' | 'en-place' | 'fini';

export interface Presence {
  activite: Activite | null;
  titre: string;
  etat: string;
  niveau: NiveauPresence;
  /** Lieu, PK, rôle : quelques lignes courtes. */
  details: string[];
}

/** Nom et téléphone donnés par l'agent (partage, signature) ou, à défaut, le nom de son code. */
export function monIdentite(nomSignature: string): { nom: string; tel: string } {
  const p = monPartageStore.get();
  return { nom: (p?.nom || nomSignature || loadAccess()?.nom || '').trim(), tel: p?.tel ?? '' };
}

/** Envoie la présence de ce téléphone (null : il quitte le chantier). Rend la raison du refus, ou null. */
export async function envoyerPresence(presence: Presence | null, qui: { nom: string; tel: string } = monIdentite('')): Promise<RaisonRefus | null> {
  const s = sessionStore.get();
  if (!s) return 'fin';
  const r = await rpc<{ ok: boolean; raison?: RaisonRefus; chef?: boolean }>('asp_presence', {
    p_code: codeAcces(),
    p_appareil: appareilId(),
    p_session: s.code,
    p_nom: qui.nom,
    p_tel: qui.tel,
    p_presence: presence,
  });
  if (r.ok && typeof r.chef === 'boolean') definirChef(r.chef);
  return r.ok ? null : (r.raison ?? 'donnees');
}

/** Répond « Présent » à l'appel en cours. */
export async function repondreAppel(qui: { nom: string }): Promise<RaisonRefus | null> {
  const s = sessionStore.get();
  const a = etatStore.get().appel;
  if (!s || !a) return 'appel';
  const r = await rpc<{ ok: boolean; raison?: RaisonRefus }>('asp_repondre_appel', {
    p_code: codeAcces(),
    p_appareil: appareilId(),
    p_session: s.code,
    p_appel: a.id,
    p_nom: qui.nom,
  });
  if (r.ok) etatStore.set({ ...etatStore.get(), appel: { ...a, repondu: true } });
  return r.ok ? null : (r.raison ?? 'appel');
}

export interface MembreEquipe extends Presence {
  appareil: string;
  nom: string;
  tel: string;
  entreprise: string;
  rejointLe: number;
  enPosteDepuis: number | null;
  maj: number;
}
export interface Equipe {
  membres: MembreEquipe[];
  appel: { id: string; par: string; lanceLe: number; finLe: number; reponses: { appareil: string; nom: string; t: number }[] } | null;
  journal: { nom: string; niveau: string; etat: string; t: number }[];
}

const t = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

/** Chef d'équipe : les agents du chantier, le dernier appel et le journal. */
export async function lireEquipe(): Promise<{ equipe: Equipe | null; raison: RaisonRefus | null }> {
  const s = sessionStore.get();
  if (!s) return { equipe: null, raison: 'fin' };
  type Brut = {
    appareil: string; nom: string; tel: string; entreprise: string; activite: Activite | null; titre: string; etat: string; niveau: NiveauPresence;
    details: unknown; rejoint_le: string; en_poste_depuis: string | null; maj: string;
  };
  const r = await rpc<{
    ok: boolean;
    raison?: RaisonRefus;
    presences?: Brut[];
    appel?: { id: string; par: string; lance_le: string; fin_le: string; reponses: { appareil: string; nom: string; repondu_le: string }[] } | null;
    journal?: { nom: string; niveau: string; etat: string; t: string }[];
  }>('asp_equipe', { p_code: codeAcces(), p_appareil: appareilId(), p_session: s.code });
  if (!r.ok) {
    if (r.raison === 'chef') definirChef(false);
    return { equipe: null, raison: r.raison ?? 'acces' };
  }
  const membres = (r.presences ?? []).map((m) => ({
    appareil: m.appareil,
    nom: m.nom,
    tel: m.tel,
    entreprise: m.entreprise,
    activite: m.activite,
    titre: m.titre,
    etat: m.etat,
    niveau: m.niveau,
    details: Array.isArray(m.details) ? m.details.filter((d): d is string => typeof d === 'string') : [],
    rejointLe: t(m.rejoint_le),
    enPosteDepuis: m.en_poste_depuis ? t(m.en_poste_depuis) : null,
    maj: t(m.maj),
  }));
  const a = r.appel;
  return {
    raison: null,
    equipe: {
      membres,
      appel: a ? { id: a.id, par: a.par, lanceLe: t(a.lance_le), finLe: t(a.fin_le), reponses: (a.reponses ?? []).map((x) => ({ appareil: x.appareil, nom: x.nom, t: t(x.repondu_le) })) } : null,
      journal: (r.journal ?? []).map((j) => ({ nom: j.nom, niveau: j.niveau, etat: j.etat, t: t(j.t) })),
    },
  };
}

/** Chef d'équipe : lance l'appel des présents (15 minutes pour répondre). */
export async function lancerAppel(qui: { nom: string }): Promise<RaisonRefus | null> {
  const s = sessionStore.get();
  if (!s) return 'fin';
  const r = await rpc<{ ok: boolean; raison?: RaisonRefus }>('asp_lancer_appel', { p_code: codeAcces(), p_appareil: appareilId(), p_session: s.code, p_nom: qui.nom });
  if (r.ok) void rafraichir();
  return r.ok ? null : (r.raison ?? 'appel');
}
