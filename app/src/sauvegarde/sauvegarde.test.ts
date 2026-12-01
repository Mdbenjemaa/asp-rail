import { describe, expect, it } from 'vitest';
import { aSauvegarder } from './sauvegarde';

describe('sauvegarde des missions en cours', () => {
  it('envoie le nouveau et le modifié, pas le brouillon ni le clôturé ; retire le clôturé et le supprimé', () => {
    const listes = {
      asp: [
        { id: 'c1', updated: 5 },
        { id: 'c2', updated: 9 },
        { id: 'c3', updated: 7, cloture: { le: 1 } },
        { id: 'c4', updated: 8, brouillon: true },
      ],
      pn: [{ id: 'p1', updated: 3 }],
      lam: [],
      chaine: [],
    };
    const envoye = { 'asp:c1': 5, 'asp:c2': 4, 'asp:c3': 6, 'lam:l9': 2 };
    const r = aSauvegarder(listes, envoye);
    expect(r.envoyer.map((x) => `${x.type}:${x.el.id}`)).toEqual(['asp:c2', 'pn:p1']);
    expect(r.retirer.sort()).toEqual(['asp:c3', 'lam:l9']);
  });
});
