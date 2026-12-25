# Prise en main ASP Rail — principes UX

L'objectif est de faciliter l'utilisation du logiciel, pas de valider une qualification, une mission ou un dispositif de sécurité. Le message obligatoire initial et les règles métier demeurent inchangés. Le guide est facultatif, reconsultable et sans envoi de données : seule sa fin est mémorisée dans le navigateur. Les agents pressés peuvent directement choisir leur mission.

| Principe | Application |
| --- | --- |
| Jakob | Icônes, barre de navigation, boutons et modèle de retour existants. |
| Esthétique-utilisabilité | Carte de guide lisible, typographie et couleurs du thème existant, jour/nuit. |
| Hick | Parcours en trois écrans courts, une action mise en avant, quatre missions inchangées. |
| Miller | Trois groupes : espaces, navigation et accès aux données. |
| Fitts | Boutons du guide d'au moins 44 px, largeur confortable, retour de focus au clavier. |
| Doherty | Compteur de saisie immédiat, état d'attente et correction d'erreur ; aucun délai réseau artificiel. |
| Von Restorff | Une seule action principale jaune à l'intérieur du guide ; distinction textuelle, pas uniquement colorée. |
| Gradient d'objectif | Étape réelle sur trois dans le guide et compteur des huit signes du code d'accès. |
| Pic-fin | Confirmation explicite de la fin du guide ; aucune mention d'une validation de sécurité. |

Le guide ne crée aucune mission, ne démarre pas le GPS, ne modifie aucun droit et n'autorise aucun accès. Le bouton de mission garde son fonctionnement et son label. Les comptes tests, les règles de calcul, les données ferroviaires, la signature hors ligne et Supabase ne sont pas modifiés.

Tests : premier lancement et avertissement obligatoire, progression et retour, fermeture facultative sans mémoriser une fin, fin persistante, navigation vers ASP, tailles 320×568 et 390×844, saisie du code et erreurs. Tester sur iPhone et Android en préproduction avant publication. Les PR existantes restent séparées.

## Extension aux autres onglets

- **Navigation et carte** : libellés lisibles sous les icônes de recherche et de repérage, boutons à portée du pouce, onglet sélectionné visible, adaptation aux petites largeurs. Les actions et la localisation restent les mêmes.
- **Calcul** : résultat immédiat inchangé, paramètres groupés et tableau accessible au clavier. Rappel visible : outil d'aide à la préparation.
- **Documents** : statut réseau annoncé, bouton d'actualisation visible, alertes existantes regroupées (y compris les dossiers à envoyer et CADA à signer), trois raccourcis vers les sections. Aucune modification du stockage, de la consultation, du partage ou de la signature.
- **Réviser** : séance et ressources séparées ; progression issue des données existantes ; retour explicite lorsque toutes les réponses des cartes sont affichées, sans attester une réussite ou une aptitude métier.
- **PN** : indication vraie de la question 1/2 ou 2/2 et bouton de retour sans débordement ; questions et résultats inchangés.
- **LAM/S9 et RSO** : rappel de navigation après l'alerte existante, retour confortable à la liste ; fiches, consignes, alertes, contenu et ordre inchangés.

Les tests utilisent des comptes/données fictifs, sans accès à Supabase de production.
