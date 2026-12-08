/**
 * Journal de mission PN en PDF : la mission, son début et sa fin (les seules heures notées), le plan de situation,
 * les dérangements et notes, et les signatures. Chargé seulement à l'export.
 */
import type { LineDoc } from '../lib/data';
import { fmtLine, fmtPk } from '../lib/format';
import { creerPdf, nomPdf, type InfoExport } from '../lib/pdfKit';
import { planSituation } from '../lib/plan';
import { dateFr, dateHeure, duree, heureDans } from '../lib/temps';
import { evenementsJournal, ROLE_PN, titreMission, TYPE_PN, type Mission } from './mission';

const COMMANDE = { boitier: 'Boîtier de commutateurs', ma: 'Commutateur Marche-Arrêt' } as const;
const TYPE_EVT = { passage: 'Passage', derangement: 'Dérangement', note: 'Note', etape: 'Étape', annulation: 'Annulation' } as const;


export function journalPnPdf(m: Mission, info: InfoExport, doc: LineDoc | null): File {
  const titre = titreMission(m);
  const h = (t: number) => heureDans(t, m.date);
  const k = creerPdf({
    titre: 'Journal de mission PN',
    sousTitre: titre,
    ligne3: [ROLE_PN[m.role], m.pn.lieu, `${dateFr(m.date)} ${m.horaire === 'nuit' ? 'de nuit' : 'de jour'}`].filter(Boolean).join(' · '),
    info,
    pied: 'Aide-mémoire : le carnet du PN, la consigne PN et les dépêches officielles font foi.',
  });

  k.titre('La mission');
  k.kv([
    ['Mission', ROLE_PN[m.role]],
    ['PN', `PN ${m.pn.numero || '?'}${m.pn.lieu ? ` · ${m.pn.lieu}` : ''}`],
    ['Ligne', m.pn.ligne ? `${fmtLine(m.pn.ligne)}${m.pn.ligneNom ? ` · ${m.pn.ligneNom}` : ''}` : 'À préciser'],
    ['PK', m.pn.pk !== null ? fmtPk(m.pn.pk) : '—'],
    [
      'Équipement',
      [m.pn.type ? TYPE_PN[m.pn.type] : null, COMMANDE[m.pn.commande], m.pn.bal ? 'ligne BAL' : 'hors BAL', m.pn.voies === 'unique' ? 'voie unique' : 'double voie'].filter(Boolean).join(' · '),
    ],
    ['Date', `${dateFr(m.date)} · ${m.horaire === 'nuit' ? 'de nuit' : 'de jour'}`],
    ['Contrat travaux', [m.contrat, m.indice && `indice ${m.indice}`].filter(Boolean).join(' · ') || '—'],
    ['Chef de chantier (CCh)', m.cch || '—'],
    ['RPTx', m.rptx || '—'],
    ['Début de mission', m.debut ? h(m.debut) : 'Non noté'],
    ['Fin de mission', m.fin ? h(m.fin) : 'Non notée'],
    ...(m.debut && m.fin && m.fin >= m.debut ? ([['Durée', duree(m.fin - m.debut)]] as [string, string][]) : []),
    ...(m.role === 'travaux' ? ([['Passages', `${m.passages} mobile(s) travaux · ${m.lam} LAM mis en voie`]] as [string, string][]) : []),
  ]);

  if (doc && m.pn.ligne && m.pn.pk !== null) {
    const p = planSituation(doc, m.pn.pk, { rayon: 1200, marques: [{ pk: m.pn.pk, label: `PN ${m.pn.numero || '?'} · PK ${fmtPk(m.pn.pk)}`, genre: 'ici' }] });
    if (p) {
      k.titre('Plan de situation', 100);
      k.plan(p, { ligne: fmtLine(m.pn.ligne), pk: m.pn.pk });
    }
  }

  const evts = evenementsJournal(m);
  if (evts.length) {
    k.titre('Événements');
    k.table(
      ['Heure', 'Type', 'Événement'],
      evts.map((e) => [h(e.t), TYPE_EVT[e.type], `${e.texte}${e.note ? ` (${e.note})` : ''}`]),
      { widths: { 0: 16, 1: 28 } },
    );
  }
  if (m.notes.trim()) {
    k.titre('Notes');
    k.note(m.notes.trim());
  }

  k.titre('Signatures', 56);
  k.signatures([
    { titre: 'Agent PN', nom: info.agent, png: info.signature, quand: info.signeA ? `${dateHeure(info.signeA)}` : null },
    { titre: 'Chef de chantier (CCh) ou RPTx', nom: m.cch || m.rptx },
  ]);

  return k.fichier(nomPdf('Journal-PN', `PN${m.pn.numero || ''}`, info.cree));
}
