# Vérifier la préproduction ASP Rail

Le contrôle de lecture ne modifie aucun droit. Identifier la branche de préproduction par sa référence dans Supabase et confirmer qu’elle diffère de la production. Conserver la référence de la branche, les révisions testées, la date et les résultats dans le journal interne de recette.

1. Exécuter uniquement `preproduction.sql` dans l’éditeur SQL du projet de préproduction. La transaction est en lecture seule et se termine par un retour arrière. Le résultat liste des états, sans code d’accès, signature ni contenu de dossier.
2. Examiner chaque mention « À VÉRIFIER ». Un privilège SQL ne prouve pas qu’une écriture passera les politiques RLS. Vérifier les politiques applicables, l’accès effectif depuis la fonction serveur et le stockage privé avec des données fictives. Ne jamais attribuer un privilège global pour lever une alerte.
3. Réserver les tests de données de la PR 3 et du lot P0-03 à une branche de test isolée, initialisée avec les migrations correspondantes. Le jeu de la PR 3 suppose une base sans entreprises existantes. Sur cette branche, lancer les fichiers pgTAP de `supabase/tests` avec le lanceur Supabase et vérifier le décompte et les échecs. Ne pas rejouer le script de création du schéma sur une base déjà peuplée.
4. Si les droits diffèrent, analyser les privilèges par défaut de Supabase et l’historique des migrations avant de proposer une correction. Le fichier `droits-proposes.sql` contient des **écritures** pour examen séparé. Il reste hors des migrations et des contrôles automatiques. Ne pas le lancer avec la vérification.

## Essai de développement

Sur PostgreSQL embarqué avec des rôles simulés, les migrations de départ donnent accès à quatre des sept fonctions de service. Les trois autres concernent les invitations et les archives. L’insertion des dossiers et documents et la modification des colonnes de retrait sont également à vérifier. La proposition de droits a été exercée sur une base jetable. Les rôles simulés ne reproduisent pas tous les droits par défaut de Supabase. Seule la recette sur la branche cible peut établir son état.
