import { describe, expect, it } from 'vitest';
import { aSigner, echeanceDe, libelle, pourMetier, retourEnRetard, texteEcheance, type Materiel } from './materiel';

const now = new Date(2026, 11, 1, 22, 0).getTime();
const base = { id: 'm', genre: 'equipement', nom: 'Pétards', numero: 'LOT-4471', metier: 'lam', modele: '', echeance: null, echeance_quoi: '', rendu_le: null, recu_le: null, retour_prevu: null, retour_confirme_le: null } as unknown as Materiel;

describe('matériel de l’agent', () => {
  it('échéance : dépassée, proche (30 jours), lointaine, rien si rendu', () => {
    expect(echeanceDe({ echeance: '2026-11-28', rendu_le: null }, now)).toEqual({ niveau: 'depassee', jours: -3 });
    expect(echeanceDe({ echeance: '2026-12-13', rendu_le: null }, now)).toEqual({ niveau: 'proche', jours: 12 });
    expect(echeanceDe({ echeance: '2027-03-01', rendu_le: null }, now)?.niveau).toBe('ok');
    expect(echeanceDe({ echeance: '2026-11-28', rendu_le: '2026-11-30' }, now)).toBeNull();
    expect(texteEcheance({ echeance: '2026-12-13', echeance_quoi: 'Péremption', rendu_le: null }, now)).toBe('Péremption : dans 12 jours');
    expect(texteEcheance({ echeance: '2026-11-30', echeance_quoi: '', rendu_le: null }, now)).toBe('Échéance : dépassée depuis 1 jour');
    expect(texteEcheance({ echeance: '2026-12-01', echeance_quoi: 'Contrôle', rendu_le: null }, now)).toBe('Contrôle : aujourd’hui');
  });
  it('à signer : réception, puis retour enregistré par l’administrateur', () => {
    expect(aSigner(base)).toBe('remise');
    expect(aSigner({ ...base, recu_le: 'x' })).toBeNull();
    expect(aSigner({ ...base, recu_le: 'x', rendu_le: '2026-12-01' })).toBe('retour');
    expect(aSigner({ ...base, recu_le: 'x', rendu_le: '2026-12-01', retour_confirme_le: 'y' })).toBeNull();
  });
  it('retour en retard, métier, libellé', () => {
    expect(retourEnRetard({ retour_prevu: '2026-11-30', rendu_le: null }, now)).toBe(true);
    expect(retourEnRetard({ retour_prevu: '2026-12-01', rendu_le: null }, now)).toBe(false);
    const l = [base, { ...base, id: 'v', metier: 'tous' }, { ...base, id: 'p', metier: 'pn' }] as Materiel[];
    expect(pourMetier(l, 'lam').map((m) => m.id)).toEqual(['m', 'v']);
    expect(libelle({ genre: 'vehicule', nom: 'Voiture', numero: 'AB-123-CD', modele: 'Renault Kangoo' })).toBe('Voiture · AB-123-CD · Renault Kangoo');
  });
});
