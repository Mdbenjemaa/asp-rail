/**
 * Journal de mission RSO en PDF : la mission et l'ISF, le plan de situation, les phases et leurs mesures, les
 * attestations reçues et rendues, les ARF délivrées et restituées, le carnet de dépêches, le journal et les signatures.
 * Chargé seulement à l'export.
 */
import type { LineDoc } from '../lib/data';
import { fmtLine } from '../lib/format';
import { creerPdf, nomPdf, type InfoExport } from '../lib/pdfKit';
import { planSituation } from '../lib/plan';
import { dateFr, dateHeure, duree, heureDans } from '../lib/temps';
import { casPhase, isfTexte, evenementsRso, nomPhase, nomRce, pkTexte, titreMissionRso, type MissionRso } from './mission';

const TYPE_EVT = { attestation: 'Attestation', arf: 'ARF', restitution: 'Restitution', depeche: 'Dépêche', note: 'Note', alea: 'Aléa', controle: 'Contrôle' } as const;

export function journalRsoPdf(m: MissionRso, info: InfoExport, doc: LineDoc | null): File {
  const titre = titreMissionRso(m);
  const h = (t: number) => heureDans(t, m.date);
  const zone = m.lieu.pkDebut !== null || m.lieu.pkFin !== null ? pkTexte(m.lieu.pkDebut, m.lieu.pkFin) : '';
  const k = creerPdf({
    titre: 'Journal de mission RSO',
    sousTitre: titre,
    ligne3: [zone, m.lieu.lieu, `${dateFr(m.date)} ${m.horaire === 'nuit' ? 'de nuit' : 'de jour'}`].filter(Boolean).join(' · '),
    info,
    pied: 'Aide à la mission : l’ISF, les attestations écrites (AVIC, AMHT, AAN, ARF) et les dépêches officielles font foi.',
  });

  k.titre('La mission');
  k.kv([
    ['Ligne', m.lieu.ligne ? `${fmtLine(m.lieu.ligne)}${m.lieu.ligneNom ? ` · ${m.lieu.ligneNom}` : ''}` : 'À préciser'],
    ['Chantier', [zone, m.lieu.lieu].filter(Boolean).join(' · ') || '—'],
    ['Date', `${dateFr(m.date)} · ${m.horaire === 'nuit' ? 'de nuit' : 'de jour'}`],
    ['ISF', [isfTexte(m) || '—', m.isfValidite.trim() && `validité ${m.isfValidite.trim()}`].filter(Boolean).join(' · ')],
    ['MOE travaux', m.moe || '—'],
    ['Présence', m.permanent ? 'En continu sur le chantier' : 'Non continue (prévu à l’ISF)'],
    ...(m.cumul.trim() ? ([['Cumul', m.cumul.trim()]] as [string, string][]) : []),
    ['RCE', m.rces.map((r) => `${nomRce(r)}${r.catenaire ? ' (spécialisée caténaire)' : ''}`).join(' ; ') || '—'],
    ['Début de mission', m.debut ? h(m.debut) : 'Non noté'],
    ['Fin de mission', m.fin ? h(m.fin) : 'Non notée'],
    ...(m.debut && m.fin && m.fin >= m.debut ? ([['Durée', duree(m.fin - m.debut)]] as [string, string][]) : []),
  ]);

  if (doc && m.lieu.ligne && m.lieu.pkDebut !== null) {
    const marques = [{ pk: m.lieu.pkDebut, label: `Début du chantier`, genre: 'ici' as const }];
    const p = planSituation(doc, m.lieu.pkDebut, { rayon: 1500, marques });
    if (p) {
      k.titre('Plan de situation', 100);
      k.plan(p, { ligne: fmtLine(m.lieu.ligne), pk: m.lieu.pkDebut });
    }
  }

  k.titre('Phases et mesures de l’ISF');
  k.table(
    ['Phase', 'Cas', 'Mesure', 'Voie', 'PK (ISF)'],
    m.phases.flatMap((ph, i) => {
      const cas = casPhase(ph);
      const c = cas === 'annonce' ? 'Annonce seule (AAN = autorisation)' : cas === 'arf' ? 'ARF obligatoire' : '—';
      return ph.mesures.length ? ph.mesures.map((x) => [nomPhase(ph, i), c, x.genre, x.voie || '?', pkTexte(x.pkDebut, x.pkFin)]) : [[nomPhase(ph, i), c, '—', '—', '—']];
    }),
    { widths: { 2: 18, 3: 14 } },
  );

  k.titre('Attestations reçues');
  if (m.attestations.length) {
    k.table(
      ['Reçue', 'Attestation', 'Voie', 'PK portés', 'Remise par', 'Rendue'],
      [...m.attestations].sort((a, b) => a.t - b.t).map((a) => [h(a.t), `${a.genre}${a.numero ? ` n° ${a.numero}` : ''}`, a.voie || '?', pkTexte(a.pkDebut, a.pkFin), a.de || '—', a.rendue ? h(a.rendue) : '—']),
      { widths: { 0: 15, 2: 12, 5: 15 } },
    );
  } else k.note('Aucune attestation notée.', { taille: 9 });

  k.titre('ARF délivrées');
  if (m.arfs.length) {
    k.table(
      ['Délivrée', 'RCE', 'Phase', 'N°', 'Limites', 'Restituée'],
      [...m.arfs]
        .sort((a, b) => a.t - b.t)
        .map((a) => {
          const ph = m.phases.find((x) => x.id === a.phase);
          return [
            h(a.t),
            nomRce(m.rces.find((r) => r.id === a.rce)),
            nomPhase(ph, ph ? m.phases.indexOf(ph) : 0),
            a.numero || '—',
            a.limites.map((l) => `V${l.voie} ${pkTexte(l.pkDebut, l.pkFin)}`).join('\n'),
            a.restituee ? h(a.restituee) : 'En cours',
          ];
        }),
      { widths: { 0: 15, 3: 12, 5: 16 } },
    );
  } else k.note('Aucune ARF délivrée.', { taille: 9 });

  k.titre('Carnet de dépêches');
  if (m.depeches.length) {
    k.table(
      ['Heure', 'Avec', 'Objet', 'N° reçu', 'N° donné'],
      [...m.depeches].sort((a, b) => a.t - b.t).map((d) => [h(d.t), d.avec, d.objet, d.recu || '—', d.donne || '—']),
      { widths: { 0: 16, 1: 20, 3: 18, 4: 19 } },
    );
  } else k.note('Aucune dépêche notée.', { taille: 9 });

  const evts = evenementsRso(m).filter((e) => e.type === 'note' || e.type === 'alea' || e.type === 'controle');
  if (evts.length) {
    k.titre('Aléas et notes');
    k.table(
      ['Heure', 'Type', 'Événement'],
      evts.map((e) => [h(e.t), TYPE_EVT[e.type], `${e.texte}${e.note ? ` (${e.note})` : ''}`]),
      { widths: { 0: 16, 1: 24 } },
    );
  }

  k.titre('Signatures', 56);
  k.signatures([
    { titre: 'RSO', nom: info.agent, png: info.signature, quand: info.signeA ? `${dateHeure(info.signeA)}` : null },
    { titre: 'Représentant de la MOE travaux', nom: m.moe },
  ]);

  return k.fichier(nomPdf('Journal-RSO', isfTexte(m) || m.lieu.lieu, info.cree));
}
