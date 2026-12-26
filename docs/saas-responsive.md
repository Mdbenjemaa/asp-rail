# ASP Rail : interface SaaS adaptative

## Objectif

Faire évoluer ASP Rail en deux espaces complémentaires : **terrain**, optimisé pour les missions et les usages tactiles, et **gestion professionnelle**, optimisée pour la supervision d'entreprise. Le tableau d'organisation de l'administrateur affiche les structures et attributions, non les dossiers financiers ; les files de validation et de paie sont des vues de travail distinctes des indicateurs de synthèse. Le concept multi-entreprises et les rôles nominatifs viennent de la PR #11 ; la présente refonte n'ajoute pas de permission, ne remplace pas les droits SQL et ne modifie aucun calcul de sécurité.

## Navigation

| Surface | Utilisation | Adaptation |
|---|---|---|
| Terrain | Mission ASP, PN, AP LAM, AP S9, RSO, carte, documents et révision | Barre tactile en bas sur téléphone et tablette portrait ; navigation latérale sur grand écran, espace carte dégagé |
| Administration terrain | Aujourd'hui, agents, équipes, chantiers, matériel, archives, entreprise | Navigation latérale sur ordinateur et tablette, entreprise active, actualisation, grille de supervision et retour aux outils professionnels |
| Espace professionnel | Tableau de bord, mes déplacements, validations, paie, organisation | Rubriques adaptées aux attributions effectives du compte. Liste de cartes sur téléphone/tablette, tableau et panneau de détail sur ordinateur |
| Connexion professionnelle | Connexion nominative distincte du code terrain | Écran dédié, présentation de l'espace gestion à côté du formulaire sur les grands écrans |

Le changement de vue et la recherche restent dans les données déjà autorisées par le serveur. Les indicateurs et graphiques sont calculés sur ces données, pas sur des chiffres inventés. Le tableau VD a un filtre de période, un filtre de statut, une recherche et un détail de dossier unique ; les commandes existantes de validation restent inchangées.

## Rôles et données

- Agent : déplacements propres et actions autorisées sur ses déclarations.
- Chef/exploitation : file de contrôle/validation selon son périmètre et son étape ; les autres rôles ne voient pas un bouton de validation s'il ne leur appartient pas.
- Paie : relevés et export des seuls dossiers validés à transmettre ; les dossiers déjà transmis/payés sont distincts.
- Admin entreprise : structure, équipes, attributions, barème et journal ; pas d'extension de lecture financière par le simple rôle admin.
- QSE : aucun montant ou dossier individuel VD si aucun rôle financier ou d'agent ne l'autorise. Les futurs tableaux QSE restent un lot séparé.

Les états, délégations, validations, données et barèmes sont encore ceux de la PR #11. Aucune migration Supabase n'est nécessaire pour cette couche visuelle. L'administration historique reste séparée et nécessite une refonte de ses permissions métier avant l'ouverture à de nouveaux rôles ; le fait de déplacer un bouton dans un menu ne crée pas une permission.

## SaaS, étapes ultérieures

1. Compléter l'enrôlement nominatif et les règles d'attribution des chantiers.
2. Relier les rapports signés et leurs validations aux agences/équipes et aux archives isolées.
3. Développer les dashboards de suivi QSE, habilitations, heures, matériel et paie avec des indicateurs documentés.
4. Mettre en place des modules/abonnements par entreprise, facturation et administration de plateforme seulement après validation du modèle économique et des accès. Ce lot ne déploie ni paiement ni facturation.
5. Contrôler les appareils physiques, le parcours métier, les droits historiques et les conditions de publication des PR #10 et #11 avant mise en production.

## Contrôles de cette refonte

- Tests navigateur des quatre rôles VD sur 320 px, 834 px et 1440 px, avec confirmation, contrôle chef, validation exploitation et export paie ; relire les résultats CI.
- Administration à 834 et 1440 px (tableau, navigation, agents, chantiers), et terrain à 834 et 1440 px (carte, navigation, absence de débordement).
- Pas de réduction des cibles tactiles ni d'altération des avertissements ferroviaires. Un appareil physique iPad/Android/ordinateur n'a pas été utilisé dans les tests simulés.
