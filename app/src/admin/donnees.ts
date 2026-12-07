/**
 * Données de l'espace administrateur pour une entreprise, lues ensemble (toutes les 30 secondes) et partagées par
 * les onglets : codes d'accès et téléphones, chantiers partagés, présences des agents, journal, appels, partages.
 * Les droits sont ceux du serveur : un administrateur ne lit que ce qui touche les chantiers de son entreprise.
 */
import type { Activite } from '../partage/session';
import { sb } from './client';
import { dateLocale, echeanceDe, fmtDate, retourEnRetard, texteEcheance, type Materiel } from '../materiel/materiel';
import { NOM_MOTIF, titreDate, type Motif } from '../equipes/equipes';
import { alertesDocuments, toutesLignes, type DocChantierAdmin, type DocumentAdmin } from './docs';

export interface Code {
  id: string;
  code: string;
  nom: string;
  cree_le: string;
  coupe_le: string | null;
  derniere_utilisation: string | null;
  /** Fin du code (null : sans limite). */
  expire_le?: string | null;
  /** Heures d'utilisation sans réseau (0 : réseau obligatoire). */
  hors_ligne_h?: number;
  /** Chef d'équipe : voit son équipe sur les chantiers partagés et fait l'appel. */
  chef?: boolean;
  /** Code démo : l'appli s'ouvre avec des données fictives, rien n'est envoyé. */
  demo?: boolean;
}
export interface Appareil {
  id: string;
  code_id: string;
  agent: string;
  premier: string;
  dernier: string;
}
export interface SessionAdmin {
  id: string;
  code: string;
  nom: string;
  cree_le: string;
  expire_le: string;
  coupe_le: string | null;
}
export type Niveau = 'aucune' | 'attente' | 'en-place' | 'fini';
export interface PresenceAdmin {
  id: string;
  session_id: string;
  code_id: string | null;
  appareil: string;
  nom: string;
  tel: string;
  entreprise: string;
  activite: Activite | null;
  titre: string;
  etat: string;
  niveau: Niveau;
  details: string[];
  rejoint_le: string;
  en_poste_depuis: string | null;
  maj: string;
}
export interface JournalAdmin {
  id: number;
  session_id: string;
  code_id: string | null;
  nom: string;
  niveau: string;
  etat: string;
  t: string;
}
export interface AppelAdmin {
  id: string;
  session_id: string;
  par_nom: string;
  lance_le: string;
  fin_le: string;
  reponses: { appareil: string; nom: string; repondu_le: string }[];
}
export interface PartageAdmin {
  id: string;
  session_id: string;
  activite: string;
  nom: string;
  entreprise: string;
  maj: string;
  donnees: { titre?: string; etat?: string } | null;
}
/** Matériel remis à un agent (sans les images de signature, lues seulement à l'ouverture d'une fiche). */
export type MaterielAdmin = Omit<Materiel, 'remise_sign_admin' | 'remise_sign_agent' | 'retour_sign_admin' | 'retour_sign_agent'> & {
  entreprise_id: string;
  code_id: string;
};
/** Colonnes lues pour la liste du matériel (toutes, sauf les signatures). */
export const COLONNES_MATERIEL =
  'id, entreprise_id, code_id, genre, nom, numero, metier, modele, km_remise, carte_carburant, etat_remise, remis_le, retour_prevu, echeance, echeance_quoi, note, remise_par, recu_le, rendu_le, etat_retour, km_retour, retour_par, retour_confirme_le, cree_le, maj';

/** Ajout ou retrait d'un agent par l'ASP de son équipe. */
export interface EqJournal {
  id: string;
  equipe_id: string | null;
  date: string;
  chantier: string | null;
  equipe: string | null;
  action: 'ajout' | 'retrait';
  membre: string;
  motif: Motif | null;
  commentaire: string | null;
  par: string | null;
  le: string;
  vu_le: string | null;
}

export interface DonneesAdmin {
  codes: Code[];
  materiel: MaterielAdmin[];
  /** Changements d'équipe faits par les ASP (14 derniers jours). */
  eqJournal: EqJournal[];
  appareils: Appareil[];
  sessions: SessionAdmin[];
  presences: PresenceAdmin[];
  journal: JournalAdmin[];
  appels: AppelAdmin[];
  partages: PartageAdmin[];
  /** Sacs à documents des chantiers, et documents en place (chantiers et dossiers des agents). */
  docChantiers: DocChantierAdmin[];
  documents: DocumentAdmin[];
  lu: number;
}

export const VIDE: DonneesAdmin = { codes: [], materiel: [], eqJournal: [], appareils: [], sessions: [], presences: [], journal: [], appels: [], partages: [], docChantiers: [], documents: [], lu: 0 };

/** Tout ce que montre l'espace administrateur pour une entreprise. Lève une erreur si les codes sont illisibles. */
export async function chargerDonnees(entreprise: string): Promise<DonneesAdmin> {
  const s = sb();
  const quinze = new Date(Date.now() - 14 * 86_400_000).toISOString();
  // Documents : tables absentes tant que la migration n'est pas passée, d'où les listes vides en cas d'erreur.
  const docs = Promise.all([
    s.from('asp_doc_chantiers').select('*').eq('entreprise_id', entreprise).order('cree_le', { ascending: false }).limit(500),
    toutesLignes<DocumentAdmin>((de, a) => s.from('asp_documents').select('*').eq('entreprise_id', entreprise).is('retire_le', null).order('cree_le', { ascending: false }).range(de, a)).catch(
      () => [] as DocumentAdmin[],
    ),
  ]);
  const [c, a, se, mat, eqj] = await Promise.all([
    s.from('asp_codes').select('*').eq('entreprise_id', entreprise).order('cree_le', { ascending: false }),
    s.from('asp_appareils').select('*').order('dernier', { ascending: false }),
    s.from('asp_sessions').select('*').eq('entreprise_id', entreprise).order('cree_le', { ascending: false }).limit(100),
    s.from('asp_materiel').select(COLONNES_MATERIEL).eq('entreprise_id', entreprise).order('remis_le', { ascending: false }).limit(2000),
    s.from('asp_equipe_journal').select('*').eq('entreprise_id', entreprise).gte('le', quinze).order('le', { ascending: false }).limit(300),
  ]);
  if (c.error) throw c.error;
  const codes = (c.data ?? []) as Code[];
  const ids = new Set(codes.map((x) => x.id));
  const sessions = se.error ? [] : ((se.data ?? []) as SessionAdmin[]);
  const sid = sessions.map((x) => x.id);
  const vide = { data: [], error: null };
  const semaine = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [p, j, ap, pa] = sid.length
    ? await Promise.all([
        s.from('asp_presences').select('*').in('session_id', sid),
        s.from('asp_presence_journal').select('*').in('session_id', sid).gte('t', semaine).order('t', { ascending: false }).limit(400),
        s
          .from('asp_appels')
          .select('id, session_id, par_nom, lance_le, fin_le, reponses:asp_appel_reponses(appareil, nom, repondu_le)')
          .in('session_id', sid)
          .order('lance_le', { ascending: false })
          .limit(60),
        s.from('asp_partages').select('id, session_id, activite, nom, entreprise, maj, donnees').in('session_id', sid).order('maj', { ascending: false }),
      ])
    : [vide, vide, vide, vide];
  const [dc, documents] = await docs;
  return {
    codes,
    materiel: mat.error ? [] : ((mat.data ?? []) as unknown as MaterielAdmin[]),
    eqJournal: eqj.error ? [] : ((eqj.data ?? []) as EqJournal[]),
    appareils: a.error ? [] : ((a.data ?? []) as Appareil[]).filter((x) => ids.has(x.code_id)),
    sessions,
    presences: p.error ? [] : ((p.data ?? []) as PresenceAdmin[]).map((x) => ({ ...x, details: Array.isArray(x.details) ? x.details : [] })),
    journal: j.error ? [] : ((j.data ?? []) as JournalAdmin[]),
    appels: ap.error ? [] : ((ap.data ?? []) as AppelAdmin[]).map((x) => ({ ...x, reponses: x.reponses ?? [] })),
    partages: pa.error ? [] : ((pa.data ?? []) as PartageAdmin[]),
    docChantiers: dc.error ? [] : ((dc.data ?? []) as DocChantierAdmin[]),
    documents,
    lu: Date.now(),
  };
}

/* ---------- États (fonctions pures : testées) ---------- */

/** Vu dans les 2 dernières minutes : en ligne (l'appli vérifie le code chaque minute). */
export const EN_LIGNE_MS = 2 * 60_000;
/** Présence plus vieille que 12 h : plus sur le chantier (même règle que le serveur). */
export const PRESENCE_MS = 12 * 3600_000;
/** En mission sans nouvelles depuis 10 minutes : à surveiller. */
export const SILENCE_MS = 10 * 60_000;

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);
export const enLigne = (iso: string | null | undefined, now: number) => !!iso && now - ms(iso) < EN_LIGNE_MS;
export const termine = (c: Code, now: number) => !!c.expire_le && ms(c.expire_le) <= now;
export const codeActif = (c: Code, now: number) => !c.coupe_le && !termine(c, now);
export const ouverte = (s: SessionAdmin, now: number) => !s.coupe_le && ms(s.expire_le) > now;

/** Présences encore valables sur les chantiers ouverts. */
export function presencesActuelles(d: DonneesAdmin, now: number): PresenceAdmin[] {
  const ouvertes = new Set(d.sessions.filter((s) => ouverte(s, now)).map((s) => s.id));
  return d.presences.filter((p) => ouvertes.has(p.session_id) && now - ms(p.maj) < PRESENCE_MS);
}

const RANG: Record<Niveau, number> = { 'en-place': 4, attente: 3, aucune: 2, fini: 1 };

export type Statut =
  | { k: 'en-poste'; texte: string; chantier: string }
  | { k: 'mission'; texte: string; chantier: string }
  | { k: 'chantier'; texte: string; chantier: string }
  | { k: 'en-ligne'; texte: string }
  | { k: 'vu'; texte: string }
  | { k: 'jamais'; texte: string }
  | { k: 'coupe'; texte: string }
  | { k: 'fini'; texte: string };

const hm = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function depuis(iso: string, now: number): string {
  const min = Math.floor((now - ms(iso)) / 60_000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  if (min < 24 * 60) return `il y a ${Math.floor(min / 60)} h`;
  const j = Math.floor(min / 1440);
  if (j === 1) return 'hier';
  if (j < 30) return `il y a ${j} jours`;
  return `le ${new Date(iso).toLocaleDateString('fr-FR')}`;
}

export function dans(iso: string, now: number): string {
  const min = Math.max(1, Math.ceil((ms(iso) - now) / 60_000));
  if (min < 60) return `dans ${min} min`;
  if (min < 24 * 60) return `dans ${Math.round(min / 60)} h`;
  return `le ${new Date(iso).toLocaleDateString('fr-FR')}`;
}

/** Où en est un agent : en poste sur un chantier, mission ouverte, en ligne, vu il y a… */
export function statutAgent(c: Code, d: DonneesAdmin, now: number): Statut {
  if (c.coupe_le) return { k: 'coupe', texte: `Code coupé ${depuis(c.coupe_le, now)}` };
  if (termine(c, now)) return { k: 'fini', texte: 'Code arrivé à sa fin' };
  const noms = new Map(d.sessions.map((s) => [s.id, s.nom]));
  const p = presencesActuelles(d, now)
    .filter((x) => x.code_id === c.id && x.niveau !== 'fini')
    .sort((a, b) => RANG[b.niveau] - RANG[a.niveau] || ms(b.maj) - ms(a.maj))[0];
  if (p) {
    const chantier = noms.get(p.session_id) ?? '';
    if (p.niveau === 'en-place') return { k: 'en-poste', texte: `En poste${p.en_poste_depuis ? ` depuis ${hm(p.en_poste_depuis)}` : ''}`, chantier };
    if (p.niveau === 'attente') return { k: 'mission', texte: 'Mission ouverte', chantier };
    return { k: 'chantier', texte: `Sur le chantier depuis ${hm(p.rejoint_le)}`, chantier };
  }
  if (enLigne(c.derniere_utilisation, now)) return { k: 'en-ligne', texte: 'En ligne' };
  if (c.derniere_utilisation) return { k: 'vu', texte: `Vu ${depuis(c.derniere_utilisation, now)}` };
  return { k: 'jamais', texte: 'Pas encore utilisé' };
}

export interface Alerte {
  /** Pour l'ordre et la couleur : 1 urgent, 2 à voir. */
  niveau: 1 | 2;
  texte: string;
  session?: string;
  code?: string;
  materiel?: string;
  /** Changement d'équipe : le jour à ouvrir (AAAA-MM-JJ). */
  equipe?: string;
  /** Document de chantier : le sac à ouvrir. */
  docChantier?: string;
}

export interface Resume {
  enPoste: number;
  surChantier: number;
  enLigne: number;
  chantiersOuverts: number;
  alertes: Alerte[];
}

/** Le tableau du jour : combien en poste, sur les chantiers, en ligne ; ce qu'il faut regarder. */
export function resumer(d: DonneesAdmin, now: number): Resume {
  const pres = presencesActuelles(d, now);
  const ouvertes = d.sessions.filter((s) => ouverte(s, now));
  const nomSession = new Map(d.sessions.map((s) => [s.id, s.nom]));
  const alertes: Alerte[] = [];
  for (const p of pres) {
    if ((p.niveau === 'en-place' || p.niveau === 'attente') && now - ms(p.maj) > SILENCE_MS)
      alertes.push({ niveau: 1, texte: `${p.nom || 'Un agent'} : pas de nouvelles depuis ${depuis(p.maj, now).replace('il y a ', '')} (${nomSession.get(p.session_id) ?? 'chantier'})`, session: p.session_id });
  }
  for (const s of ouvertes) {
    const a = d.appels.find((x) => x.session_id === s.id && ms(x.fin_le) > now);
    if (a) {
      const ont = new Set(a.reponses.map((r) => r.appareil));
      const manquent = pres.filter((p) => p.session_id === s.id && !ont.has(p.appareil));
      if (manquent.length) alertes.push({ niveau: 1, texte: `Appel en cours sur « ${s.nom} » : ${manquent.length} sans réponse`, session: s.id });
    }
    const reste = ms(s.expire_le) - now;
    if (reste < 2 * 3600_000) alertes.push({ niveau: 2, texte: `Le chantier « ${s.nom} » s’arrête à ${hm(s.expire_le)}`, session: s.id });
  }
  for (const c of d.codes) {
    if (!codeActif(c, now) || !c.expire_le) continue;
    if (ms(c.expire_le) - now < 24 * 3600_000) alertes.push({ niveau: 2, texte: `Le code de ${c.nom} finit ${dans(c.expire_le, now)}`, code: c.id });
  }
  // Matériel : échéances (contrôle, péremption), retours en retard, remises pas confirmées depuis plus de 2 jours.
  const nomCode = new Map(d.codes.map((c) => [c.id, c.nom]));
  for (const m of d.materiel) {
    const qui = nomCode.get(m.code_id) ?? 'un agent';
    const e = echeanceDe(m, now);
    if (e && e.niveau !== 'ok') alertes.push({ niveau: e.niveau === 'depassee' ? 1 : 2, texte: `${m.nom}${m.numero ? ` ${m.numero}` : ''} (${qui}) · ${texteEcheance(m, now)}`, materiel: m.id });
    if (retourEnRetard(m, now)) alertes.push({ niveau: 2, texte: `${m.nom}${m.numero ? ` ${m.numero}` : ''} : retour attendu le ${fmtDate(m.retour_prevu)} (${qui})`, materiel: m.id });
    if (!m.recu_le && !m.rendu_le && now - dateLocale(m.remis_le) > 2 * 86_400_000)
      alertes.push({ niveau: 2, texte: `${m.nom}${m.numero ? ` ${m.numero}` : ''} : ${qui} n’a pas encore confirmé la réception`, materiel: m.id });
  }
  // Équipes : chaque ajout ou retrait fait par un ASP, tant que l'admin ne l'a pas marqué comme vu.
  for (const j of d.eqJournal) {
    if (j.vu_le) continue;
    alertes.push({ niveau: 2, texte: texteJournal(j), equipe: j.date });
  }
  // Documents : habilitations et accès aux emprises périmés ou à renouveler, documents de chantier périmés.
  alertes.push(...alertesDocuments(d.docChantiers, d.documents, d.codes, now));
  alertes.sort((a, b) => a.niveau - b.niveau);
  return {
    enPoste: new Set(pres.filter((p) => p.niveau === 'en-place').map((p) => p.code_id ?? p.appareil)).size,
    surChantier: new Set(pres.map((p) => p.code_id ?? p.appareil)).size,
    enLigne: d.codes.filter((c) => codeActif(c, now) && enLigne(c.derniere_utilisation, now)).length,
    chantiersOuverts: ouvertes.length,
    alertes,
  };
}

/** « Équipe ZONE A (RGI DAX, nuit du mer. 12/03) : Paul MARTIN a retiré Léa DURAND (absent) ». */
export function texteJournal(j: EqJournal): string {
  const ou = [j.chantier, titreDate(j.date, true).replace(/^Nuit du /, '')].filter(Boolean).join(', ');
  const quoi = j.action === 'ajout' ? `a ajouté ${j.membre}` : `a retiré ${j.membre}${j.motif ? ` (${NOM_MOTIF[j.motif].toLowerCase()}${j.commentaire ? ` : ${j.commentaire}` : ''})` : ''}`;
  return `Équipe ${j.equipe ?? ''}${ou ? ` (${ou})` : ''} : ${j.par ?? 'l’ASP'} ${quoi}`;
}

/** Bilan d'un appel : présents, et agents du chantier qui n'ont pas répondu. */
export function bilan(a: AppelAdmin, presences: PresenceAdmin[]): { presents: number; manquants: PresenceAdmin[] } {
  const ont = new Set(a.reponses.map((r) => r.appareil));
  return { presents: a.reponses.length, manquants: presences.filter((p) => p.session_id === a.session_id && !ont.has(p.appareil)) };
}
