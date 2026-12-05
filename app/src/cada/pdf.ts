/**
 * Fiche CADA en PDF, présentée comme la fiche papier : numéro, ASP (nom, signature, date, heure), chantier, ligne,
 * jusqu'à trois colonnes (côté-sens, voies, dégagement + marge = délai d'annonce, vitesse, distance), annonceur
 * (nom, signature). Le logo de l'entreprise en tête, s'il y en a un.
 */
import { jsPDF } from 'jspdf';
import { pdfText } from '../lib/pdfKit';
import { dateCourte, type FicheCada } from './cada';

type Rgb = [number, number, number];
const INK: Rgb = [17, 24, 39];
const MUTED: Rgb = [100, 116, 139];
const TRAIT: Rgb = [40, 40, 40];

const quand = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};
const formatImage = (data: string) => (/^data:image\/jpe?g/i.test(data) ? 'JPEG' : 'PNG');

/** Nom du fichier : « Fiche-CADA-41227-Nom.pdf ». */
export function nomFicheCada(f: Pick<FicheCada, 'numero' | 'annonceur_nom'>): string {
  const nom = f.annonceur_nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30);
  return `Fiche-CADA-${f.numero}${nom ? `-${nom}` : ''}.pdf`;
}

export function ficheCadaPdf(f: FicheCada, entreprise?: { nom: string; logo: string | null }): File {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const t = (s: string) => pdfText(s);
  doc.setLineWidth(0.35);
  doc.setDrawColor(...TRAIT);
  doc.setTextColor(...INK);

  const texte = (s: string, x: number, y: number, o: { taille?: number; gras?: boolean; align?: 'left' | 'center' | 'right'; couleur?: Rgb; max?: number } = {}) => {
    doc.setFont('helvetica', o.gras ? 'bold' : 'normal');
    doc.setFontSize(o.taille ?? 10);
    doc.setTextColor(...(o.couleur ?? INK));
    let v = t(s);
    if (o.max) while (v.length > 1 && doc.getTextWidth(v) > o.max) v = `${v.slice(0, -2)}…`;
    doc.text(v, x, y, { align: o.align ?? 'left' });
  };
  const cadre = (x: number, y: number, w: number, h: number) => doc.rect(x, y, w, h);
  const image = (data: string | null, x: number, y: number, w: number, h: number) => {
    if (!data) return;
    try {
      const p = doc.getImageProperties(data);
      const r = Math.min(w / p.width, h / p.height);
      doc.addImage(data, formatImage(data), x + (w - p.width * r) / 2, y + (h - p.height * r) / 2, p.width * r, p.height * r);
    } catch {
      /* image illisible : la case reste vide */
    }
  };

  // En-tête : logo (ou nom) de l'entreprise, titre, numéro.
  if (entreprise?.logo) image(entreprise.logo, 14, 12, 34, 16);
  else if (entreprise?.nom) texte(entreprise.nom, 14, 22, { taille: 13, gras: true, max: 60 });
  texte('FICHE CADA', W / 2, 30, { taille: 18, gras: true, align: 'center' });
  texte('N°', 128, 41, { taille: 10, gras: true });
  cadre(136, 34, 60, 10);
  texte(String(f.numero), 166, 41.2, { taille: 16, align: 'center' });

  // ASP (à gauche) et chantier (à droite).
  const y0 = 50;
  const lignesAsp: [string, number][] = [
    ['Nom, Prénom ASP', 8],
    ['Signature ASP', 14],
    ['Date', 8],
    ['Heure', 8],
  ];
  let y = y0;
  for (const [lib, h] of lignesAsp) {
    cadre(14, y, 38, h);
    cadre(52, y, 50, h);
    texte(lib, 33, y + h / 2 + 1.3, { taille: 8.5, gras: true, align: 'center' });
    y += h;
  }
  texte(f.asp_nom, 54, y0 + 5.4, { max: 46 });
  image(f.asp_signature, 53, y0 + 8.5, 48, 13);
  texte(dateCourte(f.date), 54, y0 + 27.4);
  texte(f.heure ?? '', 54, y0 + 35.4);
  cadre(110, y0 + 4, 86, 8);
  cadre(110, y0 + 12, 86, 12);
  texte('Nom du chantier', 153, y0 + 9.4, { taille: 8.5, gras: true, align: 'center' });
  texte(f.chantier, 153, y0 + 19.6, { taille: 12, align: 'center', max: 82 });

  // Bloc CADA : intitulé vertical, puis les lignes du calcul sur trois colonnes.
  const by = 98;
  const bh = 128;
  cadre(14, by, 182, bh);
  doc.line(24, by, 24, by + bh);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(t('CADA (calcul de distance d’annonce)'), 20.5, by + bh / 2 + 30, { angle: 90 });

  const xLib = 27;
  const xs = [64, 108, 152];
  const wc = 40;
  const col = (i: number) => f.colonnes[i];
  const rangee = (lib: string[], yy: number, h: number, val: (i: number) => string, unite = '') => {
    lib.forEach((l, k) => texte(l, xLib, yy + h / 2 + 1.3 - (lib.length - 1) * 2 + k * 4, { taille: 9, gras: true }));
    xs.forEach((x, i) => {
      cadre(x, yy, wc, h);
      const v = col(i) ? val(i) : '';
      if (v) texte(v, x + 2.5, yy + h / 2 + 1.5, { taille: 11, max: wc - (unite ? 12 : 5) });
      if (unite) texte(unite, x + wc - 2, yy + h / 2 + 1.5, { taille: 8, align: 'right', couleur: MUTED });
    });
  };
  // Ligne : de … à …
  texte('Ligne', xLib, by + 10.3, { taille: 9, gras: true });
  cadre(xs[0], by + 5, 56, 8);
  texte(f.ligne_de ?? '', xs[0] + 2.5, by + 10.5, { max: 52 });
  texte('à', 128, by + 10.5, { taille: 9, align: 'center' });
  cadre(134, by + 5, 58, 8);
  texte(f.ligne_a ?? '', 136.5, by + 10.5, { max: 54 });

  rangee(['Côté-sens'], by + 18, 8, (i) => col(i).cote_sens);
  rangee(['Voie(s)'], by + 30, 8, (i) => col(i).voies);
  doc.line(24, by + 42, 196, by + 42);
  rangee(['Délai de', 'dégagement'], by + 46, 8, (i) => String(col(i).degagement), 's');
  xs.forEach((x) => texte('+', x + wc / 2, by + 61, { taille: 13, gras: true, align: 'center' }));
  rangee(['Marge de', 'sécurité'], by + 64, 8, (i) => String(col(i).marge), 's');
  xs.forEach((x) => texte('=', x + wc / 2, by + 79, { taille: 13, gras: true, align: 'center' }));
  rangee(['Délai', 'd’annonce'], by + 82, 8, (i) => String(col(i).delai), 's');
  doc.line(24, by + 94, 196, by + 94);
  rangee(['Vitesse', 'maxi'], by + 98, 8, (i) => String(col(i).vitesse), 'km/h');
  rangee(['Distance', 'd’annonce'], by + 113, 9, (i) => String(col(i).distance), 'm');

  // Annonceur.
  const ay = 232;
  cadre(14, ay, 88, 8);
  cadre(102, ay, 94, 8);
  cadre(14, ay + 8, 88, 26);
  cadre(102, ay + 8, 94, 26);
  texte('Nom, Prénom de l’annonceur', 58, ay + 5.4, { taille: 9, align: 'center' });
  texte('Signature de l’annonceur', 149, ay + 5.4, { taille: 9, align: 'center' });
  texte(f.annonceur_nom, 58, ay + 22.5, { taille: 13, align: 'center', max: 82 });
  if (f.annonceur_signature) image(f.annonceur_signature, 104, ay + 9.5, 90, 23);
  else texte('Pas encore signée', 149, ay + 22.5, { taille: 10, align: 'center', couleur: MUTED });

  // Pied : d'où vient la fiche.
  const pied = [
    `Fiche n° ${f.numero} remplie par l’ASP sur ASP Rail le ${quand(f.cree_le)}`,
    f.signe_le
      ? `signée par l’annonceur sur ${f.sur_place ? 'le téléphone de l’ASP' : 'son téléphone'} le ${quand(f.signe_le)}.`
      : 'en attente de la signature de l’annonceur.',
  ].join(', ');
  texte(pied, W / 2, 278, { taille: 7.5, align: 'center', couleur: MUTED, max: W - 28 });
  texte('Aide à l’annonce : le carnet CADA, l’AAn et les consignes locales priment.', W / 2, 283, { taille: 7.5, align: 'center', couleur: MUTED });

  const blob = doc.output('blob');
  return new File([blob], nomFicheCada(f), { type: 'application/pdf' });
}
