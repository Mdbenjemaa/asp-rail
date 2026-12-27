import { describe, expect, it } from 'vitest';
import { agentsConcernes, alertesDocuments, chantierVisible, lecteurs, nomPropre, texteLecteurs, typeFichier, type DocChantierAdmin, type DocumentAdmin, agentsDuChantier, signataires, texteSignataires } from './docs';
import type { Code } from './donnees';

const NOW = Date.parse('2026-12-07T10:00:00+01:00');
const code = (id: string, nom: string, x: Partial<Code> = {}): Code => ({ id, code: 'ABCDEFGH', nom, cree_le: '2026-01-01T00:00:00Z', coupe_le: null, derniere_utilisation: null, ...x });
const chantier = (x: Partial<DocChantierAdmin> = {}): DocChantierAdmin => ({
  id: 'ch1',
  entreprise_id: 'e1',
  nom: 'RVB Démo',
  ligne: '830000',
  lieu: null,
  du: '2026-11-01',
  au: '2027-03-01',
  cree_le: '2026-11-01T08:00:00Z',
  cree_par: null,
  range_le: null,
  ...x,
});
const doc = (x: Partial<DocumentAdmin> = {}): DocumentAdmin => ({
  id: 'd1',
  entreprise_id: 'e1',
  chantier_id: 'ch1',
  code_id: null,
  categorie: 'isf',
  titre: 'ISF n° 2',
  reference: null,
  valide_du: null,
  valide_au: null,
  chemin: 'e1/chantiers/ch1/x.pdf',
  nom_fichier: 'x.pdf',
  type: 'application/pdf',
  taille: 1000,
  remplace_id: null,
  ajoute_par: 'admin@exemple.fr',
  par_agent: false,
  cree_le: '2026-12-01T08:00:00Z',
  retire_le: null,
  ...x,
});

describe('fiches chantier (admin)', () => {
  it('une fiche est montrée aux agents jusqu’à 7 jours après la fin du chantier, et plus du tout une fois rangée', () => {
    expect(chantierVisible(chantier(), '2026-12-07')).toBe(true);
    expect(chantierVisible(chantier({ au: null }), '2026-12-07')).toBe(true);
    expect(chantierVisible(chantier({ au: '2026-11-30' }), '2026-12-07')).toBe(true);
    expect(chantierVisible(chantier({ au: '2026-11-29' }), '2026-12-07')).toBe(false);
    expect(chantierVisible(chantier({ range_le: '2026-12-01T00:00:00Z' }), '2026-12-07')).toBe(false);
  });

  it('qui a lu, qui n’a pas lu : les codes actifs, sans les codes démo, coupés ou finis', () => {
    const codes = [code('a', 'Léa Durand'), code('b', 'Paul Martin'), code('c', 'Démo', { demo: true }), code('d', 'Coupé', { coupe_le: '2026-12-01T00:00:00Z' }), code('e', 'Fini', { expire_le: '2026-12-06T00:00:00Z' })];
    const agents = agentsConcernes(codes, NOW);
    expect(agents.map((c) => c.id)).toEqual(['a', 'b']);
    const l = lecteurs('d1', [{ document_id: 'd1', code_id: 'b', nom: 'Paul Martin', lu_le: '2026-12-02T19:41:00Z' }, { document_id: 'autre', code_id: 'a', nom: 'Léa Durand', lu_le: '2026-12-02T19:41:00Z' }], agents);
    expect(l.lu.map((x) => x.nom)).toEqual(['Paul Martin']);
    expect(l.pasLu.map((x) => x.nom)).toEqual(['Léa Durand']);
    expect(texteLecteurs(l)).toBe('Lu par 1 sur 2');
    expect(texteLecteurs({ lu: [1, 2], pasLu: [] })).toBe('Lu par tous (2)');
    expect(texteLecteurs({ lu: [], pasLu: [] })).toBe('Aucun agent inscrit');
  });

  it('agents d’un chantier : ses inscrits actifs ; qui a signé, qui pas encore', () => {
    const codes = [code('a', 'Léa Durand'), code('b', 'Paul Martin'), code('c', 'Coupé', { coupe_le: '2026-12-01T00:00:00Z' }), code('d', 'Ailleurs')];
    const m = (chantier_id: string, code_id: string, responsable = false) => ({ chantier_id, code_id, entreprise_id: 'e', responsable, ajoute_le: '2026-12-01T00:00:00Z' });
    const agents = agentsDuChantier('ch1', [m('ch1', 'a', true), m('ch1', 'b'), m('ch1', 'c'), m('ch2', 'd')], codes, NOW);
    expect(agents.map((c) => c.id)).toEqual(['a', 'b']);
    const s = signataires('d1', [{ document_id: 'd1', code_id: 'a', nom: 'Léa Durand', signe_le: '2026-12-02T19:41:00Z' }], agents);
    expect(s.signe.map((x) => x.nom)).toEqual(['Léa Durand']);
    expect(s.pasSigne.map((x) => x.nom)).toEqual(['Paul Martin']);
    expect(texteSignataires(s)).toBe('Signé par 1 sur 2');
    expect(texteSignataires({ signe: [1], pasSigne: [] })).toBe('Signé par tous (1)');
    expect(texteSignataires({ signe: [], pasSigne: [] })).toBe('Aucun agent inscrit');
  });

  it('« À surveiller » : dossier personnel périmé (urgent) ou à renouveler, document de chantier périmé', () => {
    const codes = [code('a', 'Léa Durand'), code('z', 'Démo', { demo: true })];
    const docs = [
      doc({ id: 'p1', chantier_id: null, code_id: 'a', categorie: 'habilitation', titre: 'Carte TES', valide_au: '2026-12-04' }),
      doc({ id: 'p2', chantier_id: null, code_id: 'a', categorie: 'emprise', titre: 'Accès emprises', valide_au: '2026-12-27' }),
      doc({ id: 'p3', chantier_id: null, code_id: 'a', categorie: 'habilitation', titre: 'SECUFER', valide_au: '2028-01-01' }),
      doc({ id: 'p4', chantier_id: null, code_id: 'z', categorie: 'habilitation', titre: 'Démo', valide_au: '2026-01-01' }),
      doc({ id: 'c1', titre: 'PPSPS', valide_au: '2026-12-01' }),
      doc({ id: 'c2', chantier_id: 'ch2', titre: 'ISF rangée', valide_au: '2026-12-01' }),
    ];
    const a = alertesDocuments([chantier(), chantier({ id: 'ch2', range_le: '2026-12-02T00:00:00Z' })], docs, codes, NOW);
    expect(a).toEqual([
      { niveau: 1, texte: 'Carte TES (Léa Durand) : périmé depuis le 04/12/2026', code: 'a' },
      { niveau: 2, texte: 'Accès emprises (Léa Durand) : fin de validité dans 20 jours', code: 'a' },
      { niveau: 2, texte: 'PPSPS (RVB Démo) : périmé depuis le 01/12/2026, dépose la nouvelle version', docChantier: 'ch1' },
    ]);
  });

  it('noms de fichiers sûrs dans le stockage, types acceptés', () => {
    expect(nomPropre('ISF n°3 LTV (version 2).pdf')).toBe('ISF-n-3-LTV-version-2-.pdf');
    expect(nomPropre('Électricité été.pdf')).toBe('Electricite-ete.pdf');
    expect(nomPropre('///')).toBe('document');
    expect(typeFichier({ type: 'application/pdf', name: 'a' })).toBe('application/pdf');
    expect(typeFichier({ type: '', name: 'A.PDF' })).toBe('application/pdf');
    expect(typeFichier({ type: 'image/heic', name: 'IMG_1.HEIC' })).toBe('image/jpeg');
    expect(typeFichier({ type: 'image/png', name: 'plan.png' })).toBe('image/png');
    expect(typeFichier({ type: 'application/msword', name: 'a.doc' })).toBeNull();
  });
});
