/**
 * Documents côté administrateur : les fiches des chantiers (formations, documents), leurs agents et leurs responsables, et les
 * dossiers personnels des agents. Lecture, dépôt dans l'espace de stockage privé (droits de l'admin), nouvelle
 * version, retrait ; qui a lu ou signé, qui pas encore ; la feuille d'émargement ; les échéances qui remontent dans
 * « À surveiller ». Les règles sont des fonctions pures (testées).
 */
import { reduirePhoto } from '../lib/photos';
import { dateCourte, jourLocal, validite, type Categorie, type CategorieChantier, type CategoriePerso, type Formation, type TypeFichier } from '../documents/documents';
import { sb } from './client';
import type { Alerte, Code } from './donnees';

export const BUCKET_DOCS = 'asp-documents';
/** Taille maximale d'un fichier déposé par l'admin (le serveur refuse au-delà). */
export const MAX_DOC_ADMIN = 20 * 1024 * 1024;

export interface DocChantierAdmin {
  id: string;
  entreprise_id: string;
  nom: string;
  ligne: string | null;
  lieu: string | null;
  du: string | null;
  au: string | null;
  cree_le: string;
  cree_par: string | null;
  range_le: string | null;
  /** Qui consulte la fiche : tous les agents de l'entreprise, ou les inscrits seulement. */
  consultation?: 'tous' | 'inscrits';
}

/** Une formation nécessaire sur un chantier. */
export interface FormationAdmin extends Formation {
  entreprise_id: string;
  chantier_id: string;
  modifie_par: string;
}

export interface DocumentAdmin {
  id: string;
  entreprise_id: string;
  chantier_id: string | null;
  code_id: string | null;
  categorie: Categorie;
  titre: string;
  reference: string | null;
  valide_du: string | null;
  valide_au: string | null;
  chemin: string;
  nom_fichier: string;
  type: TypeFichier;
  taille: number;
  remplace_id: string | null;
  ajoute_par: string;
  par_agent: boolean;
  cree_le: string;
  retire_le: string | null;
  /** À faire signer par les agents. */
  a_signer?: boolean;
  /** Déposé depuis son téléphone par ce responsable de chantier (son code). */
  par_code?: string | null;
}

/** Un agent inscrit à un chantier ; « responsable » : il y partage les documents depuis son téléphone. */
export interface MembreAdmin {
  chantier_id: string;
  code_id: string;
  entreprise_id: string;
  responsable: boolean;
  ajoute_le: string;
}

export interface SignatureAdmin {
  document_id: string;
  code_id: string;
  nom: string;
  signe_le: string;
  /** L'image (PNG en data URL), lue seulement pour la feuille d'émargement. */
  signature?: string;
}

export interface LectureAdmin {
  document_id: string;
  code_id: string;
  nom: string;
  lu_le: string;
}

/** Un chantier dont la fiche est encore montrée aux agents (pas rangé, pas fini depuis plus de 7 jours). */
export function chantierVisible(c: DocChantierAdmin, aujourdhui: string): boolean {
  if (c.range_le) return false;
  if (!c.au) return true;
  const limite = new Date(`${aujourdhui}T12:00:00`);
  limite.setDate(limite.getDate() - 7);
  return c.au >= jourLocal(limite.getTime());
}

/** Les agents concernés par un document de chantier : les codes actifs de l'entreprise (pas les codes démo). */
export function agentsConcernes(codes: Code[], now: number): Code[] {
  return codes.filter((c) => !c.demo && !c.coupe_le && !(c.expire_le && Date.parse(c.expire_le) <= now));
}

/** Les agents d'un chantier : ses inscrits encore actifs (pas les codes démo, coupés ou finis). */
export function agentsDuChantier(chantierId: string, membres: MembreAdmin[], codes: Code[], now: number): Code[] {
  const inscrits = new Set(membres.filter((m) => m.chantier_id === chantierId).map((m) => m.code_id));
  return agentsConcernes(codes, now).filter((c) => inscrits.has(c.id));
}

/** Qui a signé un document (avec l'heure), et qui ne l'a pas encore signé parmi les agents concernés. */
export function signataires(docId: string, signatures: SignatureAdmin[], agents: Code[]): { signe: SignatureAdmin[]; pasSigne: Code[] } {
  const signe = signatures.filter((l) => l.document_id === docId).sort((a, b) => b.signe_le.localeCompare(a.signe_le));
  const ont = new Set(signe.map((l) => l.code_id));
  return { signe, pasSigne: agents.filter((a) => !ont.has(a.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) };
}

/** « Signé par 4 sur 6 » pour une ligne de document à signer. */
export function texteSignataires(n: { signe: unknown[]; pasSigne: unknown[] }): string {
  const total = n.signe.length + n.pasSigne.length;
  if (!total) return 'Aucun agent inscrit';
  if (!n.pasSigne.length) return `Signé par tous (${total})`;
  return `Signé par ${n.signe.length} sur ${total}`;
}

/** Qui a lu un document (avec l'heure), et qui ne l'a pas encore lu parmi les agents concernés. */
export function lecteurs(docId: string, lectures: LectureAdmin[], agents: Code[]): { lu: LectureAdmin[]; pasLu: Code[] } {
  const lu = lectures.filter((l) => l.document_id === docId).sort((a, b) => b.lu_le.localeCompare(a.lu_le));
  const ont = new Set(lu.map((l) => l.code_id));
  return { lu, pasLu: agents.filter((a) => !ont.has(a.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) };
}

/** « Lu par 4 sur 6 » pour une ligne de document. */
export function texteLecteurs(n: { lu: unknown[]; pasLu: unknown[] }): string {
  const total = n.lu.length + n.pasLu.length;
  if (!total) return 'Aucun agent inscrit';
  if (!n.pasLu.length) return `Lu par tous (${total})`;
  return `Lu par ${n.lu.length} sur ${total}`;
}

/**
 * Ce qui remonte dans « À surveiller » : documents personnels périmés (urgent) ou à renouveler dans les 30 jours,
 * documents de chantier périmés sur un chantier encore montré aux agents.
 */
export function alertesDocuments(chantiers: DocChantierAdmin[], documents: DocumentAdmin[], codes: Code[], now: number): Alerte[] {
  const jour = jourLocal(now);
  const out: Alerte[] = [];
  const actifs = new Map(agentsConcernes(codes, now).map((c) => [c.id, c.nom]));
  const visibles = new Map(chantiers.filter((c) => chantierVisible(c, jour)).map((c) => [c.id, c.nom]));
  for (const d of documents) {
    if (d.retire_le) continue;
    const v = validite(d.valide_au, jour);
    if (!v || v.niveau === 'ok') continue;
    if (d.code_id && actifs.has(d.code_id)) {
      const qui = actifs.get(d.code_id)!;
      out.push(
        v.niveau === 'perime'
          ? { niveau: 1, texte: `${d.titre} (${qui}) : périmé depuis le ${dateCourte(d.valide_au!)}`, code: d.code_id }
          : { niveau: 2, texte: `${d.titre} (${qui}) : ${v.jours ? `fin de validité dans ${v.jours} jour${v.jours > 1 ? 's' : ''}` : 'dernier jour aujourd’hui'}`, code: d.code_id },
      );
    } else if (d.chantier_id && visibles.has(d.chantier_id) && v.niveau === 'perime') {
      out.push({ niveau: 2, texte: `${d.titre} (${visibles.get(d.chantier_id)}) : périmé depuis le ${dateCourte(d.valide_au!)}, dépose la nouvelle version`, docChantier: d.chantier_id });
    }
  }
  return out;
}

/** Nom de fichier sans caractères gênants dans un chemin de stockage. */
export function nomPropre(nom: string): string {
  const base = nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return (base || 'document').slice(-80);
}

/** Type d'un fichier choisi : PDF, JPEG ou PNG ; null sinon. */
export function typeFichier(f: { type: string; name: string }): TypeFichier | null {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return 'application/pdf';
  if (f.type === 'image/png' || /\.png$/i.test(f.name)) return 'image/png';
  if (f.type.startsWith('image/') || /\.(jpe?g|heic|heif|webp)$/i.test(f.name)) return 'image/jpeg';
  return null;
}

export interface DepotAdmin {
  entreprise: string;
  /** Fiche d'un chantier, ou dossier d'un agent. */
  chantier_id?: string;
  code_id?: string;
  categorie: CategorieChantier | CategoriePerso;
  titre: string;
  reference: string;
  valide_du?: string;
  valide_au: string;
  fichier: File;
  /** Nouvelle version : le document remplacé, retiré une fois la nouvelle version enregistrée. */
  remplace?: DocumentAdmin;
  /** À faire signer par les agents. */
  a_signer?: boolean;
  par: string;
}

/** Dépose un fichier et l'enregistre. Lève une erreur au texte lisible. */
export async function deposerAdmin(x: DepotAdmin): Promise<DocumentAdmin> {
  let type = typeFichier(x.fichier);
  if (!type) throw new Error('Seuls les PDF et les photos (JPEG, PNG) sont acceptés.');
  let corps: Blob = x.fichier;
  let nom = x.fichier.name || 'document';
  // Une photo d'un autre format (HEIC, WebP) ou très lourde est convertie en JPEG.
  if (type === 'image/jpeg' && (!/^image\/jpe?g$/.test(x.fichier.type) || x.fichier.size > 4 * 1024 * 1024)) {
    const r = await reduirePhoto(x.fichier, 2400);
    if (!r) throw new Error('Image illisible.');
    corps = new Blob([r.jpeg], { type: 'image/jpeg' });
    nom = nom.replace(/\.[^.]*$/, '') + '.jpg';
    type = 'image/jpeg';
  }
  if (corps.size > MAX_DOC_ADMIN) throw new Error('Fichier trop lourd : 20 Mo au plus.');
  const dossier = x.chantier_id ? `chantiers/${x.chantier_id}` : `agents/${x.code_id}`;
  const chemin = `${x.entreprise}/${dossier}/${crypto.randomUUID()}-${nomPropre(nom)}`;
  const s = sb();
  const up = await s.storage.from(BUCKET_DOCS).upload(chemin, corps, { contentType: type, upsert: false });
  if (up.error) throw new Error('Envoi du fichier impossible. Vérifie le réseau.');
  const ligne = {
    entreprise_id: x.entreprise,
    chantier_id: x.chantier_id ?? null,
    code_id: x.code_id ?? null,
    categorie: x.categorie,
    titre: x.titre.trim().slice(0, 160),
    reference: x.reference.trim().slice(0, 80) || null,
    valide_du: x.valide_du || null,
    valide_au: x.valide_au || null,
    chemin,
    nom_fichier: nom.slice(-160),
    type,
    taille: corps.size,
    remplace_id: x.remplace?.id ?? null,
    a_signer: !!x.a_signer,
    ajoute_par: x.par.slice(0, 120) || 'Administrateur',
  };
  const { data, error } = await s.from('asp_documents').insert(ligne).select('*').single();
  if (error || !data) {
    await s.storage.from(BUCKET_DOCS).remove([chemin]);
    throw new Error('Document non enregistré.');
  }
  if (x.remplace) await s.from('asp_documents').update({ retire_le: new Date().toISOString() }).eq('id', x.remplace.id);
  return data as DocumentAdmin;
}

/** Retire un document : les agents ne le voient plus ; le fichier est effacé. */
export async function retirerAdmin(d: DocumentAdmin): Promise<void> {
  const s = sb();
  const { error } = await s.from('asp_documents').update({ retire_le: new Date().toISOString() }).eq('id', d.id);
  if (error) throw new Error('Retrait impossible.');
  await s.storage.from(BUCKET_DOCS).remove([d.chemin]);
}

/** Le fichier d'un document, lu dans l'espace de stockage (droits de l'admin). */
export async function telechargerAdmin(chemin: string, nom: string, type: TypeFichier): Promise<File> {
  const { data, error } = await sb().storage.from(BUCKET_DOCS).download(chemin);
  if (error || !data) throw new Error('Document introuvable. Vérifie le réseau.');
  return new File([data], nom, { type });
}

/** Toutes les lignes d'une requête, par pages de 1 000 (limite du serveur). */
export async function toutesLignes<T>(page: (de: number, a: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max = 10_000): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; de < max; de += 1000) {
    const r = await page(de, de + 999);
    if (r.error) throw r.error;
    const l = r.data ?? [];
    out.push(...l);
    if (l.length < 1000) break;
  }
  return out;
}

/** Les « J'ai lu » des documents donnés. */
export function chargerLectures(ids: string[]): Promise<LectureAdmin[]> {
  if (!ids.length) return Promise.resolve([]);
  return toutesLignes<LectureAdmin>((de, a) => sb().from('asp_doc_lectures').select('document_id, code_id, nom, lu_le').in('document_id', ids).order('lu_le').range(de, a));
}

/** Les signatures des documents donnés (sans l'image, sauf pour la feuille d'émargement). */
export function chargerSignatures(ids: string[], image = false): Promise<SignatureAdmin[]> {
  if (!ids.length) return Promise.resolve([]);
  const colonnes = `document_id, code_id, nom, signe_le${image ? ', signature' : ''}`;
  return toutesLignes<SignatureAdmin>((de, a) => sb().from('asp_doc_signatures').select(colonnes).in('document_id', ids).order('signe_le').range(de, a) as never);
}

/** Inscrit des agents à un chantier (ceux déjà inscrits gardent leur rôle). */
export async function inscrire(entreprise: string, chantierId: string, codes: string[]): Promise<MembreAdmin[]> {
  if (!codes.length) return [];
  const { data, error } = await sb()
    .from('asp_doc_membres')
    .upsert(
      codes.map((code_id) => ({ chantier_id: chantierId, code_id, entreprise_id: entreprise })),
      { onConflict: 'chantier_id,code_id', ignoreDuplicates: true },
    )
    .select('*');
  if (error) throw new Error('Inscription impossible. Vérifie le réseau.');
  return (data ?? []) as MembreAdmin[];
}

/** Rend un agent responsable du chantier, ou plus. */
export async function changerResponsable(m: MembreAdmin, responsable: boolean): Promise<void> {
  const { error } = await sb().from('asp_doc_membres').update({ responsable }).eq('chantier_id', m.chantier_id).eq('code_id', m.code_id);
  if (error) throw new Error('Modification impossible.');
}

/** Retire un agent du chantier : il ne voit plus ses documents (ses lectures et signatures restent). */
export async function desinscrire(m: MembreAdmin): Promise<void> {
  const { error } = await sb().from('asp_doc_membres').delete().eq('chantier_id', m.chantier_id).eq('code_id', m.code_id);
  if (error) throw new Error('Retrait impossible.');
}

/** Ajoute une formation nécessaire à la fiche d'un chantier, ou la corrige (avec son id). */
export async function poserFormationAdmin(x: { id?: string; entreprise: string; chantier: string; nom: string; detail: string; par: string }): Promise<FormationAdmin> {
  const champs = { nom: x.nom.trim().slice(0, 120), detail: x.detail.trim().slice(0, 300) || null, modifie_par: x.par.slice(0, 120) || 'Administrateur' };
  const t = sb().from('asp_doc_formations');
  const { data, error } = x.id
    ? await t.update({ ...champs, modifie_le: new Date().toISOString() }).eq('id', x.id).select('*').single()
    : await t.insert({ ...champs, entreprise_id: x.entreprise, chantier_id: x.chantier }).select('*').single();
  if (error || !data) throw new Error('Formation non enregistrée. Vérifie le réseau.');
  return data as FormationAdmin;
}

/** Retire une formation de la fiche. */
export async function retirerFormationAdmin(id: string): Promise<void> {
  const { error } = await sb().from('asp_doc_formations').delete().eq('id', id);
  if (error) throw new Error('Retrait impossible.');
}

/** Supprime un chantier rangé : ses fichiers, puis le chantier et ses documents. */
export async function supprimerChantierDocs(c: DocChantierAdmin): Promise<void> {
  const s = sb();
  const docs = await toutesLignes<{ chemin: string }>((de, a) => s.from('asp_documents').select('chemin').eq('chantier_id', c.id).range(de, a));
  for (let i = 0; i < docs.length; i += 100) await s.storage.from(BUCKET_DOCS).remove(docs.slice(i, i + 100).map((d) => d.chemin));
  const { error } = await s.from('asp_doc_chantiers').delete().eq('id', c.id);
  if (error) throw new Error('Suppression impossible.');
}

/** Efface les fichiers du dossier d'un agent (avant la suppression de son code). */
export async function effacerDossierAgent(codeId: string): Promise<void> {
  const s = sb();
  const docs = await toutesLignes<{ chemin: string }>((de, a) => s.from('asp_documents').select('chemin').eq('code_id', codeId).range(de, a)).catch(() => []);
  for (let i = 0; i < docs.length; i += 100) await s.storage.from(BUCKET_DOCS).remove(docs.slice(i, i + 100).map((d) => d.chemin));
}
