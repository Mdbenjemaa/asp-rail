/** Fausse fiche « Équipes d'annonce » (agents fictifs) pour les tests : mêmes couleurs et même mise en page que la vraie. */
import { jsPDF } from 'jspdf';

type Rgb = [number, number, number];
const TEAL: Rgb = [24, 104, 136];
const GRIS: Rgb = [205, 216, 216];
const GRIS2: Rgb = [232, 232, 232];
const ANGE: Rgb = [200, 216, 232];
const NOIR: Rgb = [0, 0, 0];
const BLANC: Rgb = [255, 255, 255];
const JAUNE: Rgb = [255, 255, 0];
const ROUGE: Rgb = [255, 0, 0];
const ORANGE: Rgb = [232, 104, 40];
const BLEU: Rgb = [8, 152, 216];

export function fauxEquipes(): Buffer {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  doc.setFont('helvetica', 'bold');
  const caseTexte = (x: number, y: number, w: number, h: number, fond: Rgb, lignes: [string, Rgb][], taille = 10) => {
    doc.setFillColor(...fond);
    doc.rect(x, y, w, h, 'F');
    doc.setFontSize(taille);
    lignes.forEach(([s, c], i) => {
      doc.setTextColor(...c);
      doc.text(s, x + w / 2, y + 13 + i * 13, { align: 'center' });
    });
  };
  // En-tête comme sur la vraie fiche (PowerPoint) : étiquette noire, texte blanc, posée dans une case bleue.
  const entete = (x: number, y: number, w: number, s: string) => {
    doc.setFillColor(...BLEU);
    doc.rect(x, y, w, 22, 'F');
    caseTexte(x + 8, y + 3, w - 16, 16, NOIR, [[s, BLANC]], 9);
  };
  const texte = (s: string, x: number, y: number, c: Rgb, taille = 10) => {
    doc.setFontSize(taille);
    doc.setTextColor(...c);
    doc.text(s, x, y, { align: 'center' });
  };
  // Légende, titre, chantier, bandeau de la nuit
  caseTexte(10, 60, 90, 20, NOIR, [['ACTIVITE', BLANC]]);
  caseTexte(10, 82, 90, 20, TEAL, [['ASP', JAUNE]]);
  caseTexte(10, 104, 90, 20, GRIS, [['ANNONCE', NOIR]]);
  caseTexte(10, 126, 90, 20, GRIS2, [['DOUBLON', ROUGE]]);
  texte('EQUIPES D’ANNONCE', 420, 80, NOIR, 26);
  texte('CHANTIER RVB EXEMPLE', 420, 108, NOIR, 14);
  caseTexte(320, 128, 200, 22, ORANGE, [['NUIT DU 12/03 AU 13/03/2031', BLANC]], 11);
  // RDV, PK, consigne
  texte('RDV : 21H30', 140, 185, NOIR);
  texte('PERCHAGE EN PRIORITE', 140, 199, ROUGE);
  texte('RDV : 22 H 00', 440, 185, NOIR);
  texte('RDV : 22H00', 640, 185, NOIR);
  texte('28+400', 640, 199, ROUGE);
  // Colonne 1 : ZONE NORD
  entete(20, 210, 120, 'ZONE NORD');
  caseTexte(20, 234, 120, 34, TEAL, [['MARTIN . P', JAUNE], ['06 39 98 00 41', JAUNE]]);
  caseTexte(20, 270, 120, 22, GRIS, [['DURAND . A', NOIR]]);
  caseTexte(20, 294, 120, 22, GRIS2, [['BOUDIN . I', ROUGE]]);
  doc.setTextColor(...ROUGE);
  doc.text('(VL)', 120, 307);
  caseTexte(20, 318, 120, 22, GRIS, [['LEROY . T', NOIR]]);
  // Colonne 2 : ZONE SUD
  caseTexte(160, 210, 120, 22, NOIR, [['ZONE SUD', BLANC]]);
  caseTexte(160, 234, 120, 34, TEAL, [['PETIT . H', JAUNE], ['06 39 98 00 42', JAUNE]]);
  caseTexte(160, 270, 120, 22, GRIS, [['ROCHE . J', NOIR]]);
  // Colonne 3 : DISPATCH (pas d'ASP)
  caseTexte(380, 210, 120, 22, NOIR, [['DISPATCH NORD', BLANC]]);
  caseTexte(380, 234, 120, 22, TEAL, [['GIRARD . T', BLANC]]);
  caseTexte(380, 258, 120, 22, GRIS, [['MOREL . N', NOIR]]);
  // Colonne 4 : DAPR, puis ANGES dessous
  // Deux ASP dans une case, un seul téléphone (le leur à tous les deux) ; les anges dessous sont de leur équipe.
  entete(580, 210, 120, 'DAPR NORD');
  caseTexte(580, 234, 120, 46, TEAL, [['FAURE . L', JAUNE], ['BLANC . C', JAUNE], ['06 39 98 00 43', JAUNE]]);
  caseTexte(580, 282, 120, 22, GRIS, [['MERCIER . O', NOIR]]);
  entete(580, 360, 120, 'ANGES NORD');
  caseTexte(580, 384, 120, 22, ANGE, [['LAMBERT . E', NOIR]]);
  return Buffer.from(doc.output('arraybuffer'));
}
