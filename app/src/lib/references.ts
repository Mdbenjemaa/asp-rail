/**
 * Documents d'après lesquels l'appli est faite, avec leur version : affichés à côté des calculs, des mémos et des
 * révisions, pour que l'agent sache sur quelle base il lit. Les textes SNCF Réseau en vigueur priment toujours.
 */
export const REFERENCES = {
  asp: { titre: 'support « TES M – compétence ASP »', version: 'S2MIH, v1.3 du 30/05/2023' },
  pn: { titre: 'support « Formation TES F – intervenant PN »', version: 'ETF' },
  lam: { titre: 'livret technique AP-LAM / AP-S9', version: 'version 2' },
  rso: { titre: 'programme de formation « Représentant de la sécurité opérationnelle – RSO »', version: 'Fer Expert' },
} as const;

export type RefId = keyof typeof REFERENCES;

/** « D’après le support … (version …) ». */
export const dApres = (r: RefId) => `D’après le ${REFERENCES[r].titre} (${REFERENCES[r].version})`;

/** Adresse où envoyer les erreurs de l'appli (PK, vitesse, signal) pour qu'elles soient corrigées. */
export const CONTACT_APPLI = 'contact@pkrail.fr';
