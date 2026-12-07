import { describe, expect, it } from 'vitest';
import { aGarder, aLire, alertes, lireDoc, parCategorie, texteAlertes, textePeriode, texteTaille, trierChantiers, validite, type ChantierDocs, type DocAgent } from './documents';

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
  ...o,
});
const chantier = (id: string, documents: DocAgent[]): ChantierDocs => ({ id, nom: id, ligne: null, lieu: null, du: null, au: null, documents });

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
    expect(a).toEqual({ aLire: 1, perimesChantier: 1, perimesPerso: 1, bientotPerso: 1 });
    expect(texteAlertes(a)).toBe('1 document à lire · 1 document personnel périmé · 1 à renouveler bientôt · 1 document de chantier périmé');
    expect(texteAlertes({ aLire: 0, perimesChantier: 0, perimesPerso: 0, bientotPerso: 0 })).toBeNull();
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
  });
});
