/** Cas pratiques RSO : remettre dans l'ordre les gestes d'une mission, d'après le programme de formation RSO. */
import type { ExerciceOrdre } from '../pn/ordre';

export const EXERCICES_RSO: ExerciceOrdre[] = [
  {
    id: 'rso-avant',
    titre: 'Avant les travaux',
    contexte: 'Tu es désigné RSO par l’organisateur : il t’a remis l’ISF.',
    etapes: [
      'Vérifier le numéro et la validité de l’ISF',
      'Réaliser ou suivre le briefing sécurité',
      'Se rendre au point de rendez-vous, passant gris porté',
      'Examiner avec les RCE l’application des mesures',
      'Vérifier le port des passants',
      'Recevoir les attestations prévues à l’ISF',
      'Délivrer l’ARF à chaque RCE',
    ],
    explication: 'L’ISF d’abord (jamais de travaux sans elle), puis le briefing, le contact avec les RCE et l’identification des acteurs. L’ARF vient en dernier, une fois toutes les attestations reçues.',
  },
  {
    id: 'rso-entonnoir',
    titre: 'Phase avec interdiction et mise hors tension',
    contexte: 'L’ISF prévoit pour la phase : AVIC voie 1, AMHT voie 1, AAN voie 2.',
    etapes: [
      'Demander la mise en place de l’annonce sur la voie 2',
      'Recevoir l’AVIC du CCh, ZCh mise en service',
      'Vérifier voie et PK de l’AVIC avec l’ISF',
      'Recevoir l’AMHT de l’agent caténaire',
      'Recevoir l’AAN de l’ASP',
      'Reporter sur l’ARF les PK les plus restrictifs',
      'Délivrer l’ARF par écrit au RCE',
    ],
    explication: 'Le RSO fonctionne comme un entonnoir : toutes les attestations d’abord, chacune vérifiée avec l’ISF, puis une ARF aux limites les plus restrictives.',
  },
  {
    id: 'rso-fin',
    titre: 'Fin des travaux',
    contexte: 'Les entreprises ont terminé. Ordre indicatif du support.',
    etapes: [
      'Se faire restituer l’ARF par chaque RCE (cadre C)',
      'Compléter le cadre C de l’AMHT',
      'Remettre l’AMHT à l’agent caténaire',
      'Donner la cessation de la voie par dépêche au CCh',
      'Remettre l’AAN à l’ASP, cadre C renseigné',
      'Raccompagner le personnel',
      'Organiser le débriefing',
    ],
    explication: 'Les ARF restituées prouvent que les travaux ont cessé : ce n’est qu’ensuite qu’on rend les protections (caténaire, voie, annonce).',
  },
  {
    id: 'rso-evolution',
    titre: 'Changement de phase',
    contexte: 'La phase 2 demande une mesure de protection différente de la phase 1.',
    etapes: [
      'Obtenir les attestations de la phase 2',
      'Délivrer l’ARF de la phase 2 au RCE',
      'Obtenir du RCE la cessation de l’ARF de la phase 1',
      'Noter l’évolution au journal',
    ],
    explication: 'Par principe, l’ARF de la phase 2 est remise avant la cessation de celle de la phase 1, sauf si le recouvrement du dispositif ne peut être assuré.',
  },
  {
    id: 'rso-ecart',
    titre: 'Entreprise au travail sans ARF',
    contexte: 'En arrivant, tu trouves une entreprise qui a déjà commencé, sans avoir reçu ton ARF.',
    etapes: [
      'Faire cesser l’activité dangereuse',
      'Rappeler les règles de sécurité de l’ISF',
      'Signaler l’anomalie au RCE',
      'Remonter l’information à l’organisateur',
      'Reprendre la procédure : attestations, puis ARF',
    ],
    explication: 'Le RSO a autorité pour autoriser ou non l’intervention : il ne cherche pas à arranger l’entreprise en s’affranchissant des règles.',
  },
  {
    id: 'rso-coupure',
    titre: 'Coupure d’urgence caténaire',
    contexte: 'Un agent est en danger près de la caténaire sous tension.',
    etapes: [
      'Appeler le RSS ou l’agent E',
      'Donner l’ordre : « Coupure d’urgence sur voie … au … pour … »',
      'Préciser le lieu : PK ou support, points remarquables',
      'Prendre les mesures d’urgence',
      'Rappeler l’agent pour lui dire les mesures prises',
    ],
    explication: 'L’agent qui a coupé ne peut pas rappeler : c’est à toi de te remettre en contact avec lui après les mesures d’urgence.',
  },
];
