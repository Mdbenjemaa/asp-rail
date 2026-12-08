/**
 * Journal de mission AP LAM ou AP S9 en PDF : la mission, son début et sa fin (les seules heures notées), le plan de
 * situation, le carnet de dépêches (n° reçu, n° donné), les événements et les signatures. Chargé seulement à l'export.
 */
import type { LineDoc } from '../lib/data';
import { fmtLine, fmtPk } from '../lib/format';
import { creerPdf, nomPdf, type InfoExport } from '../lib/pdfKit';
import { planSituation } from '../lib/plan';
import { dateFr, dateHeure, duree, heureDans } from '../lib/temps';
import { evenementsLam, OUTIL_S9, titreMissionLam, TYPE_MISSION, type MissionLam } from './mission';

const TYPE_EVT = { etape: 'Étape', depeche: 'Dépêche', note: 'Note', passage: 'Passage TTx', urgence: 'Urgence / aléa', situation: 'En voie', annulation: 'Annulation' } as const;


export function journalLamPdf(m: MissionLam, info: InfoExport, doc: LineDoc | null): File {
  const titre = titreMissionLam(m);
  const h = (t: number) => heureDans(t, m.date);
  const lieu = [m.lieu.pk !== null ? `PK ${fmtPk(m.lieu.pk)}` : null, m.lieu.voie ? `voie ${m.lieu.voie}` : null, m.lieu.lieu || null].filter(Boolean).join(' · ');
  const k = creerPdf({
    titre: `Journal de mission ${TYPE_MISSION[m.type]}`,
    sousTitre: titre,
    ligne3: [lieu, `${dateFr(m.date)} ${m.horaire === 'nuit' ? 'de nuit' : 'de jour'}`].filter(Boolean).join(' · '),
    info,
    pied: `Aide à la mission : la ${m.type === 'lam' ? 'consigne LAM' : 'fiche de travail'}, la situation géographique et les dépêches officielles font foi.`,
  });

  k.titre('La mission');
  k.kv([
    ['Mission', m.type === 'lam' ? 'AP LAM : lorry automoteur' : 'AP S9 : bouclage et protection'],
    ['Ligne', m.lieu.ligne ? `${fmtLine(m.lieu.ligne)}${m.lieu.ligneNom ? ` · ${m.lieu.ligneNom}` : ''}` : 'À préciser'],
    ['Lieu', lieu || '—'],
    ...(m.type === 'lam'
      ? ([
          ['Engins', `${m.nbLam} LAM${m.engins.trim() ? ` · ${m.engins.trim()}` : ''}`],
          ['PN', m.pn ? 'Mise en voie ou traversée d’un PN' : 'Aucun'],
        ] as [string, string][])
      : ([
          ['Bouclage', m.bouclage.trim() || '—'],
          ['Outils', m.outils.map((o) => OUTIL_S9[o]).join(' · ') || '—'],
        ] as [string, string][])),
    ['Date', `${dateFr(m.date)} · ${m.horaire === 'nuit' ? 'de nuit' : 'de jour'}`],
    [m.type === 'lam' ? 'Consigne LAM' : 'Fiche de travail', m.consigne || '—'],
    ['Chef de chantier (CCh)', m.cch || '—'],
    ['RPTx', m.rptx || '—'],
    ['Début de mission', m.debut ? h(m.debut) : 'Non noté'],
    ['Fin de mission', m.fin ? h(m.fin) : 'Non notée'],
    ...(m.debut && m.fin && m.fin >= m.debut ? ([['Durée', duree(m.fin - m.debut)]] as [string, string][]) : []),
    ['Dépêches', `${m.depeches.length}${m.type === 's9' ? ` · ${m.ttx} train(s) travaux passé(s)` : ''}`],
  ]);

  if (doc && m.lieu.ligne && m.lieu.pk !== null) {
    const label = `${m.type === 'lam' ? 'Mise en voie' : m.bouclage.trim() ? `Bouclage ${m.bouclage.trim()}` : 'Bouclage'} · PK ${fmtPk(m.lieu.pk)}`;
    const p = planSituation(doc, m.lieu.pk, { rayon: 1200, marques: [{ pk: m.lieu.pk, label, genre: 'ici' }] });
    if (p) {
      k.titre('Plan de situation', 100);
      k.plan(p, { ligne: fmtLine(m.lieu.ligne), pk: m.lieu.pk });
    }
  }

  k.titre('Carnet de dépêches');
  if (m.depeches.length) {
    k.table(
      ['Heure', 'Avec', 'Objet', 'N° reçu', 'N° donné'],
      [...m.depeches]
        .sort((a, b) => a.t - b.t)
        .map((d) => [h(d.t), d.avec, `${d.objet}${d.annulee ? ` (annulée à ${h(d.annulee)})` : ''}`, d.recu || '—', d.donne || '—']),
      { widths: { 0: 16, 1: 18, 3: 18, 4: 19 } },
    );
  } else {
    k.note('Aucune dépêche notée.', { taille: 9 });
  }

  const evts = evenementsLam(m).filter((e) => e.type !== 'depeche');
  if (evts.length) {
    k.titre('Événements');
    k.table(
      ['Heure', 'Type', 'Événement'],
      evts.map((e) => [h(e.t), TYPE_EVT[e.type], `${e.texte}${e.note ? ` (${e.note})` : ''}`]),
      { widths: { 0: 16, 1: 30 } },
    );
  }

  k.titre('Signatures', 56);
  k.signatures([
    {
      titre: TYPE_MISSION[m.type],
      nom: info.agent,
      png: info.signature,
      quand: info.signeA ? `${dateHeure(info.signeA)}` : null,
    },
    { titre: m.type === 's9' ? 'RPTx ou CCh' : 'Chef de chantier (CCh)', nom: m.type === 's9' ? m.rptx || m.cch : m.cch },
  ]);

  return k.fichier(nomPdf(`Journal-${m.type === 'lam' ? 'AP-LAM' : 'AP-S9'}`, m.type === 's9' ? m.bouclage : m.lieu.lieu, info.cree));
}
