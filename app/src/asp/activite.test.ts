import { describe, expect, it } from 'vitest';
import { missionAOuvrir } from './activite';

describe('mission du jour en un toucher', () => {
  const now = Date.parse('2026-12-01T02:00:00');
  const e = (niveau: string, date = '2026-12-01', maj = now) => ({ niveau, date, maj });
  it('une seule mission en cours aujourd’hui : on l’ouvre', () => {
    expect(missionAOuvrir({ asp: e('en-place'), pn: null, lam: null }, '2026-12-01', now)).toBe('asp');
    expect(missionAOuvrir({ asp: null, pn: e('attente', '2026-11-30', now - 3 * 3600_000), lam: e('fini') }, '2026-12-01', now)).toBe('pn');
  });
  it('rien en cours, mission finie, d’un autre jour ou deux en cours : accueil général', () => {
    expect(missionAOuvrir({ asp: null, pn: null, lam: null }, '2026-12-01', now)).toBeNull();
    expect(missionAOuvrir({ asp: e('fini'), pn: null, lam: null }, '2026-12-01', now)).toBeNull();
    expect(missionAOuvrir({ asp: e('attente', '2026-11-20', now - 9 * 86_400_000), pn: null, lam: null }, '2026-12-01', now)).toBeNull();
    expect(missionAOuvrir({ asp: e('attente'), pn: e('en-place'), lam: null }, '2026-12-01', now)).toBeNull();
  });
});
