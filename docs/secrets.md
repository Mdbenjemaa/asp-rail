# Prévention des fuites de secrets

- Les secrets locaux (.env, .env.*, .envrc, clés privées) ne doivent pas être versionnés. Les fichiers .env.example, .env.sample et .env.template peuvent documenter les noms des variables avec des valeurs fictives.
- Les clés Supabase privilégiées restent dans les secrets des fonctions serveur ; les paramètres privilégiés de CI restent dans GitHub Actions Secrets. Aucun secret serveur ne doit être transmis au navigateur.
- La clé Supabase publiable peut être exposée au client, mais les droits de base et les politiques RLS restent indispensables. La configuration Gitleaks autorise seulement ce format pour la règle générique ; elle détecte explicitement les clés Supabase secrètes.
- Le workflow **Secrets** vérifie chaque pull request et les pushes sur main : autocontrôle des règles, historique Git et fichiers présents. Il épingle le binaire et vérifie son SHA-256 ; les valeurs détectées sont masquées.
- Pour rejouer le contrôle avec Gitleaks v8.24.3 : `bash scripts/verifier_secrets.sh`.
- Pour rendre le contrôle obligatoire avant fusion, sélectionner le job Gitleaks dans les règles GitHub de protection de la branche main après son premier passage. La PR de validation ne modifie pas ces règles.
- En cas d'alerte réelle : révoquer ou renouveler le secret depuis le fournisseur, vérifier les journaux d'accès, remplacer la valeur par une variable d'environnement et traiter séparément l'historique déjà exposé. Supprimer la valeur du dernier commit ne suffit pas.
