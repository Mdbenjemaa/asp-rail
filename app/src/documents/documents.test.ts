import { describe, expect, it } from 'vitest';
import { aGarder, aLire, alertes, aSigner, etatChantier, lireChantier, lireDoc, parCategorie, texteAlertes, textePeriode, texteSuivi, texteTaille, trierChantiers, validite, type ChantierDocs, type DocAgent } from './documents';

const doc = (o: Partial<DocAgent>): DocAgent => ({
  id: 'd',
  chantier_id: 'c1',
  categorie: 'isf',
  titre: 'ISF',
  reference: null,
  valide_du: null,
  valide_au: null,
  nom_fichier: 'isf.pdf',
  type: 'application/pdf',
  taille: 1000,
  remplace: false,
  ajoute_par: 'admin@exemple.fr',
  par_agent: false,
  cree_le: '2026-12-01T10:00:00Z',
  lu_le: null,
  par_responsable: false,
  a_signer: false,
  signe_le: null,
  ...o,
});
const chantier = (id: string, documents: DocAgent[]): ChantierDocs => ({ id, nom: id, ligne: null, lieu: null, du: null, au: null, responsable: false, inscrit: true, responsables: [], formations: [], photos: [], documents, membres: [] });

describe('documents', () => {
  it('validité : périmé, dernier jour, bientôt (30 jours), valable, sans date', () => {
    expect(validite('2026-12-06', '2026-12-07')).toMatchObject({ niveau: 'perime', texte: 'Périmé depuis le 06/12/2026' });
    expect(validite('2026-12-07', '2026-12-07')).toMatchObject({ niveau: 'bientot', jours: 0 });
    expect(validite('2027-01-06', '2026-12-07')).toMatchObject({ niveau: 'bientot', jours: 30, texte: 'Fin de validité dans 30 jours (le 06/01/2027)' });
    expect(validite('2026-12-08', '2026-12-07')?.texte).toBe('Fin de validité dans 1 jour (le 08/12/2026)');
    expect(validite('2027-03-13', '2026-12-07')).toMatchObject({ niveau: 'ok', texte: 'Valable jusqu’au 13/03/2027' });
    expect(validite(null, '2026-12-07')).toBeNull();
    // Passage à l'heure d'été : le compte de jours reste juste.
    expect(validite('2027-04-01', '2027-03-20')?.jours).toBe(12);
  });

  it('à lire : seulement les documents de chantier pas encore lus', () => {
    expect(aLire(doc({}))).toBe(true);
    expect(aLire(doc({ lu_le: '2026-12-02T08:00:00Z' }))).toBe(false);
    expect(aLire(doc({ chantier_id: null, categorie: 'habilitation' }))).toBe(false);
  });

  it('rangés par catégorie dans l’ordre (ISF avant CSF), les plus récents d’abord', () => {
    const g = parCategorie([
      doc({ id: 'a', categorie: 'csf' }),
      doc({ id: 'b', categorie: 'isf', cree_le: '2026-11-01T00:00:00Z' }),
      doc({ id: 'c', categorie: 'isf', cree_le: '2026-12-05T00:00:00Z' }),
    ]);
    expect(g.map((x) => x.nom)).toEqual(['ISF', 'CSF']);
    expect(g[0].docs.map((d) => d.id)).toEqual(['c', 'b']);
    expect(parCategorie([doc({ chantier_id: null, categorie: 'emprise' })], true)[0].nom).toBe('Accès aux emprises');
  });

  it('alertes : à lire dans les chantiers suivis seulement, dossier personnel périmé ou bientôt', () => {
    const chantiers = [chantier('suivi', [doc({ id: '1' }), doc({ id: '2', lu_le: 'x', valide_au: '2026-12-01' })]), chantier('autre', [doc({ id: '3' })])];
    const perso = [doc({ id: 'p1', chantier_id: null, categorie: 'habilitation', valide_au: '2026-12-20' }), doc({ id: 'p2', chantier_id: null, categorie: 'emprise', valide_au: '2026-11-30' })];
    const a = alertes(chantiers, perso, ['suivi'], '2026-12-07');
    expect(a).toEqual({ aSigner: 0, aLire: 1, perimesChantier: 1, perimesPerso: 1, bientotPerso: 1 });
    expect(texteAlertes(a)).toBe('1 document à lire · 1 document personnel périmé · 1 à renouveler bientôt · 1 document de chantier périmé');
    expect(texteAlertes({ aSigner: 0, aLire: 0, perimesChantier: 0, perimesPerso: 0, bientotPerso: 0 })).toBeNull();
  });

  it('à signer : chantiers (suivis ou non) et dossier ; un document à signer ne compte pas « à lire »', () => {
    const chantiers = [chantier('suivi', [doc({ id: '1', a_signer: true }), doc({ id: '2', a_signer: true, signe_le: 'x' })]), chantier('autre', [doc({ id: '3', a_signer: true })])];
    const perso = [doc({ id: 'p1', chantier_id: null, categorie: 'emprise', a_signer: true })];
    expect(aSigner(chantiers[0].documents[0])).toBe(true);
    expect(aLire(chantiers[0].documents[0])).toBe(false);
    const a = alertes(chantiers, perso, ['suivi'], '2026-12-07');
    expect(a.aSigner).toBe(3);
    expect(a.aLire).toBe(0);
    expect(texteAlertes(a)).toBe('3 documents à signer');
  });

  it('suivi du responsable : signé ou lu par combien d’agents', () => {
    const suivi = [
      { code_id: 'a', lu_le: 'x', signe_le: 'x' },
      { code_id: 'b', lu_le: 'x', signe_le: null },
      { code_id: 'c', lu_le: null, signe_le: null },
    ];
    expect(texteSuivi(doc({ a_signer: true, suivi }))).toEqual({ texte: 'Signé par 1 sur 3', reste: 2 });
    expect(texteSuivi(doc({ suivi }))).toEqual({ texte: 'Lu par 2 sur 3', reste: 1 });
    expect(texteSuivi(doc({ suivi: suivi.slice(0, 1) }))).toEqual({ texte: 'Lu par tous (1)', reste: 0 });
    expect(texteSuivi(doc({ suivi: [] }))?.texte).toBe('Aucun agent inscrit');
    expect(texteSuivi(doc({}))).toBeNull();
  });

  it('gardés sur le téléphone : chantiers suivis et dossier personnel ; chantiers suivis en tête', () => {
    const chantiers = [chantier('a', [doc({ id: 'x' })]), chantier('b', [doc({ id: 'y' })])];
    expect(aGarder(chantiers, [doc({ id: 'p', chantier_id: null })], ['b']).map((d) => d.id)).toEqual(['y', 'p']);
    expect(trierChantiers(chantiers, ['b']).map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('textes : taille, période', () => {
    expect(texteTaille(1_258_291)).toBe('1,2 Mo');
    expect(texteTaille(350_000)).toBe('342 ko');
    expect(textePeriode({ du: '2026-10-05', au: '2027-03-13' })).toBe('du 05/10/2026 au 13/03/2027');
    expect(textePeriode({ du: null, au: null })).toBeNull();
  });

  it('lecture prudente de ce que renvoie le serveur', () => {
    expect(lireDoc({ id: 'a', titre: 'T', categorie: 'isf', nom_fichier: 'f.pdf', cree_le: 'x', type: 'text/html', taille: 'gros' })).toMatchObject({ type: 'application/pdf', taille: 0, lu_le: null });
    expect(lireDoc({ id: 'a' })).toBeNull();
    expect(lireDoc(null)).toBeNull();
    const d = lireDoc({ id: 'a', titre: 'T', categorie: 'autre', nom_fichier: 'f.pdf', cree_le: 'x', a_signer: true, signe_le: 'y', suivi: [{ code_id: 'c', lu_le: null }, null, { lu_le: 'x' }] });
    expect(d).toMatchObject({ a_signer: true, signe_le: 'y', par_responsable: false, suivi: [{ code_id: 'c', lu_le: null, signe_le: null }] });
    const c = lireChantier({ id: 'c', nom: 'Ch', responsable: true, documents: [{ id: 'a' }], membres: [{ id: 'm', nom: 'Léa', documents: [] }, { nom: 'sans id' }] });
    expect(c).toMatchObject({ responsable: true, documents: [], membres: [{ id: 'm', nom: 'Léa', responsable: false, documents: [] }] });
    expect(lireChantier({ id: 'c' })).toBeNull();
  });

  it('photos du chantier : à part des documents, gardées avec eux, jamais à lire', () => {
    const d = { chantier_id: 'c', titre: 'T', nom_fichier: 'f', type: 'image/jpeg' };
    const c = lireChantier({ id: 'c', nom: 'Ch', documents: [{ ...d, id: 'p1', categorie: 'photo', cree_le: '1' }, { ...d, id: 'p2', categorie: 'photo', cree_le: '2' }, { ...d, id: 'x', categorie: 'plan', cree_le: '3' }] })!;
    expect(c.photos.map((x) => x.id)).toEqual(['p2', 'p1']);
    expect(c.documents.map((x) => x.id)).toEqual(['x']);
    expect(alertes([c], [], ['c'], '2026-12-25').aLire).toBe(1);
    expect(aGarder([c], [], ['c']).map((x) => x.id)).toEqual(['p2', 'p1', 'x']);
    // La copie du téléphone se relit pareil.
    expect(lireChantier(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });

  it('état d’un chantier : à venir, en cours, dernière semaine, terminé, sans dates', () => {
    const j = '2026-12-25';
    expect(etatChantier({ du: '2026-12-26', au: null }, j)).toMatchObject({ avant: 'Commence dans', valeur: '1 jour', pastille: 'À venir' });
    expect(etatChantier({ du: '2026-11-25', au: '2027-03-25' }, j)).toMatchObject({ avant: 'Se termine dans', valeur: '90 jours', jour: '25/03/2027', pastille: 'En cours' });
    expect(etatChantier({ du: null, au: '2027-01-01' }, j)).toMatchObject({ valeur: '7 jours', pastille: 'Dernière semaine' });
    expect(etatChantier({ du: null, au: j }, j)).toMatchObject({ avant: 'Se termine', valeur: 'aujourd’hui' });
    expect(etatChantier({ du: null, au: '2026-12-23' }, j)).toMatchObject({ valeur: '2 jours', pastille: 'Terminé' });
    expect(etatChantier({ du: j, au: null }, j)).toMatchObject({ avant: 'En cours depuis', valeur: '1 jour' });
    expect(etatChantier({ du: null, au: null }, j)).toBeNull();
  });

  it('fiche d’un chantier : formations, responsables ; consultée sans être inscrit, rien à lire ni à signer', () => {
    const d = { id: 'a', chantier_id: 'c', titre: 'T', categorie: 'isf', nom_fichier: 'f.pdf', cree_le: 'x' };
    const brut = { id: 'c', nom: 'Ch', responsables: ['Paul', 3], formations: [{ id: 'f', nom: 'SECUFER', detail: null }, { id: 'g' }, null], documents: [d, { ...d, id: 'b', a_signer: true }] };
    const mien = lireChantier(brut)!;
    expect(mien).toMatchObject({ inscrit: true, responsables: ['Paul'], formations: [{ id: 'f', nom: 'SECUFER', detail: null }] });
    expect(alertes([mien], [], ['c'], '2026-12-25')).toMatchObject({ aLire: 1, aSigner: 1 });
    const autre = lireChantier({ ...brut, inscrit: false })!;
    expect(autre.inscrit).toBe(false);
    expect(alertes([autre], [], ['c'], '2026-12-25')).toMatchObject({ aLire: 0, aSigner: 0 });
    // Une copie d'avant les fiches se relit sans erreur.
    expect(lireChantier({ id: 'c', nom: 'Ch', documents: [] })).toMatchObject({ inscrit: true, responsables: [], formations: [] });
  });
});
