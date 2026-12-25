# Intégration de validation ASP Rail (25 décembre 2026)

Branche de recette isolée : PR #3 (CI), #5 (fiabilisation), #6 (attribution hors ligne), #7 (contrôles Supabase), #8 (fiche chantier), #9 (UX). Aucun changement sur `main`, aucune migration ni fonction déployée dans le projet de production.

## Réconciliation
- Cache documentaire par propriétaire : la lecture normalise les nouveaux champs de fiche **sans** réintroduire le cache commun aux agents.
- Calcul : moteur et bornes de #5 conservés, interface #9 intégrée ; revue des règles par un référent métier toujours nécessaire.
- Documents : distinguer chantiers d'inscription et autres fiches de l'entreprise, conserver les raccourcis UX et l'attribution vérifiée.
- Le script SQL fait échouer toute assertion pgTAP `not ok` même si psql retourne zéro. Tests supplémentaires : combinaison de la fiche consultable et lecture/signature v2, droits directs des signatures. La migration candidate resserre les privilèges directs de `authenticated` sur la table des signatures ; à tester seulement sur une base isolée.

## Gates avant toute publication
1. Suite applicative et migrations sur Supabase jetable, puis préproduction distincte, fonctions Edge et stockage réels. Ne jamais utiliser un compte ou chantier réel pour la recette.
2. **PR #8** : la migration ouvre par défaut les fiches existantes aux agents non inscrits de la même entreprise. Ce comportement est conservé dans la branche de validation ; avant application réelle, décider explicitement quelles fiches existantes sont consultables par tous. Préférer un accès restreint jusqu'à classification. L'accès interentreprises doit rester interdit. Vérifier la révocation, les liens temporaires et fichiers hors ligne précédemment consultés.
3. **PR #6** : conserver un profil de navigateur par agent ; déploiement client + migration + fonction serveur coordonné. Examiner les anciennes files sans auteur avant reprise. Faire la recette hors ligne, changement de code et export PDF avec des données fictives ; pas de validation d'identité civile.
4. **PR #7** : exécuter le SQL de contrôle sur la préproduction confirmée. Examiner la proposition de droits du rôle de service, ne pas l'appliquer à l'aveugle. La migration du 19 décembre doit être réconciliée avec le registre de production avant tout déploiement.
5. Faire valider les règles et libellés, les références et leur édition par un référent qualifié. Tester sur iPhone et Android physiques avant pilote. Les résultats techniques ne sont pas une autorisation d'usage opérationnel.
