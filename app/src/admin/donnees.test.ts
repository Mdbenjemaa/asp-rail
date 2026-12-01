import { describe, expect, it } from 'vitest';
import { bilan, resumer, statutAgent, VIDE, type Code, type DonneesAdmin, type PresenceAdmin } from './donnees';

const NOW = Date.parse('2026-11-30T22:30:00');
const iso = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const code = (id: string, nom: string, x: Partial<Code> = {}): Code => ({ id, code: 'ABCDEF23', nom, cree_le: iso(9000), coupe_le: null, derniere_utilisation: null, ...x });
const pres = (code_id: string, appareil: string, niveau: PresenceAdmin['niveau'], x: Partial<PresenceAdmin> = {}): PresenceAdmin => ({
  id: appareil, session_id: 's1', code_id, appareil, nom: code_id.toUpperCase(), tel: '', entreprise: 'ETF', activite: 'pn', titre: 'PN 26', etat: '', niveau, details: [],
  rejoint_le: iso(60), en_poste_depuis: niveau === 'en-place' ? iso(30) : null, maj: iso(1), ...x,
});
const base = (x: Partial<DonneesAdmin> = {}): DonneesAdmin => ({
  ...VIDE,
  sessions: [{ id: 's1', code: 'K7P3QX', nom: 'Traverses', cree_le: iso(120), expire_le: new Date(NOW + 60 * 60_000).toISOString(), coupe_le: null }],
  ...x,
});

describe('espace administrateur : états', () => {
  it('statut d’un agent : en poste, mission ouverte, en ligne, vu, coupé', () => {
    const d = base({ presences: [pres('a', 'tel-a', 'en-place'), pres('b', 'tel-b', 'attente')] });
    expect(statutAgent(code('a', 'A'), d, NOW)).toMatchObject({ k: 'en-poste', chantier: 'Traverses', texte: expect.stringMatching(/^En poste depuis \d\d:\d\d$/) });
    expect(statutAgent(code('b', 'B'), d, NOW)).toMatchObject({ k: 'mission', texte: 'Mission ouverte' });
    expect(statutAgent(code('c', 'C', { derniere_utilisation: iso(1) }), d, NOW).k).toBe('en-ligne');
    expect(statutAgent(code('c', 'C', { derniere_utilisation: iso(90) }), d, NOW).texte).toBe('Vu il y a 1 h');
    expect(statutAgent(code('c', 'C', { coupe_le: iso(5) }), d, NOW).k).toBe('coupe');
    expect(statutAgent(code('c', 'C'), d, NOW).texte).toBe('Pas encore utilisé');
  });
  it('chantier arrêté : ses présences ne comptent plus', () => {
    const d = base({ presences: [pres('a', 'tel-a', 'en-place')] });
    d.sessions[0].coupe_le = iso(1);
    expect(statutAgent(code('a', 'A'), d, NOW).k).toBe('jamais');
    expect(resumer(d, NOW)).toMatchObject({ enPoste: 0, surChantier: 0, chantiersOuverts: 0 });
  });
  it('tableau du jour : chiffres et alertes (silence, appel sans réponse, fin proche)', () => {
    const d = base({
      codes: [code('a', 'A', { derniere_utilisation: iso(0) }), code('b', 'B', { expire_le: new Date(NOW + 3 * 3600_000).toISOString() })],
      presences: [pres('a', 'tel-a', 'en-place'), pres('b', 'tel-b', 'attente', { maj: iso(25) })],
      appels: [{ id: 'x', session_id: 's1', par_nom: 'Chef', lance_le: iso(2), fin_le: new Date(NOW + 10 * 60_000).toISOString(), reponses: [{ appareil: 'tel-a', nom: 'A', repondu_le: iso(1) }] }],
    });
    const r = resumer(d, NOW);
    expect(r).toMatchObject({ enPoste: 1, surChantier: 2, enLigne: 1, chantiersOuverts: 1 });
    expect(r.alertes.map((a) => a.texte)).toEqual([
      'B : pas de nouvelles depuis 25 min (Traverses)',
      'Appel en cours sur « Traverses » : 1 sans réponse',
      expect.stringMatching(/^Le chantier « Traverses » s’arrête à \d\d:\d\d$/),
      'Le code de B finit dans 3 h',
    ]);
    expect(bilan(d.appels[0], d.presences).manquants.map((p) => p.appareil)).toEqual(['tel-b']);
  });
});

describe('alertes du matériel', () => {
  it('échéance dépassée ou proche, retour en retard, réception pas confirmée depuis plus de 2 jours', async () => {
    const { resumer: r, VIDE: V } = await import('./donnees');
    const now = new Date(2026, 11, 1, 22, 0).getTime();
    const m = (x: object) => ({ id: 'x', entreprise_id: 'e', code_id: 'k1', genre: 'equipement', nom: 'Pétards', numero: 'LOT-1', metier: 'lam', modele: '', km_remise: null, carte_carburant: '', etat_remise: 'bon', remis_le: '2026-11-20', retour_prevu: null, echeance: null, echeance_quoi: '', note: '', remise_par: '', recu_le: '2026-11-20T10:00:00Z', rendu_le: null, etat_retour: null, km_retour: null, retour_par: '', retour_confirme_le: null, cree_le: '', maj: '', ...x });
    const d = {
      ...V,
      codes: [{ id: 'k1', nom: 'Karim B.', code: 'KM7PQ2XZ', cree_le: '', coupe_le: null, derniere_utilisation: null, expire_le: null, hors_ligne_h: 720 }],
      materiel: [
        m({ id: 'a', echeance: '2026-11-28', echeance_quoi: 'Péremption' }),
        m({ id: 'b', nom: 'Voiture', numero: 'FX-217-KL', retour_prevu: '2026-11-30' }),
        m({ id: 'c', nom: 'Radio', numero: 'RP-1', recu_le: null, remis_le: '2026-11-27' }),
        m({ id: 'd', nom: 'Trompe', numero: 'TR-1', echeance: '2027-06-01' }),
      ],
    } as never;
    const a = r(d, now).alertes.filter((x) => x.materiel);
    expect(a.map((x) => [x.materiel, x.niveau])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 2],
    ]);
    expect(a[0].texte).toBe('Pétards LOT-1 (Karim B.) · Péremption : dépassée depuis 3 jours');
    expect(a[2].texte).toBe('Radio RP-1 : Karim B. n’a pas encore confirmé la réception');
  });
});
