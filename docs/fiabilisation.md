# Plan de fiabilisation d’ASP Rail

Point de départ du 21 décembre 2026 · [révision auditée](https://github.com/Mdbenjemaa/asp-rail/tree/0f87163a8fb15de16551de12170c9356762bb785). Les modifications passent par des branches de travail et une revue avant toute mise en service.

| Ordre | Travail | Vérification demandée avant validation |
| --- | --- | --- |
| 1 · Tests automatiques | Tester les changements de la [PR 3](https://github.com/Mdbenjemaa/asp-rail/pull/3) avec les documents et le RSO de la branche principale. Stabiliser le test de carte. | Vérifier le point d’annonce après le cadrage, sans masquer les doublons. Contrôler le menu PN à 320 px. Recréer une base vierge et tester les rôles. |
| 2 · Indications à l’écran | Distinguer une fiche manquante d’une fiche sans élément répertorié. Retirer les états en direct après perte du GPS. Rapprocher les règles de calcul ASP et les validations RSO. | Rejouer une perte de réseau, une mesure tardive, un écart de voie, deux destinataires et les bornes du calcul. Faire valider les libellés et les règles par le référent métier. |
| 3 · Identité | Séparer les données locales et les envois par entreprise et agent. Suspendre les anciens envois sans propriétaire certain, sans les supprimer. Vérifier la concordance côté serveur. | A signe et clôture hors ligne. B se connecte sur le même appareil. Après redémarrage, rien de A ne doit partir sous B. Seul A peut reprendre une fois ses envois. |
| 4 · Sauvegardes et documents | Versionner les sauvegardes côté serveur, fiabiliser la clôture et distinguer en attente, reçu et refusé. Corriger le quota de remplacement. | Simuler deux appareils, un quota saturé et une coupure pendant la clôture. Vérifier les éléments récupérés après redémarrage et la conservation des signatures. |
| 5 · Préproduction | Vérifier les droits de service, les versions des migrations et les inscriptions des anciens chantiers. Contrôler les téléchargements de données et leur version. | Tester une base déjà peuplée, une panne complète de collecte et un retour arrière. Vérifier les parcours critiques sur iPhone et Android réels. |

## Publication

- Exécuter les contrôles de l’application depuis `app` avec `BASE_PATH=/asp-rail/ npm run check`. Examiner chaque échec avant une nouvelle tentative.
- Contrôler les migrations et le cloisonnement des entreprises sur un Supabase local avec les scripts de la PR 3. Conserver une trace des résultats pour la révision testée.
- Garder les essais sur données fictives tant que les risques d’attribution et d’indications trompeuses restent ouverts. Réserver un profil de navigateur à un seul agent.
- Vérifier les changements métier avec un référent habilité avant toute utilisation terrain. Les essais logiciels ne valent pas validation des règles ferroviaires.
