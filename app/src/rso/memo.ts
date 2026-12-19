/**
 * Mémo RSO, reformulé d'après le programme de formation « Représentant de la sécurité opérationnelle – RSO »
 * (organisme de formation Fer Expert). L'ISF, la CSF, les textes SNCF Réseau en vigueur et les consignes locales
 * priment toujours.
 */
import type { MemoSection } from '../asp/memo';

export const MEMO_RSO: MemoSection[] = [
  {
    id: 'rso-role',
    titre: 'Le rôle du RSO',
    resume: 'Autoriser les entreprises, coordonner les mesures ferroviaires',
    blocs: [
      {
        t: 'p',
        text: 'Le représentant de la sécurité opérationnelle (RSO) est l’intermédiaire du ou des RCE sur le chantier. Il assure la bonne application des mesures de sécurité prévues à l’ISF pour chaque phase, et donne aux entreprises intervenantes l’autorisation de débuter l’opération.',
      },
      {
        t: 'list',
        items: [
          'Participer au briefing sécurité, ou être informé par la MOE des dispositions de l’ISF avant le début des travaux.',
          'Porter de façon visible un passant gris.',
          'Collationner les attestations de sécurité (AVIC, AMHT, AAN) et vérifier qu’elles sont cohérentes avec l’ISF.',
          'Autoriser le début des travaux des entreprises, SNCF Entrepreneur compris, si les mesures sont conformes à l’ISF.',
          'Mettre à jour les autorisations quand les conditions d’intervention évoluent, comme prévu à l’ISF.',
          'Arrêter toute tâche dangereuse et rendre compte à la MOE.',
          'Être présent en continu sur le chantier, sauf mention contraire de l’ISF.',
        ],
      },
      { t: 'warn', text: 'Si les mesures ne sont pas conformes, le RSO n’autorise pas le début des travaux et alerte la MOE des écarts par rapport à l’ISF.' },
      { t: 'p', text: 'Le RSO et son périmètre de surveillance sont désignés dans le document d’organisation. Pour une même opération, il peut y avoir plusieurs RSO.' },
    ],
  },
  {
    id: 'rso-habilitation',
    titre: 'Habilitation et équipement',
    resume: 'TES M ASP seul, TSAE RSO, passant gris, ISF, carnets',
    blocs: [
      {
        t: 'list',
        items: [
          'Aptitude physique et psychologique (degré 3) liée à la TES M.',
          'Formé et habilité à la mission TES M « ASP seul ».',
          'Formé et habilité à la mission de RSO (TSAE RSO).',
          'Titre inscrit au registre, valable 3 ans au plus.',
        ],
      },
      {
        t: 'kv',
        rows: [
          ['Sur soi', 'Passant gris'],
          ['Document', 'L’ISF (instruction de sécurité ferroviaire)'],
          ['Carnets', 'ARF, AVIC, AAN, AMHT'],
        ],
      },
      {
        t: 'p',
        text: 'Cumul possible avec les missions d’ASP, de surveillant travaux (surveillance technique…) ou d’agent d’activité (interdiction de circulation…).',
      },
    ],
  },
  {
    id: 'rso-coactivite',
    titre: 'Coactivité et décrets',
    resume: '94-1159 (CSPS) ou 92-158 (plan de prévention)',
    blocs: [
      {
        t: 'p',
        text: 'Coactivité : présence simultanée ou successive de salariés de plusieurs entreprises sur un même lieu de travail. Les risques interférents (importés et exportés) s’ajoutent aux risques propres de chaque entreprise.',
      },
      {
        t: 'list',
        items: [
          'Sur un chantier ferroviaire, deux coactivités : entre entreprises de travaux (PPSPS), et entre les travaux et l’exploitation du RFN (ISF).',
          'Le RSO intervient exclusivement pour limiter les risques dus à la coactivité travaux / exploitation du RFN.',
          'La mission RSO n’existe que dans le décret 94-1159 (coordination SPS, forte coactivité).',
          'Sous plan de prévention (décret 92-158), c’est le RSNCF qui coordonne, en tenant compte aussi des autres risques (incendie, chimique…).',
        ],
      },
      { t: 'warn', text: 'La combinaison des deux organisations est interdite pour une même opération.' },
      {
        t: 'kv',
        rows: [
          ['IC', 'Inspection commune (CSPS, MOE, établissement) : interférences avec l’exploitation'],
          ['VIC', 'Visite d’inspection commune sur site : coactivité entre entreprises'],
          ['ICP', 'Inspection commune préalable : seulement en décret 92-158'],
          ['PGC', 'Plan général de coordination, établi par le CSPS'],
          ['CSF', 'Consigne de sécurité ferroviaire, rédigée par l’établissement en activité'],
          ['ISF', 'Instruction de sécurité ferroviaire, rédigée par la MOE, déclinaison de la CSF'],
          ['PPSPS', 'Plan particulier de chaque entreprise (30 jours après la signature du contrat)'],
        ],
      },
    ],
  },
  {
    id: 'rso-isf',
    titre: 'Lire l’ISF',
    resume: 'Numéro, validité, interlocuteurs, mesures par phase',
    blocs: [
      {
        t: 'p',
        text: 'L’ISF est le document de travail principal du RSO. Établie par la MOE, elle découle de la CSF et décrit les mesures vis-à-vis du risque ferroviaire par unité de tâche, de lieu et de temps. Une CSF donne au moins une ISF.',
      },
      {
        t: 'list',
        items: [
          'Numéro de l’ISF : à reporter sur les ARF délivrées.',
          'Période de validité : à vérifier pour être sûr d’appliquer la bonne ISF (journalière, hebdomadaire, semaine ou week-end, unique…).',
          'Représentant de la MOE travaux : à appeler en cas d’imprévu ou de demande de modification de l’ISF.',
          'Acteurs, en particulier les RCE à qui le RSO distribuera les ARF.',
          '1re partie, organisation générale : accueil des entreprises, et présence permanente ou non du RSO.',
          '3e partie, mesures de sécurité par opération et par voie : ce qu’il faut pour que le RSO autorise l’opération, et la présence de mobiles travaux sur la ZCh.',
        ],
      },
      { t: 'warn', text: 'L’ISF ne peut pas être moins restrictive que la CSF. En aucun cas l’intervention ne peut débuter sans ISF : le RSO qui l’autoriserait engagerait sa responsabilité.' },
    ],
  },
  {
    id: 'rso-entonnoir',
    titre: 'Attestations : l’entonnoir',
    resume: 'AVIC, AMHT, AAN reçues → ARF délivrée',
    blocs: [
      { t: 'p', text: 'Le RSO fonctionne comme un entonnoir : il reçoit toutes les attestations prévues à l’ISF pour la phase, puis délivre une ARF au RCE.' },
      {
        t: 'table',
        head: ['Mesure', 'Attestation', 'Remise par'],
        rows: [
          ['Interdiction des circulations', 'AVIC (par écrit ou dépêche)', 'CCh ou agent d’activité, une fois la ZCh mise en service (bouclage fait)'],
          ['Mise hors tension caténaire', 'AMHT 9007 (par écrit)', 'Agent caténaire ou chargé de travaux CH3/CB3 PEC, caténaire consignée et perchée, après reconnaissance contradictoire avec le RCE'],
          ['Annonce des circulations', 'AAN (par écrit)', 'ASP ou RPAC, dispositif d’annonce en place'],
        ],
      },
      {
        t: 'list',
        items: [
          'AVIC : vérifier la correspondance des PK et de la voie avec l’ISF.',
          'AMHT : les limites du perchage peuvent être plus courtes que l’ISF. Le travail n’est alors autorisé que sur ces limites.',
          'AAN : c’est le RSO qui demande la mise en place de l’annonce, sauf quand l’annonce est la seule mesure (le RCE la demande).',
          'ARF : mettre les PK les plus restrictifs.',
        ],
      },
      { t: 'warn', text: 'Les échanges formalisés sont obligatoires dès qu’ils se font entre deux entreprises distinctes.' },
    ],
  },
  {
    id: 'rso-arf',
    titre: 'L’ARF',
    resume: 'Obligatoire dès une interdiction ou une mise hors tension',
    blocs: [
      { t: 'p', text: 'Autorisation d’engagement de la zone à risques ferroviaires. Le RSO est le seul agent autorisé à la délivrer, par écrit, à chaque RCE.' },
      {
        t: 'list',
        items: [
          'Obligatoire dès qu’il y a une mise hors tension caténaire ou une interdiction des circulations.',
          'Le RCE n’autorise son personnel à engager la zone qu’une fois l’ARF reçue.',
          'Dès qu’une mesure de protection évolue, le RSO délivre une nouvelle ARF et obtient du RCE la cessation de la précédente (sauf ARF multiphases).',
          'Par principe, l’ARF de la phase 2 est remise avant la cessation de celle de la phase 1, sauf si le recouvrement du dispositif ne peut être assuré.',
          'En fin de travaux, chaque RCE restitue son ARF par écrit, cadre C complété.',
        ],
      },
    ],
  },
  {
    id: 'rso-cas',
    titre: 'Les cas de phase',
    resume: 'Annonce seule, interdiction, caténaire, LAM, dispositions complémentaires',
    blocs: [
      {
        t: 'kv',
        rows: [
          ['Cas 1 · annonce seule', 'Seul cas où l’AAN vaut autorisation. L’ASP la remet au RCE ; même entreprise : un échange verbal peut suffire. Le RSO n’intervient pas.'],
          ['Cas 2 · interdiction ou MHT', 'Le RSO délivre l’ARF par écrit à chaque RCE, et une nouvelle ARF à chaque évolution.'],
          ['Cas 3 · caténaire spécialisée seule', 'ARF au RCE de l’entreprise spécialisée caténaire, sans les mesures de protection électrique (seulement les mesures ferroviaires).'],
          ['Cas 4 · caténaire et non spécialisée', 'L’entreprise spécialisée délivre l’AMHT au RSO, puis le RSO délivre l’ARF aux RCE non spécialisés. Elle ne cesse les protections qu’après restitution de toutes leurs ARF.'],
          ['Cas 5 · non spécialisée', 'Le RSO coordonne : il obtient la garantie de tous les prestataires de sécurité (ASP, agent caténaire, CCh…) avant de délivrer l’ARF.'],
          ['Cas 6 · LAM', 'Mise en / hors voie et utilisation d’un LAM : ARF du RSO ou du RSNCF au RCE, que le RCE présente à l’AP LAM.'],
          ['Cas 7 · dispositions complémentaires', 'Commutateur de vitesse, protection à contre-sens, interdiction sans obstacle : dépêche de l’agent SNCF à l’ASP / RPAC, qui adapte son dispositif. Pas de nouvelle AAN.'],
          ['Cas 8 · limitatif ou défensif', 'Clôture limitative, barrière défensive : prévue au document de coactivité ; l’agent qui la pose informe l’ASP / RPAC, qui adapte l’annonce.'],
        ],
      },
      {
        t: 'p',
        text: 'Cas 6 : si l’interdiction des voies contiguës couvre seulement le gabarit pendant la mise en / hors voie, que le CCh est présent au point de MeV / MhV et que l’ISF le décrit, elle n’a pas à figurer sur l’ARF : le CCh autorise alors verbalement l’agent LAM.',
      },
    ],
  },
  {
    id: 'rso-deroule',
    titre: 'Avant, pendant, après',
    resume: 'Briefing, autorisations, restitutions, débriefing',
    blocs: [
      {
        t: 'list',
        items: [
          'Avant : briefing sécurité, point de rendez-vous, contact avec les RCE (passant vert), accompagnement si prévu, identification des acteurs.',
          'Avant : AAN de l’ASP ou du RPAC, AVIC du CCh, AMHT de l’agent caténaire, puis autorisation des entreprises.',
          'Pendant : mise à jour des autorisations à chaque évolution, seules les interventions prévues à l’ISF.',
          'Pendant : intervention non prévue → le RSO contacte l’organisateur ; à défaut, elle est reportée.',
          'Le RSO n’est pas chargé de la conformité technique des travaux ni des mesures propres à l’entreprise (EPI…), mais il alerte s’il constate un non-respect (accès, gabarit des dépôts, engins et outillages, EPI de la coactivité).',
        ],
      },
      {
        t: 'p',
        text: 'Après (ordre indicatif) : restitution des ARF par écrit (cadre C), cadre C de l’AMHT complété et remis à l’agent caténaire, assurance de cessation de la voie par dépêche au CCh, cadre C de l’AAN renseigné et remis à l’ASP ou au RPAC. Puis personnel raccompagné, site vérifié, débriefing.',
      },
    ],
  },
  {
    id: 'rso-assurance',
    titre: 'Assurance chantier',
    resume: 'ZEP, planche travaux, ZCh, DFV ou GEq',
    blocs: [
      {
        t: 'kv',
        rows: [
          ['ZEP', 'Zone élémentaire de protection, de gare (G) ou de ligne (L), gérée par l’AC'],
          ['Planche travaux', 'Partie de voie dédiée aux travaux pour une période, demandée par le RPTx (TES C)'],
          ['ZCh', 'Zone de chantier sous l’autorité du CCh (TES C), mise en service après la planche et l’assurance chantier'],
          ['DFV', 'Fermeture de voie par l’Exploitation (ou un automate) et bouclage par le CCh'],
          ['GEq', 'Garantie-équipement : protection par le CCh seul. Pas de GEq sur ZEP de gare'],
        ],
      },
      { t: 'p', text: 'Sur une même planche travaux, toutes les ZCh utilisent le même procédé (DFV ou GEq). La consigne S9C recense les ZEP et les procédés utilisables.' },
    ],
  },
  {
    id: 'rso-catenaire',
    titre: 'Protection caténaire',
    resume: 'RSS, agent E, consignation C, AMHT',
    blocs: [
      {
        t: 'list',
        items: [
          'Caténaires primaires (voies principales) : exploitées par le régulateur sous-stations (RSS).',
          'Caténaires secondaires (voies de service) : exploitées par l’agent sécurité électrique (agent E).',
          'Consignation C : séparer l’élément de toute alimentation, condamner les appareils, et le protéger contre la réalimentation par pontage (protection C).',
          'Consignation et déconsignation se demandent par un moyen qui en assure la traçabilité.',
          'L’AMHT (9007) est remise au RSO après reconnaissance contradictoire des limites avec le RCE.',
        ],
      },
      {
        t: 'p',
        text: 'Reconnaissance contradictoire : le RCE exprime ses besoins, l’agent habilité caténaire montre physiquement les limites effectives des protections électriques. Pour poser sa protection, l’agent caténaire peut avoir besoin d’une interdiction ou d’une annonce (il est alors aussi agent d’activité ou ASP).',
      },
    ],
  },
  {
    id: 'rso-acteurs',
    titre: 'Repérer les acteurs',
    resume: 'Passants et rôles',
    blocs: [
      {
        t: 'kv',
        rows: [
          ['RSO', 'Passant gris, autorise les entreprises (ARF)'],
          ['RCE', 'Passant vert, représentant chantier de l’entreprise, reçoit l’ARF'],
          ['ASP / RPAC', 'Habilité TES M ASP en équipe, remet l’AAN'],
          ['CCh / AA', 'Chef de chantier ou agent d’activité, remet l’AVIC'],
          ['Agent caténaire / REPEC', 'Protection électrique, remet l’AMHT'],
          ['RSNCF', 'Représentant SNCF : coordonne sous plan de prévention (92-158)'],
        ],
      },
      {
        t: 'p',
        text: 'L’ASP ou le RPAC délivre l’AAN directement au RCE si l’annonce est la seule mesure, et au RSO dans les autres cas (mesures S9 ou S11 nécessaires).',
      },
    ],
  },
  {
    id: 'rso-aleas',
    titre: 'Gestion des aléas',
    resume: 'Écart, danger grave et imminent, litige',
    blocs: [
      {
        t: 'list',
        items: [
          'Le RSO signale toute anomalie qu’il constate au RCE, et renseigne toujours l’organisateur sur les anomalies et incidents.',
          'Danger grave et imminent : il fait cesser les travaux et prend les mesures conservatoires. Seul l’organisateur autorise la reprise, une fois le danger écarté.',
          'Entreprise déjà au travail sans ARF, ou intervention non prévue à l’ISF : faire cesser l’activité, rappeler les règles de l’ISF, remonter l’information à l’organisateur.',
          'Litige : alerter immédiatement le rédacteur de l’ISF.',
        ],
      },
      { t: 'warn', text: 'Ne jamais chercher à arranger une entreprise en s’affranchissant des règles de base de la sécurité.' },
      {
        t: 'p',
        text: 'Obstacle ou danger sur la voie : informer rapidement SNCF Réseau (RSS, AC, agent E). Protéger l’obstacle par la coupure d’urgence ou la couverture d’obstacle (SAM à la DCO, 3 pétards à 30 m d’intervalle, ou torche à flamme rouge).',
      },
    ],
  },
];

/** Règles qui défilent sur l'accueil RSO. */
export const REGLES_RSO = [
  'Jamais de travaux sans ISF : vérifie son numéro et sa validité',
  'ARF obligatoire dès une interdiction ou une mise hors tension',
  'Annonce seule : l’AAN vaut autorisation, le RSO n’intervient pas',
  'ARF : les PK les plus restrictifs',
  'Mesure qui évolue : nouvelle ARF, puis cessation de la précédente',
  'Toutes les ARF restituées avant de rendre l’AMHT et l’AVIC',
  'Passant gris porté, carnets ARF, AVIC, AAN, AMHT avec soi',
  'Danger grave et imminent : faire cesser, seul l’organisateur autorise la reprise',
];
