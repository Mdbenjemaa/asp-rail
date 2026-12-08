/**
 * Pour les tests seulement (jamais importé par l'appli) : un dispositif tout placé, un annonceur par sens au point
 * d'annonce, comme un ASP l'aurait fait à la main.
 */
import { cleSens, newId, type Agent, type Chantier } from './chantier';
import type { Resultat } from './rules';

export function unAnnonceurParSens(c: Chantier, r: Resultat): Chantier {
  const asp = c.agents.filter((a) => a.role === 'asp').map((a) => ({ ...a, surveille: [] }));
  const sensPresents = (['croissant', 'decroissant'] as const).filter((s) => r.voies.some((v) => v.sens === s));
  const annonceurs: Agent[] = sensPresents.map((s) => {
    const vs = r.voies.filter((v) => v.sens === s);
    const pa = vs.find((v) => v.pointAnnonce !== null)?.pointAnnonce ?? null;
    return { id: newId(), role: 'annonceur', nom: '', entreprise: c.entreprise, pk: pa, surveille: vs.map((v) => cleSens(v.voieId, v.sens)) };
  });
  return { ...c, agents: [...asp, ...annonceurs], p: { ...c.p, annonceur2Sens: false } };
}
