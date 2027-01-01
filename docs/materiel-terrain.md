# Matériel terrain — synchronisation nominative (brouillon)
Ce module prolonge la maquette M01–M08 sans remplacer les fiches historiques ou déployer de migrations en production.
Le panneau est intégré dans l'espace professionnel > Matériel ; il utilise le compte existant, non le profil fictif de la maquette.

- Exploitation : parc de son agence, réception, transferts, location/prêt, remises, contrôles documentés, anomalies et journal.
- Agent : matériel confié et demandes qui lui sont destinées ; confirme uniquement ses propres remises, déclare la restitution et signale les anomalies.
- Le retour est confirmé par l'exploitation distincte de l'agent. Le journal est append-only côté API ; version et clé de requête empêchent les doubles mutations et détectent les conflits. Un refus/une annulation conserve la demande.
- Dossier signalé : interdiction de nouvelle remise. Clôturer le signalement ne modifie pas l'état ; une décision administrative de réintégration est distincte. Aucune commande du dispositif, aucun avis de conformité.
- File locale séparée compte/entreprise : sauvegarde avant envoi, rejeu avec la même clé au retour du réseau, arrêt sur conflit. Pas de statut « confirmé » sans réponse du serveur.
- Les tables sont privées (RLS sans politiques directes, droits retirés) ; RPC invoker et fonctions internes avec recherche de rôle nominatif, entreprise/agence, module actif. Aucun identifiant de service dans le client.

Restent à vérifier avant un pilote : exécution des migrations et tests dans une base isolée ; deux comptes et deux appareils (révocation, coupure, restauration, rejet du conflit), reprise des anciennes données sur opt-in ; QR, composition détaillée, photos privées et PDF de remise de la maquette à relier au serveur. Aucune notification, qualification ni validation réglementaire automatisée. Un redémarrage complet hors ligne du portail connecté demeure à vérifier. Pas d'utilisation réelle avant recette et validation métier.

## Contrôles locaux
23 assertions SQL exécutées sur un moteur PostgreSQL local PGlite avec le socle minimal d'identité et d'organisation (fonctions du dépôt). Résultats : isolation de deux entreprises et de deux agents, refus d'auto-confirmation, conflit de révision, rejeu identique sans double journal, retour et anomalie. Ce n'est pas une recette de la base Supabase complète.
3 tests de la file de synchronisation et compilation TypeScript réussis ; la recette CI complète reste nécessaire.

## Revue avant branche — 30 décembre 2026
- Corrigé : acteur attendu vérifié côté serveur pour la lecture et toutes les mutations, y compris les commandes déjà en file ; la réponse RPC doit être structurée avant acquittement local. Les changements de rôle recréent le panneau et les réponses de lecture obsolètes sont ignorées.
- Corrigé : contrôle d'identité du détenteur sans ambiguïté NULL ; impossible de signaler/restituer avant réception, de signaler du matériel déjà rendu au propriétaire et de clôturer une anomalie lors d'une demande de restitution en attente. Date de contrôle future refusée dès la création.
- Nettoyage : file locale validée, doublons refusés, acquittement ciblé par identifiant, verrou Web Locks si disponible, synchronisation entre onglets, libellés français et sources TypeScript formatées. Sans Web Locks, les opérations véritablement simultanées entre onglets restent un cas à valider sur appareils ; stockage local non chiffré, ne pas y mettre de données sensibles.
- Résultats de la revue : 388 tests unitaires (59 fichiers), 30 assertions SQL réussies sur PGlite avec fixture organisation/auth et fonctions exactes du dépôt ; compilation TypeScript et build PWA réussis ; lint ciblé sans avertissement. Gitleaks : aucun secret détecté dans le diff ni dans l'arbre local ; historique du clone limité au commit de base.
- Test navigateur de réception hors ligne et révocation ajouté (API simulée). Exécution non concluante : navigateur système absent et téléchargement Playwright refusé (HTTP 403). La recette Supabase complète, la CI, les comptes et appareils réels restent nécessaires avant fusion. Les autres avertissements de lint hérités du projet sont hors périmètre de cette revue.
- À cadrer : une rotation vers une autre agence alors qu'un agent détient encore un équipement (traitement du retour ou reprise de garde par l'agence propriétaire). Aucune désattribution automatique.
- Aucune migration distante exécutée, aucun contenu envoyé au dépôt public, aucun changement de production.
