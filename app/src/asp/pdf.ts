/**
 * PDF d'un chantier (A4), faits sur le téléphone avec jsPDF. Fiche CADA : chantier, plan de situation, plateforme,
 * délais, points d'annonce, dispositif, points à régler, check-lists et signatures. Compte rendu d'intervention :
 * début et fin de mission, dispositif, trains annoncés, incidents et observations, signatures de l'ASP et du
 * responsable. Chargé seulement quand on en a besoin.
 */
import type { LineDoc } from '../lib/data';
import { fmtLine, fmtPk } from '../lib/format';
import { creerPdf, nomPdf, type InfoExport, type Kit } from '../lib/pdfKit';
import { dateHeure, duree, heureDans } from '../lib/temps';
import { planSituation, rayonPour, type MarquePlan } from '../lib/plan';
import { ROLE_LABEL, SENS_FLECHE, SENS_LABEL, titreChantier, zoneTexte, effectifAnnonce, type Chantier, zoneAnnonce } from './chantier';
import { CHECKLISTS } from './checklists';
import { JALONS, durees, trainsParSens } from './deroule';
import { codesAgents, controlesDispositif, metres, pointsAnnonceAgent } from './dispositif';
import { surveilleTexte } from './partage';
import { outillageLabel, SITUATION_LABEL, type Particularites, type Resultat, type ResultatVoie } from './rules';
import { PARTICULARITES } from './textes';

/** « PK 27+800 (choisi par l'ASP ; minimum PK 28+268, 450 m) », ou le point calculé. */
function paTexte(v: ResultatVoie): string {
  if (v.pointAnnonce === null) return '?';
  if (!v.paChoisi) return `PK ${fmtPk(v.pointAnnonce)}`;
  const min = `minimum PK ${fmtPk(v.paCalcul ?? null)}, ${v.distanceCalcul} m`;
  return `PK ${fmtPk(v.pointAnnonce)} (choisi par l’ASP${v.manque ? ` : ${v.manque} m TROP PRÈS` : ''} ; ${min})`;
}

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

function particularitesTexte(p: Particularites): string {
  const on = PARTICULARITES.filter((x) => p[x.key]).map((x) => x.label);
  return on.length ? on.join(' ; ') : 'Aucune';
}

/** Plan de situation : zone de travail, points d'annonce et agents placés. */
function planChantier(k: Kit, c: Chantier, r: Resultat, ligne: LineDoc | null) {
  const z = zoneAnnonce(c);
  const codes = codesAgents(c.agents);
  if (ligne && c.ligne && z.debut !== null) {
    const fin = z.fin ?? z.debut;
    const milieu = (z.debut + fin) / 2;
    const marques: MarquePlan[] = [
      ...r.voies.filter((v) => v.pointAnnonce !== null).map((v) => ({ pk: v.pointAnnonce!, label: `Annonce ${v.voie} ${SENS_FLECHE[v.sens]}`, genre: 'annonce' as const })),
      ...c.agents.filter((a) => a.pk !== null && a.role !== 'asp').map((a) => ({ pk: a.pk!, label: codes.get(a.id) ?? '', genre: 'agent' as const })),
    ];
    const p = planSituation(ligne, milieu, {
      rayon: rayonPour(milieu, [z.debut, fin, ...marques.map((m) => m.pk)]),
      zone: [z.debut, fin],
      marques: [{ pk: milieu, label: `Chantier · PK ${fmtPk(z.debut)}${fin !== z.debut ? ` à ${fmtPk(fin)}` : ''}`, genre: 'ici' }, ...marques],
    });
    if (p) {
      k.titre('Plan de situation', 100);
      k.plan(p, { ligne: fmtLine(c.ligne), pk: milieu });
    }
  }
}

/** Fiche CADA, après le plan : plateforme, délais, points d'annonce, dispositif, points à régler, check-lists. */
function corpsCada(k: Kit, c: Chantier, r: Resultat) {
  const codes = codesAgents(c.agents);
  // Plateforme.
  k.titre('Plateforme');
  const place = { travail: 'Voie de travail', contigue: 'Contiguë', traversee: 'À traverser', hors: 'Hors annonce' } as const;
  k.table(
    ['Voie', 'Sens des circulations', 'Vitesse', 'Place', 'Statut'],
    c.voies.map((v) => [v.nom || '—', SENS_LABEL[v.sens], v.vitesse ? `${v.vitesse} km/h` : '?', place[v.role], v.interdite ? 'Interdite (DFV)' : 'Circulée']),
  );

  // Délais.
  k.titre('Délais');
  k.kv([
    ['Situation', SITUATION_LABEL[r.situation]],
    ['Outillage', outillageLabel(c.outillage)],
    ['Particularités', particularitesTexte({ ...c.p, nuit: c.horaire === 'nuit' })],
    ['Délai de dégagement', r.dd.retenu === null ? 'À saisir' : `${r.dd.retenu} s${r.dd.saisi !== r.dd.retenu ? ` (saisi : ${r.dd.saisi ?? '-'} s)` : ''}`],
    ['Marge de sécurité', `${r.ms.valeur} s · ${r.ms.raisons.join(' ')}`],
    ['Délai d’annonce', r.da === null ? 'À calculer' : `${r.da} s (DD + MS)`],
  ]);

  // Points d'annonce.
  k.titre('Distances et points d’annonce');
  if (r.exemption) k.note(`Annonce non obligatoire : ${r.exemption}`);
  if (r.voies.length) {
    k.table(
      ['Voie', 'Sens', 'Vitesse', 'Délai', 'Distance', 'Limite amont', 'Point d’annonce'],
      r.voies.map((v) => [
        v.voie,
        SENS_LABEL[v.sens],
        v.vitesse ? `${v.vitesse} km/h` : '?',
        `${v.da} s`,
        v.distance ? `${v.distance} m` : '?',
        v.limiteAmont === null ? '?' : `PK ${fmtPk(v.limiteAmont)}`,
        paTexte(v),
      ]),
    );
  } else {
    k.note('Aucune voie à annoncer.');
  }

  // Dispositif.
  k.titre(`Dispositif d’annonce (${effectifAnnonce(c)})`);
  k.table(
    ['', 'Rôle', 'Nom', 'Entreprise', 'Position', 'Surveille'],
    c.agents.map((a) => [codes.get(a.id) ?? '', ROLE_LABEL[a.role], a.nom || '—', a.entreprise || '—', a.pk === null ? '—' : `PK ${fmtPk(a.pk)}`, surveilleTexte(c, a.surveille) || '—']),
  );

  // Points à régler.
  const alertes = [...r.alertes, ...controlesDispositif(c, r)].filter((a) => a.niveau !== 'info');
  const erreursDd = r.dd.erreurs.map((t) => ({ niveau: 'stop' as const, texte: t }));
  const tout = [...erreursDd, ...alertes];
  if (tout.length) {
    k.titre('À régler et à vérifier');
    k.kv(tout.map((a) => [a.niveau === 'stop' ? 'À régler' : 'À vérifier', a.texte]));
  }

  // Check-lists.
  k.titre('Check-lists');
  k.table(
    null,
    CHECKLISTS.flatMap((l) => [[l.title, ''], ...l.items.map((i) => [c.checks[i.id] ? '[x]' : '[ ]', i.text])]),
    { widths: { 0: 14 } },
  );
}

export function fichePdf(c: Chantier, r: Resultat, info: InfoExport, ligne: LineDoc | null): File {
  const z = zoneAnnonce(c);
  const k = creerPdf({
    titre: 'Fiche CADA',
    sousTitre: titreChantier(c),
    ligne3: [c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null, zoneTexte(c), `${fmtDate(c.date)} ${c.horaire === 'nuit' ? 'de nuit' : 'de jour'}`].filter(Boolean).join(' · '),
    info,
    pied: 'Aide à la préparation : ne remplace ni le carnet CADA, ni l’AAn, ni les textes et consignes en vigueur. PK et vitesses à vérifier sur le terrain.',
  });

  // Chantier.
  k.titre('Chantier');
  k.kv([
    ['Ligne', c.ligne ? `${fmtLine(c.ligne)}${c.ligneNom ? ` · ${c.ligneNom}` : ''}` : 'À préciser'],
    ['Zone de travail', zoneTexte(c)],
    ...(c.type === 'mobile' && z.debut !== null ? ([['Zone sous annonce', `PK ${fmtPk(z.debut)} -> ${fmtPk(z.fin)} (${c.longueurAnnonce ?? '?'} m)`]] as [string, string][]) : []),
    ['Type de chantier', c.type === 'fixe' ? 'Fixe' : c.type === 'mobile' ? 'Mobile' : 'Itinérant'],
    ['Date', `${fmtDate(c.date)} · ${c.horaire === 'nuit' ? 'de nuit' : 'de jour'}`],
    ['Entreprise', c.entreprise || '—'],
    ['ASP', c.asp || '—'],
    ['Responsable du chantier', c.responsable || '—'],
    ['Effectif travaux', c.effectif === null ? '—' : String(c.effectif)],
    ['Effectif annonce', effectifAnnonce(c)],
  ]);

  // Plan de situation : zone de travail, points d'annonce et agents placés.
  planChantier(k, c, r, ligne);

  corpsCada(k, c, r);

  if (c.notes.trim()) {
    k.titre('Notes');
    k.note(c.notes.trim());
  }

  k.titre('Signatures', 56);
  k.signatures([
    {
      titre: 'ASP',
      nom: info.agent || c.asp,
      png: info.signature,
      quand: info.signeA ? `${new Date(info.signeA).toLocaleDateString('fr-FR')} à ${new Date(info.signeA).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : null,
    },
    { titre: 'Responsable du chantier', nom: c.responsable },
  ]);

  return k.fichier(nomPdf('CADA', titreChantier(c), info.cree));
}

const signeLe = (t: number | null) => (t ? dateHeure(t) : null);

/** Le chantier et les personnes, en tête du compte rendu et du dossier. */
function blocIntervention(k: Kit, c: Chantier, info: InfoExport) {
  k.titre('Intervention');
  k.kv([
    ['Ligne', c.ligne ? `${fmtLine(c.ligne)}${c.ligneNom ? ` · ${c.ligneNom}` : ''}` : 'À préciser'],
    ['Zone de travail', zoneTexte(c)],
    ['Type de chantier', c.type === 'fixe' ? 'Fixe' : c.type === 'mobile' ? 'Mobile' : 'Itinérant'],
    ['Date', `${fmtDate(c.date)} · ${c.horaire === 'nuit' ? 'de nuit' : 'de jour'}`],
    ['Entreprise', c.entreprise || '—'],
    ['ASP', info.agent || c.asp || '—'],
    ['Responsable du chantier', info.second?.nom || c.responsable || '—'],
    ['Effectif travaux', c.effectif === null ? '—' : String(c.effectif)],
    ['Effectif annonce', effectifAnnonce(c)],
  ]);
}

/** Ce qui s'est passé pendant l'intervention : début et fin de mission, durée, trains annoncés, incidents et observations. */
function corpsDeroule(k: Kit, c: Chantier, r: Resultat) {
  const d = c.deroule;
  const h = (t: number) => heureDans(t, c.date);
  // Horaires.
  k.titre('Horaires');
  k.table(
    ['Moment', 'Heure'],
    JALONS.map((j) => [j.titre, d.jalons[j.id] ? h(d.jalons[j.id]!) : j.manque.replace(/^n/, 'N')]),
    { widths: { 1: 40 } },
  );
  const ds = durees(d);
  if (ds.length) k.kv(ds.map((x) => [`Durée : ${x.titre.toLowerCase()}`, duree(x.ms)]));
  if (!d.jalons.leve) k.note('Fin de mission pas encore notée.');

  // Trains annoncés.
  const parSens = trainsParSens(c, r, d);
  k.titre(`Trains annoncés : ${d.trains.length}`);
  if (parSens.length) {
    k.table(
      ['Voie', 'Nombre', 'Heures'],
      parSens.map((x) => [x.nom, String(x.heures.length), x.heures.map(h).join(', ')]),
      { widths: { 1: 22 } },
    );
  } else {
    k.note('Aucun train noté pendant l’intervention.');
  }

  // Incidents et observations.
  const incidents = d.evenements.filter((e) => e.type === 'incident').length;
  k.titre(incidents ? `Incidents et observations (${incidents} incident${incidents > 1 ? 's' : ''})` : 'Incidents et observations');
  if (d.evenements.length) {
    k.table(
      ['Heure', 'Type', 'Description'],
      d.evenements.map((e) => [h(e.t), e.type === 'incident' ? 'Incident' : 'Observation', e.texte]),
      { widths: { 0: 24, 1: 28 } },
    );
  } else {
    k.note('Aucun incident ni observation noté.');
  }
}

/** Compte rendu d'intervention : ce qui s'est passé, avec le début et la fin de mission notés sur place. */
export function compteRenduPdf(c: Chantier, r: Resultat, info: InfoExport, ligne: LineDoc | null): File {
  const codes = codesAgents(c.agents);
  const k = creerPdf({
    titre: 'Compte rendu d’intervention',
    sousTitre: titreChantier(c),
    ligne3: [c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null, zoneTexte(c), `${fmtDate(c.date)} ${c.horaire === 'nuit' ? 'de nuit' : 'de jour'}`].filter(Boolean).join(' · '),
    info,
    pied: 'Compte rendu établi sur le téléphone de l’ASP, avec le début et la fin de mission notés sur place. Le carnet CADA et l’AAn font foi.',
  });

  // L'intervention.
  blocIntervention(k, c, info);

  corpsDeroule(k, c, r);

  // Le dispositif en place : plan, points d'annonce, agents.
  planChantier(k, c, r, ligne);

  // Dispositif.
  k.titre(`Dispositif d’annonce (${effectifAnnonce(c)})`);
  k.kv([
    ['Délai de dégagement', r.dd.retenu === null ? '—' : `${r.dd.retenu} s`],
    ['Marge de sécurité', `${r.ms.valeur} s`],
    ['Délai d’annonce', r.da === null ? '—' : `${r.da} s`],
  ]);
  if (r.exemption) k.note(`Annonce non obligatoire : ${r.exemption}`);
  if (r.voies.length) {
    k.table(
      ['Voie', 'Sens', 'Vitesse', 'Distance', 'Point d’annonce'],
      r.voies.map((v) => [v.voie, SENS_LABEL[v.sens], v.vitesse ? `${v.vitesse} km/h` : '?', v.distance ? `${v.distance} m` : '?', paTexte(v)]),
    );
  }
  k.table(
    ['', 'Rôle', 'Nom', 'Position', 'Surveille', 'À voir'],
    c.agents.map((a) => {
      const pas = pointsAnnonceAgent(c, r, a.id);
      const voir = pas.map((p) => (p.etat === 'au' ? `${p.titre} : au point` : p.etat === 'voir' ? `${p.titre} : ${metres(p.ecart)}` : `${p.titre} : au-delà`)).join(', ');
      return [codes.get(a.id) ?? '', ROLE_LABEL[a.role], a.nom || '—', a.pk === null ? '—' : `PK ${fmtPk(a.pk)}`, surveilleTexte(c, a.surveille) || '—', voir || '—'];
    }),
  );

  if (c.notes.trim()) {
    k.titre('Notes');
    k.note(c.notes.trim());
  }

  k.titre('Signatures', 56);
  k.signatures([
    { titre: 'ASP', nom: info.agent || c.asp, png: info.signature, quand: signeLe(info.signeA) },
    { titre: 'Responsable du chantier', nom: info.second?.nom || c.responsable, png: info.second?.signature ?? null, quand: signeLe(info.second?.signeA ?? null) },
  ]);

  return k.fichier(nomPdf('Compte-rendu', titreChantier(c), info.cree));
}

/**
 * Dossier de fin de mission (clôture) : tout le chantier dans un seul PDF. Le compte rendu de l'intervention, le plan,
 * puis la fiche CADA (plateforme, délais, points d'annonce, dispositif, check-lists), les notes et les signatures.
 */
export function dossierChantierPdf(c: Chantier, r: Resultat, info: InfoExport, ligne: LineDoc | null): File {
  const k = creerPdf({
    titre: 'Dossier de fin de mission',
    sousTitre: `Annonce · ${titreChantier(c)}`,
    ligne3: [c.ligne ? `Ligne ${fmtLine(c.ligne)}` : null, zoneTexte(c), `${fmtDate(c.date)} ${c.horaire === 'nuit' ? 'de nuit' : 'de jour'}`].filter(Boolean).join(' · '),
    info,
    pied: 'Dossier établi sur le téléphone de l’ASP à la clôture de la mission. Le carnet CADA et l’AAn font foi.',
  });
  blocIntervention(k, c, info);
  corpsDeroule(k, c, r);
  planChantier(k, c, r, ligne);
  corpsCada(k, c, r);
  if (c.notes.trim()) {
    k.titre('Notes');
    k.note(c.notes.trim());
  }
  k.titre('Signatures', 56);
  k.signatures([
    { titre: 'ASP', nom: info.agent || c.asp, png: info.signature, quand: signeLe(info.signeA) },
    { titre: 'Responsable du chantier', nom: info.second?.nom || c.responsable, png: info.second?.signature ?? null, quand: signeLe(info.second?.signeA ?? null) },
  ]);
  return k.fichier(nomPdf('Dossier', titreChantier(c), info.cree));
}
