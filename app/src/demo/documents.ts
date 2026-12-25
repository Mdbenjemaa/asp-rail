/**
 * Mode démo : documents fictifs (trois fiches de chantier : l'agent démo est responsable de la première, inscrit à la deuxième,
 * et consulte la troisième ; un dossier personnel) et
 * leurs fichiers, dessinés sur le téléphone. Rien ne part sur le réseau ; les noms, lieux et références sont inventés.
 */
import type { Categorie, DocAgent, Formation, MembreChantier } from '../documents/documents';

const jour = (now: number, n: number) => {
  const d = new Date(now + n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const iso = (t: number) => new Date(t).toISOString();

const lus = new Map<string, string>();
const signes = new Map<string, string>();
const retires = new Set<string>();
const ajoutes: DocAgent[] = [];
/** Ce que l'agent démo a partagé comme responsable (dans le chantier, ou à un agent fictif). */
const partages: (DocAgent & { agent: string | null })[] = [];
const FORMATIONS: Formation[] = [
  { id: 'demo-form-1', nom: 'SECUFER', detail: 'Tous les agents, avant le premier poste' },
  { id: 'demo-form-2', nom: 'Accueil au poste', detail: 'Le premier jour, avec le responsable' },
  { id: 'demo-form-3', nom: 'TES M', detail: 'Annonceurs et ASP' },
];
/** Formations de la fiche dont l'agent démo est responsable (il peut les changer). */
let formations: Formation[] = [...FORMATIONS];
let nFormation = FORMATIONS.length;
/** Agents fictifs du chantier dont l'agent démo est responsable. */
const MEMBRES = [
  { id: 'demo-moi', nom: 'Agent démo', responsable: true },
  { id: 'demo-agent-1', nom: 'Camille Démo', responsable: false },
  { id: 'demo-agent-2', nom: 'Sacha Exemple', responsable: false },
];

function d(o: Partial<DocAgent> & Pick<DocAgent, 'id' | 'categorie' | 'titre'>, now: number, joursAvant = 5): DocAgent {
  return {
    chantier_id: null,
    reference: null,
    valide_du: null,
    valide_au: null,
    nom_fichier: `${o.id}.pdf`,
    type: 'application/pdf',
    taille: 180_000,
    remplace: false,
    ajoute_par: 'admin@demo.exemple',
    par_agent: false,
    cree_le: iso(now - joursAvant * 86_400_000),
    lu_le: null,
    par_responsable: false,
    a_signer: false,
    signe_le: null,
    ...o,
  };
}

function donnees(now: number) {
  const c1 = 'demo-chantier-rvb';
  const c2 = 'demo-chantier-nuit';
  const avecLu = (x: DocAgent) => ({ ...x, lu_le: lus.get(x.id) ?? x.lu_le, signe_le: signes.get(x.id) ?? x.signe_le });
  // Le suivi que voit le responsable : l'agent démo, puis deux agents fictifs (l'un a tout lu et signé).
  const suivi = (x: DocAgent) => ({
    ...x,
    suivi: [
      { code_id: 'demo-moi', lu_le: x.lu_le, signe_le: x.signe_le },
      { code_id: 'demo-agent-1', lu_le: x.cree_le, signe_le: x.a_signer ? x.cree_le : null },
      { code_id: 'demo-agent-2', lu_le: null, signe_le: null },
    ],
  });
  const partagesVus = partages.filter((x) => !retires.has(x.id));
  const membres: MembreChantier[] = MEMBRES.map((m) => ({ ...m, documents: partagesVus.filter((x) => x.agent === m.id).map(avecLu) }));
  const chantiers = [
    {
      id: c1,
      nom: 'RVB Démo · Lieusaint – Melun',
      ligne: '830000',
      lieu: 'Entre Lieusaint et Melun',
      du: jour(now, -30),
      au: jour(now, 90),
      responsable: true,
      responsables: ['Agent démo'],
      formations,
      membres,
      documents: [
        d({ id: 'demo-accueil', chantier_id: c1, categorie: 'autre', titre: 'Accueil sécurité du chantier', a_signer: true, par_responsable: true, ajoute_par: 'Agent démo' }, now, 2),
        ...partagesVus.filter((x) => !x.agent),
        d({ id: 'demo-isf-2', chantier_id: c1, categorie: 'isf', titre: 'ISF n° 2 · Activité voie', reference: 'Indice 2', valide_au: jour(now, 90), remplace: true }, now, 1),
        d({ id: 'demo-isf-3', chantier_id: c1, categorie: 'isf', titre: 'ISF n° 3 · LTV', reference: 'Indice 1', valide_au: jour(now, 90), lu_le: iso(now - 9 * 86_400_000) }, now, 12),
        d({ id: 'demo-csf', chantier_id: c1, categorie: 'csf', titre: 'CSF du chantier', reference: 'Indice 1', lu_le: iso(now - 20 * 86_400_000) }, now, 25),
        d({ id: 'demo-ppsps', chantier_id: c1, categorie: 'ppsps', titre: 'PPSPS · Entreprise Démo', taille: 820_000 }, now, 25),
        d({ id: 'demo-pdp', chantier_id: c1, categorie: 'pdp', titre: 'Plan de prévention' }, now, 25),
        d({ id: 'demo-acces', chantier_id: c1, categorie: 'acces', titre: 'Livret des accès', reference: 'Version de novembre' }, now, 20),
        d({ id: 'demo-photo-1', chantier_id: c1, categorie: 'photo', titre: 'Voie 1, côté Melun', nom_fichier: 'photo-1.png', type: 'image/png', par_responsable: true, ajoute_par: 'Agent démo' }, now, 1),
        d({ id: 'demo-photo-2', chantier_id: c1, categorie: 'photo', titre: 'Accès du chantier', nom_fichier: 'photo-2.png', type: 'image/png' }, now, 3),
        d({ id: 'demo-situation', chantier_id: c1, categorie: 'plan', titre: 'Situation géographique', nom_fichier: 'situation.png', type: 'image/png', taille: 95_000 }, now, 20),
      ]
        .filter((x) => !retires.has(x.id))
        .map(avecLu)
        .map(suivi),
    },
    {
      id: c2,
      nom: 'Suite rapide Démo · nuit',
      ligne: '752000',
      lieu: null,
      du: jour(now, -10),
      au: jour(now, 45),
      responsable: false,
      responsables: ['Camille Démo'],
      formations: FORMATIONS.slice(0, 1),
      membres: [],
      documents: [
        d({ id: 'demo-isf-n1', chantier_id: c2, categorie: 'isf', titre: 'ISF n° 1 · Suite rapide', reference: 'Indice 1', valide_au: jour(now, 45) }, now, 8),
        d({ id: 'demo-pdp-2', chantier_id: c2, categorie: 'pdp', titre: 'Plan de prévention' }, now, 8),
      ].map(avecLu),
    },
    {
      id: 'demo-chantier-gare',
      nom: 'Quais Démo · gare de Melun',
      ligne: '830000',
      lieu: 'Gare de Melun',
      du: jour(now, -5),
      au: jour(now, 60),
      responsable: false,
      inscrit: false,
      responsables: ['Sacha Exemple'],
      formations: FORMATIONS.slice(0, 2),
      membres: [],
      documents: [d({ id: 'demo-gare-ppsps', chantier_id: 'demo-chantier-gare', categorie: 'ppsps', titre: 'PPSPS · Quais' }, now, 4)],
    },
  ];
  const perso = [
    d({ id: 'demo-tes', categorie: 'habilitation', titre: 'TES annonceur · carte', nom_fichier: 'carte-tes.png', type: 'image/png', taille: 120_000, valide_au: jour(now, 20) }, now, 300),
    d({ id: 'demo-secufer', categorie: 'habilitation', titre: 'SECUFER · attestation', valide_au: jour(now, 400) }, now, 200),
    d({ id: 'demo-emprise', categorie: 'emprise', titre: 'Autorisation d’accès aux emprises', reference: 'Groupement démo', valide_au: jour(now, -3) }, now, 360),
    d(
      { id: 'demo-emprise-2027', categorie: 'emprise', titre: 'Autorisation d’accès 2027', reference: 'Envoyée par le responsable', valide_au: jour(now, 380), a_signer: true, par_responsable: true, ajoute_par: 'Responsable démo' },
      now,
      1,
    ),
    ...ajoutes,
    ...partagesVus.filter((x) => x.agent === 'demo-moi'),
  ]
    .filter((x) => !retires.has(x.id))
    .map((x) => ({ ...x, signe_le: signes.get(x.id) ?? x.signe_le }));
  return { chantiers, perso };
}

/** Répond comme les fonctions du serveur (asp_docs, asp_doc_lu, asp_doc_retirer_perso), et au dépôt. */
export async function demoDocs(nom: string, corps: Record<string, unknown>, now = Date.now()): Promise<unknown> {
  switch (nom) {
    case 'asp_docs':
      return { ok: true, ...donnees(now) };
    case 'asp_doc_lu': {
      const id = String(corps.p_doc);
      if (!donnees(now).chantiers.some((c) => c.documents.some((x) => x.id === id))) return { ok: false, raison: 'document' };
      if (!lus.has(id)) lus.set(id, iso(now));
      return { ok: true, lu_le: lus.get(id) };
    }
    case 'asp_doc_signer': {
      const id = String(corps.p_doc);
      const { chantiers, perso } = donnees(now);
      const x = [...chantiers.flatMap((c) => c.documents), ...perso].find((y) => y.id === id);
      if (!x?.a_signer) return { ok: false, raison: 'document' };
      if (!signes.has(id)) signes.set(id, iso(now));
      if (x.chantier_id && !lus.has(id)) lus.set(id, iso(now));
      return { ok: true, signe_le: signes.get(id) };
    }
    case 'partager': {
      const agent = corps.agent ? String(corps.agent) : null;
      if (corps.remplace) retires.add(String(corps.remplace));
      partages.push({
        ...d(
          {
            id: `demo-partage-${partages.length + 1}`,
            chantier_id: agent ? null : String(corps.chantier),
            categorie: (corps.categorie as Categorie) ?? 'autre',
            titre: String(corps.titre || 'Document'),
            reference: corps.reference ? String(corps.reference) : null,
            valide_au: corps.valide_au ? String(corps.valide_au) : null,
            nom_fichier: String(corps.nom_fichier ?? 'document.pdf'),
            type: corps.type === 'image/jpeg' ? 'image/jpeg' : 'application/pdf',
            remplace: !!corps.remplace,
            a_signer: corps.a_signer === true,
            par_responsable: true,
            ajoute_par: 'Agent démo',
          },
          now,
          0,
        ),
        agent,
      });
      return { ok: true };
    }
    case 'asp_doc_formation_poser': {
      const x = { nom: String(corps.p_nom), detail: corps.p_detail ? String(corps.p_detail) : null };
      formations = corps.p_formation ? formations.map((f) => (f.id === corps.p_formation ? { ...f, ...x } : f)) : [...formations, { id: `demo-form-${++nFormation}`, ...x }];
      return { ok: true };
    }
    case 'asp_doc_formation_retirer':
      formations = formations.filter((f) => f.id !== corps.p_formation);
      return { ok: true };
    case 'retirer':
      retires.add(String(corps.doc));
      return { ok: true };
    case 'asp_doc_retirer_perso': {
      const id = String(corps.p_doc);
      const x = ajoutes.find((a) => a.id === id);
      if (!x) return { ok: false, raison: 'document' };
      retires.add(id);
      return { ok: true };
    }
    case 'deposer': {
      const x = d(
        {
          id: `demo-perso-${ajoutes.length + 1}`,
          categorie: corps.categorie === 'emprise' || corps.categorie === 'autre' ? corps.categorie : 'habilitation',
          titre: String(corps.titre ?? 'Document'),
          reference: corps.reference ? String(corps.reference) : null,
          valide_au: corps.valide_au ? String(corps.valide_au) : null,
          nom_fichier: String(corps.nom_fichier ?? 'document.pdf'),
          type: corps.type === 'image/jpeg' ? 'image/jpeg' : 'application/pdf',
          ajoute_par: 'Agent démo',
          par_agent: true,
        },
        now,
        0,
      );
      ajoutes.push(x);
      return x;
    }
  }
  return { ok: false, raison: 'donnees' };
}

/** Le fichier fictif d'un document : un PDF de deux pages, ou une image. */
export async function fichierDemo(doc: DocAgent): Promise<ArrayBuffer> {
  if (doc.type !== 'application/pdf') {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 600;
    const g = c.getContext('2d')!;
    g.fillStyle = '#eef2f7';
    g.fillRect(0, 0, 900, 600);
    g.strokeStyle = '#121a2b';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(40, 420);
    g.bezierCurveTo(260, 380, 520, 200, 860, 160);
    g.stroke();
    g.fillStyle = '#121a2b';
    g.font = 'bold 44px sans-serif';
    g.fillText(doc.titre.slice(0, 32), 40, 80);
    g.font = '28px sans-serif';
    g.fillText('Document fictif de démonstration', 40, 130);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    return (blob ?? new Blob()).arrayBuffer();
  }
  const { jsPDF } = await import('jspdf');
  const p = new jsPDF({ unit: 'mm', format: 'a4' });
  p.setFontSize(20);
  p.text(doc.titre, 20, 30);
  p.setFontSize(12);
  p.text(['Document fictif de démonstration (ASP Rail).', doc.reference ?? '', '', "Le vrai document est déposé par l'administrateur de ton entreprise."], 20, 45);
  p.addPage();
  p.setFontSize(12);
  p.text('Page 2 · suite du document fictif.', 20, 30);
  return p.output('arraybuffer');
}

/** À la sortie de la démo. */
export function remettreDocsDemo() {
  lus.clear();
  signes.clear();
  retires.clear();
  ajoutes.length = 0;
  partages.length = 0;
  formations = [...FORMATIONS];
}
