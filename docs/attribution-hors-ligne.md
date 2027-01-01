# Attribution des signatures et des clôtures hors ligne

Le propriétaire est le couple formé par les identifiants de l’entreprise et du code validé. Ce contrôle empêche une reprise accidentelle sous un autre code. Il ne prouve pas l’identité physique du signataire. Un code ne doit jamais être réaffecté à une nouvelle personne.

## Préparation

- Réserver un profil de navigateur par agent. Conserver les profils contenant des opérations non transmises. Ne pas effacer leur stockage.
- Avant la bascule, inventorier les lectures, signatures et archives en attente. Les anciens enregistrements sans auteur restent stockés, sans envoi ni attribution automatique. Leur reprise exige une vérification métier indépendante. Une réinstallation peut faire perdre ces données.
- Tester sur une branche Supabase de préproduction isolée, avec sauvegarde et données fictives. Vérifier les droits effectifs, puis appliquer la migration, déployer la fonction d’archivage et mettre à jour le client dans la même fenêtre. Les anciennes écritures directes des lectures et signatures sont désactivées. Interrompre les envois des anciens clients pendant la bascule.
- La première vérification en ligne est indispensable après mise à jour. Un nouveau code, même pour un nom identique, n’hérite pas des opérations du précédent.

## Recette

1. Vérifier le contrat de la base avec le fichier de test pgTAP et tester la fonction d’archivage déployée avec un PDF fictif. Vérifier aussi les droits d’insertion et le stockage privé.
2. En profil A, signer puis clôturer sans réseau. Vérifier la conservation après redémarrage. Sur un autre profil, reproduire l’état local avec des données synthétiques et un code B. Aucun envoi, affichage de PDF ou accusé de A ne doit apparaître sous B.
3. Rétablir le réseau chez A. Vérifier la réception unique après deux événements de reconnexion. Refaire le test avec deux homonymes, un quota épuisé et une réponse tardive.
4. Si les tests échouent, suspendre les envois, préserver les profils et les fichiers, puis remettre en cohérence le client, la fonction et la base. Garder les anciennes files bloquées.

Les missions ouvertes, les sauvegardes et les autres données du téléphone ne sont pas toutes cloisonnées par ce changement. Le partage d’un profil entre agents reste exclu des essais.
