# ASP Rail — modules métiers SaaS

## Ce lot

Le portail professionnel complète les fonctions existantes sans changer les règles de protection ferroviaire, les calculs, les signatures terrain ou les consignes. Les droits restent à la charge de la base. Les neuf PR antérieures restent ouvertes ; ce lot dépend de la PR #12 (puis #11 et #10). Préproduction isolée, pas de déploiement GitHub Pages ou migration production.

### Qui ajoute, qui consulte, qui valide

| Module | Auteur / origine | Consultation et contrôle | Destination |
|---|---|---|---|
| Planning | Exploitation de l'agence, service pour un agent nominatif | Agent concerné, chef de son équipe, exploitation de l'agence | Planning publié, annulation motivée, préremplissage des heures |
| Rapports ASP/PN/LAM/S9/RSO/chaîne | Clôture et PDF original, via un code explicitement rattaché à un compte | Agent auteur ; chef contrôle ; exploitation voit les rapports contrôlés et valide | Historique du dossier et PDF original privé, verrouillé contre suppression client |
| Heures | Agent ; horaires travaillés et pause saisis/confirmés, éventuellement préremplis depuis planning | Chef contrôle, exploitation valide ; paie lit uniquement les heures validées | CSV à transmettre avec référence stable, durée nette calculée côté serveur, suivi transmission |
| VD | PR #11, agent | Chef puis exploitation ; paie | CSV des dossiers validés, état payé attesté (aucun virement) |
| QSE / incidents | Agent signale une observation et la confirme | Chef et exploitation selon périmètre, QSE de l'agence prend en charge et documente l'action corrective | Registre QSE et suivi ; aucun dispositif d'alerte d'urgence |
| Habilitations et formations | Agent déclare qualification, échéance et justificatif | Agent auteur, QSE de l'agence vérifie le justificatif et valide la revue documentaire | État, dates et échéances. Ne constitue pas une habilitation réglementaire |
| Matériel | Inventaire réel du code rattaché ; agent demande attribution, retour ou signale anomalie | Agent, chef et exploitation selon leur périmètre ; contrôle et validation administratifs | Demande suivie. Les remises physiques et signatures restent dans le module terrain existant |
| Administration des modules | Admin entreprise paramètre l'activation locale ; plateforme définit l'autorisation | Aucune ouverture des données individuelles par le simple rôle admin | Modules activables avec séparation de l'autorisation plateforme et de l'activation entreprise |

Les rôles de gestion et compétences métier sont distincts. Pas d'auto-approbation ni de cumul des deux visas. Les corrections sont motivées, l'original signé n'est pas réécrit. Un avenant à un rapport est un commentaire horodaté attaché au PDF original, pas une signature de remplacement. Une révision obsolète est refusée. Le journal conserve les versions et les acteurs.

## Accès et données

- Un code terrain est rattaché explicitement à un agent nominatif par son administrateur, dans la même entreprise ; un code déjà rattaché à une autre personne ne peut être réutilisé. Les nouvelles archives alimentent le circuit à la réception. Les archives antérieures ne sont pas automatiquement attribuées : l'administrateur vérifie l'auteur avant import. En cas d'échec du déclencheur, **l'archive terrain reste prioritaire**, et le dossier reste dans la liste d'import.
- Une session nominative unique dessert `#gestion` et `#admin` ; elle reste dans le stockage de session de l'onglet, non dans localStorage. La première connexion après mise à jour sera nécessaire. Sortir vers le terrain ou se déconnecter efface cette session. Les codes terrain restent distincts et les droits des endpoints sont recontrôlés.
- Les navigateurs terrain gardent leur fonctionnement hors réseau existant. Les modules administratifs nécessitent une connexion ; les brouillons enregistrés restent côté serveur. Les heures sont saisies en heure de Paris ; les changements d'heure ambigus demandent le fuseau été/hiver.
- Les pièces jointes (PDF/JPEG/PNG, 10 Mo max, dix par dossier) résident dans un bucket privé ; réservation par l'auteur, upload puis confirmation de la présence du fichier et de son type/taille. Lecture suivant le périmètre du dossier ; aucun lien public. Les rapports historiques restent des originaux distincts. Les pièces ne sont pas ouvertes à un rôle de paie pour les habilitations.
- Le schéma privé `asp_org` est fermé aux accès directs. Quatre nouvelles RPC publiques SECURITY INVOKER appellent des fonctions de contrôle privées. Les fichiers utilisent les règles RLS du stockage. Ne pas exposer `asp_org` dans les réglages Data API.
- Les visas administratifs n'autorisent ni l'engagement ferroviaire ni la mise en paie effective. Aucune paie ou virement n'est exécuté ; les exports ne comprennent que les dossiers validés non transmis de la période. Les doublons d'import doivent rester contrôlés dans l'outil destinataire.
- Le super administrateur voit les entreprises et l'autorisation de chaque module : il ne reçoit pas pour autant les données financières ou individuelles de ce portail. **Les droits historiques de l'ancienne administration terrain ne sont pas resserrés par ce lot.** Cette migration métier distincte reste à revoir avant ouverture aux entreprises.

## Interface

Navigation par rôle, tableau d'ensemble des modules accessibles, recherche/états/période, file de dossiers et fiche détaillée sur ordinateur ; cartes utilisables sur tablette/téléphone. Les actions affichées suivent les droits et états, les RPC contrôlent à nouveau la transition. Les exports sont mensuels ; une déclaration en attente d'une ancienne période reste visible pour ne pas disparaître de la file.

## Validation et limites

- Recette native de 53 assertions sur Supabase préproduction isolée avec transaction annulée ; mêmes assertions après migration préproduction. La recette réelle HTTP utilise des comptes fictifs, un PDF de mission fictif, une pièce jointe PDF fictive et des états métiers de test.
- Pas de facturation, de collecte bancaire, de Stripe ou d'abonnement payant : le lot offre un mécanisme d'autorisation de modules, le modèle commercial et les tarifs restent à définir.
- L'historique signé est protégé contre suppression client ; définir procédure de conservation/purge légalement appropriée et récupération des pièces d'upload inachevé avant production. Les pièces ne sont pas une GED antivirus ; ne présumer pas la validité juridique d'un document chargé.
- Le planning nominatif du portail permet de préremplir une feuille d'heures ; la synchronisation automatique avec le planning PDF ETF et la gestion du temps par convention nécessitent validation métier.
- Contrôler les sessions sur téléphones physiques, les URL de redirection Supabase Auth, les e-mails de création/récupération et la reprise des anciens codes terrain. Les règles et libellés de sécurité restent soumis à une revue métier.
