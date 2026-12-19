/** Fiches réflexes RSO : écarts à l'ISF, danger grave et imminent, obstacle, litige. D'après le programme de formation RSO. */
import type { Etape } from '../asp/Reflexe';

export interface FicheAlea {
  id: string;
  titre: string;
  /** Danger (agir tout de suite) ou écart (faire cesser, rendre compte). */
  genre: 'danger' | 'ecart';
  etapes: Etape[];
  note?: string;
}

export const ALEAS_RSO: FicheAlea[] = [
  {
    id: 'danger',
    titre: 'Danger grave et imminent',
    genre: 'danger',
    etapes: [
      { cle: 'Faire cesser les travaux', detail: 'Arrêter toute tâche dangereuse, immédiatement.' },
      { cle: 'Mesures conservatoires', detail: 'Prendre les mesures conservatoires nécessaires.' },
      { cle: 'Alerter l’organisateur', detail: 'Lui seul pourra autoriser la reprise une fois le danger écarté.' },
    ],
  },
  {
    id: 'obstacle',
    titre: 'Obstacle ou danger sur la voie',
    genre: 'danger',
    etapes: [
      { cle: 'Informer SNCF Réseau', detail: 'Rapidement : RSS, AC, agent E…' },
      { cle: 'Coupure d’urgence', detail: '« Coupure d’urgence sur voie … au … (lieu), pour … (motif). Ici … au téléphone du PK … ». Lieu : PK ou numéro de support, points remarquables, gares ou postes voisins.' },
      { cle: 'Couverture d’obstacle', detail: 'Au-devant des trains : SAM présenté à la DCO et 3 pétards en quinconce à 30 m d’intervalle, ou torche à flamme rouge.' },
      { cle: 'Rappeler l’agent', detail: 'L’agent qui a coupé ne peut pas rappeler : remets-toi en contact pour lui dire les mesures prises.' },
    ],
  },
  {
    id: 'sans-arf',
    titre: 'Entreprise au travail sans ARF',
    genre: 'ecart',
    etapes: [
      { cle: 'Faire cesser l’activité', detail: 'Faire cesser l’activité dangereuse de l’entreprise.' },
      { cle: 'Rappeler l’ISF', detail: 'Rappeler les règles de sécurité prévues à l’ISF.' },
      { cle: 'Remonter à l’organisateur', detail: 'Ne pas chercher à arranger l’entreprise en s’affranchissant des règles de base de la sécurité.' },
    ],
  },
  {
    id: 'non-prevue',
    titre: 'Intervention non prévue à l’ISF',
    genre: 'ecart',
    etapes: [
      { cle: 'Faire cesser', detail: 'Seules les interventions prévues à l’ISF sont réalisées.' },
      { cle: 'Contacter l’organisateur', detail: 'Pour obtenir l’autorisation de cette nouvelle activité.' },
      { cle: 'Sinon, reporter', detail: 'En cas d’impossibilité, l’intervention est reportée.' },
    ],
  },
  {
    id: 'non-conforme',
    titre: 'Mesures non conformes à l’ISF',
    genre: 'ecart',
    etapes: [
      { cle: 'Ne pas autoriser', detail: 'Pas d’ARF tant que les mesures en place ne sont pas celles de l’ISF.' },
      { cle: 'Alerter la MOE', detail: 'Signaler les errements ou dérives par rapport aux prescriptions de l’ISF.' },
    ],
    note: 'Attestation aux limites plus courtes que l’ISF (perchage, PK de l’AVIC) : l’ARF porte les limites les plus restrictives, le travail n’est autorisé qu’entre elles.',
  },
  {
    id: 'sans-isf',
    titre: 'Pas d’ISF, ou ISF périmée',
    genre: 'ecart',
    etapes: [
      { cle: 'Aucun début des travaux', detail: 'En aucun cas l’intervention ne peut débuter sans ISF : ta responsabilité serait engagée.' },
      { cle: 'Appeler la MOE travaux', detail: 'Représentant de la MOE : obtenir la bonne ISF (version, période de validité).' },
    ],
  },
  {
    id: 'evolution',
    titre: 'Une mesure de protection évolue',
    genre: 'ecart',
    etapes: [
      { cle: 'Nouvelles attestations', detail: 'Obtenir les attestations des mesures de la nouvelle phase.' },
      { cle: 'Nouvelle ARF', detail: 'Délivrer une nouvelle ARF au RCE, avant la cessation de la précédente, sauf si le recouvrement ne peut être assuré.' },
      { cle: 'Cessation de l’ancienne', detail: 'Obtenir du RCE la cessation de l’ARF précédente (sauf ARF multiphases).' },
    ],
  },
  {
    id: 'non-respect',
    titre: 'Non-respect constaté',
    genre: 'ecart',
    etapes: [
      { cle: 'Signaler au RCE', detail: 'Accès au chantier, gabarit des dépôts provisoires, pistes et garages dégagés, engins et outillages (écran, limiteurs), EPI imposés par la coactivité.' },
      { cle: 'Renseigner l’organisateur', detail: 'Sur toutes les anomalies et incidents survenus.' },
    ],
  },
  {
    id: 'litige',
    titre: 'Litige avec une entreprise',
    genre: 'ecart',
    etapes: [
      { cle: 'Tenir sa position', detail: 'Représentant de l’organisateur, le RSO a autorité pour autoriser ou non l’intervention.' },
      { cle: 'Alerter le rédacteur de l’ISF', detail: 'Immédiatement.' },
    ],
  },
  {
    id: 'degradation',
    titre: 'Dégradations constatées',
    genre: 'ecart',
    etapes: [
      { cle: 'Prendre des photos', detail: 'Dans la mesure du possible.' },
      { cle: 'Aviser l’organisateur', detail: 'Rapport journalier…' },
    ],
  },
];
