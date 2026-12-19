/**
 * Feuille d'émargement d'un document à signer (accueil sécurité, ISF…) : le document, puis chaque agent du chantier
 * avec la date et sa signature au doigt ; ceux qui n'ont pas encore signé ont un cadre vide, à signer à la main.
 * Chargée seulement au moment de l'export.
 */
import { creerPdf, nomPdf } from '../lib/pdfKit';
import { dateCourte, jourLocal, nomCategorie } from '../documents/documents';
import type { DocumentAdmin, SignatureAdmin } from './docs';

const quand = (iso: string) => {
  const d = new Date(iso);
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()} à ${deux(d.getHours())}:${deux(d.getMinutes())}`;
};

export function feuilleEmargement(e: { document: DocumentAdmin; chantier: string | null; signatures: SignatureAdmin[]; agents: { id: string; nom: string }[]; par: string }): File {
  const x = e.document;
  const cree = new Date();
  const k = creerPdf({
    titre: 'Feuille d’émargement',
    sousTitre: x.titre,
    ligne3: e.chantier ? `Chantier : ${e.chantier}` : undefined,
    info: { agent: e.par, signature: null, signeA: null, cree },
    pied: 'Signatures recueillies au doigt sur le téléphone de chaque agent avec ASP Rail.',
  });
  k.titre('Document');
  const lignes: [string, string][] = [
    ['Document', x.titre],
    ['Sorte', nomCategorie(x.categorie, !!x.code_id)],
  ];
  if (x.reference) lignes.push(['Référence', x.reference]);
  if (x.valide_au) lignes.push(['Valable jusqu’au', dateCourte(x.valide_au)]);
  lignes.push(['Déposé le', dateCourte(jourLocal(Date.parse(x.cree_le)))]);
  const signes = new Set(e.signatures.map((s) => s.code_id));
  const restent = e.agents.filter((a) => !signes.has(a.id));
  lignes.push(['Signatures', `${e.signatures.length} sur ${e.signatures.length + restent.length}`]);
  k.kv(lignes);
  k.note('En signant, l’agent déclare avoir lu et compris ce document.');

  k.titre('Signatures', 56);
  const cases = [
    ...[...e.signatures].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map((s) => ({ titre: 'Lu et signé', nom: s.nom, png: s.signature ?? null, quand: quand(s.signe_le) })),
    ...restent.map((a) => ({ titre: 'Pas encore signé', nom: a.nom, png: null, quand: null })),
  ];
  for (let i = 0; i < cases.length; i += 3) k.signatures(cases.slice(i, i + 3));
  return k.fichier(nomPdf('Emargement', x.titre, cree));
}
