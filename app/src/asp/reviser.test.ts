import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: Map<string, string>;
beforeEach(() => {
  vi.resetModules();
  store = new Map();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

describe('« Réviser 5 min »', () => {
  it('10 questions : mes erreurs d’abord, puis les jamais vues, les déjà sues en dernier', async () => {
    const { questionsDe, questionsSeance, noterReponse } = await import('./quizStats');
    const qs = questionsDe('asp');
    noterReponse('asp', qs[0].id, false);
    noterReponse('asp', qs[1].id, false);
    for (const q of qs.slice(2)) noterReponse('asp', q.id, true);
    noterReponse('asp', qs[2].id, false);
    // Il reste 3 erreurs ; tout le reste est su : la séance commence par les 3 erreurs.
    const s = questionsSeance('asp');
    expect(s).toHaveLength(10);
    expect(new Set(s.slice(0, 3).map((q) => q.id))).toEqual(new Set([qs[0].id, qs[1].id, qs[2].id]));
    expect(new Set(s.map((q) => q.id)).size).toBe(10);
  });

  it('sans rien noté : 10 questions jamais vues', async () => {
    const { questionsSeance } = await import('./quizStats');
    expect(questionsSeance('pn')).toHaveLength(10);
  });
});

describe('progression du mémo et des cas pratiques', () => {
  it('une fiche ouverte deux fois compte une fois, par mission', async () => {
    const { marquer } = await import('./progres');
    marquer('memo', 'asp', 'outillage');
    marquer('memo', 'asp', 'outillage');
    marquer('memo', 'pn', 'boitier');
    expect(JSON.parse(store.get('asp-memo-vus-asp')!)).toEqual(['outillage']);
    expect(JSON.parse(store.get('asp-memo-vus-pn')!)).toEqual(['boitier']);
  });
});
