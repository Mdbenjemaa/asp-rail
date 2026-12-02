/**
 * Mon équipe d'annonce : les équipes de l'agent sur deux semaines (celle-ci et la suivante), lues sur le serveur et
 * gardées sur le téléphone (sans réseau, la dernière copie reste). L'ASP d'une équipe y ajoute un agent du planning ou
 * en retire un (avec le motif) ; le serveur refuse un agent déjà dans une autre équipe ce jour-là.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { estDemo, loadAccess } from '../access/gate';
import { demoRpc } from '../demo/serveur';
import { loadPref, savePref } from '../lib/me';
import { magasin } from '../lib/magasin';
import { SB_KEY, SB_URL } from '../lib/server';
import { decaler, jourIso, lundiDe, texteRefus, type Motif, type MonEquipe } from './equipes';

const CACHE = 'asp-mon-equipe-v1';
interface Etat {
  equipes: MonEquipe[];
  lu: number | null;
  erreur: string | null;
}
const etat = magasin<Etat>(() => ({ ...loadPref<{ equipes: MonEquipe[]; lu: number | null }>(CACHE, { equipes: [], lu: null }), erreur: null }));
export const useEtatEquipe = () => useSyncExternalStore(etat.abonner, etat.get);

async function rpc<T>(nom: string, corps: Record<string, unknown>): Promise<T> {
  if (estDemo()) return (await demoRpc(nom, corps)) as T;
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${nom}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Serveur indisponible (${res.status})`);
  return (await res.json()) as T;
}

/** Du lundi de cette semaine au dimanche de la suivante. */
export function periode(maintenant = Date.now()): { du: string; au: string } {
  const du = lundiDe(jourIso(new Date(maintenant)));
  return { du, au: decaler(du, 13) };
}

let enVol: Promise<void> | null = null;
/** Relit mes équipes (une lecture à la fois). */
export function rafraichirEquipe(): Promise<void> {
  const code = loadAccess()?.code;
  if (!code || (!estDemo() && !navigator.onLine)) return Promise.resolve();
  const { du, au } = periode();
  enVol ??= rpc<{ ok: boolean; equipes?: MonEquipe[] }>('asp_mon_equipe', { p_code: code, p_du: du, p_au: au })
    .then((r) => {
      if (!r.ok) return;
      const equipes = r.equipes ?? [];
      const lu = Date.now();
      savePref(CACHE, { equipes, lu });
      etat.set({ equipes, lu, erreur: null });
    })
    .catch(() => etat.set({ ...etat.get(), erreur: 'Équipe : dernière mise à jour impossible, voici la copie du téléphone.' }))
    .finally(() => {
      enVol = null;
    });
  return enVol;
}

/** Mes équipes, relues au plus toutes les 2 minutes quand un écran les affiche. */
export function useMonEquipe(): Etat {
  const e = useEtatEquipe();
  useEffect(() => {
    if (!e.lu || Date.now() - e.lu > 120_000) void rafraichirEquipe();
    const t = setInterval(() => void rafraichirEquipe(), 300_000);
    return () => clearInterval(t);
  }, [e.lu]);
  return e;
}

/** L'équipe à montrer d'abord : celle du service en cours (nuit d'hier tant qu'il est tôt), sinon la prochaine. */
export function equipeDuMoment(equipes: MonEquipe[], maintenant = Date.now()): MonEquipe | null {
  const d = new Date(maintenant);
  const auj = jourIso(d);
  const hier = decaler(auj, -1);
  const nuitHier = d.getHours() < 9 ? equipes.find((e) => e.date === hier && e.nuit) : undefined;
  return nuitHier ?? equipes.find((e) => e.date >= auj) ?? null;
}

export interface Candidat {
  id: string;
  nom: string;
  tel: string | null;
  /** Case du planning ce jour-là (« "RGI" · [ANN] · 21h00-04h00 »), si l'agent y est. */
  planning: string | null;
  /** Équipe où il est déjà ce jour-là : on ne peut pas le prendre. */
  equipe: string | null;
  asp: string | null;
}

/** Les agents que l'ASP peut ajouter (ceux du planning ce jour-là d'abord). */
export async function candidats(equipe: string): Promise<{ agents: Candidat[] } | { erreur: string }> {
  const code = loadAccess()?.code;
  if (!code) return { erreur: 'Code d’accès introuvable.' };
  try {
    const r = await rpc<{ ok: boolean; raison?: string; agents?: Candidat[] }>('asp_equipe_candidats', { p_code: code, p_equipe: equipe });
    return r.ok ? { agents: r.agents ?? [] } : { erreur: texteRefus(r) };
  } catch {
    return { erreur: 'Pas de réseau : la liste des agents n’est pas disponible.' };
  }
}

/** L'ASP ajoute un agent. Renvoie un message d'erreur, ou null si c'est fait. */
export async function ajouter(equipe: string, agent: string): Promise<string | null> {
  const code = loadAccess()?.code;
  if (!code) return 'Code d’accès introuvable.';
  try {
    const r = await rpc<{ ok: boolean; raison?: string; equipe?: string | null; asp?: string | null }>('asp_equipe_ajouter', { p_code: code, p_equipe: equipe, p_agent: agent });
    if (!r.ok) return texteRefus(r);
    await rafraichirEquipe();
    return null;
  } catch {
    return 'Pas de réseau : l’ajout n’est pas parti. Réessaie quand le téléphone capte.';
  }
}

/** L'ASP retire un agent, avec le motif. Renvoie un message d'erreur, ou null si c'est fait. */
export async function retirer(membre: string, motif: Motif, commentaire: string): Promise<string | null> {
  const code = loadAccess()?.code;
  if (!code) return 'Code d’accès introuvable.';
  try {
    const r = await rpc<{ ok: boolean; raison?: string }>('asp_equipe_retirer', { p_code: code, p_membre: membre, p_motif: motif, p_commentaire: commentaire });
    if (!r.ok) return texteRefus(r);
    await rafraichirEquipe();
    return null;
  } catch {
    return 'Pas de réseau : le retrait n’est pas parti. Réessaie quand le téléphone capte.';
  }
}

/** Oublie la copie du téléphone (fin du mode démo, tests). */
export function oublierEquipe() {
  savePref(CACHE, { equipes: [], lu: null });
  etat.set({ equipes: [], lu: null, erreur: null });
}
