# Organisation, rapports et voyages de détente (VD)

## Architecture cible

Les rôles de gestion ne sont pas les compétences ferroviaires. Un agent ASP, annonceur, PN, AP LAM, AP S9 ou RSO conserve son parcours terrain. Un chef opérationnel ne devient pas automatiquement administrateur. Les données restent cloisonnées par entreprise, agence, équipe et chantier affecté. Une même personne peut avoir plusieurs attributions explicites, sans cumuler les visas d'un même dossier.

| Rôle | Périmètre | Ajoute / modifie | Consulte / valide |
|---|---|---|---|
| Super administrateur ASP Rail | Plateforme | Entreprises, options, support | Indicateurs techniques agrégés ; pas de VD nominatif par défaut |
| Admin entreprise | Son entreprise | Agences, équipes, affectations, délégations, barèmes | Gestion des droits et journal ; pas de détail financier sans rôle dédié |
| Exploitation | Son agence | Planning, affectations et chantiers | Rapports contrôlés, VD contrôlés ; validation administrative |
| Chef d'équipe | Son équipe et ses chantiers affectés | Briefings, présence, documents d'équipe, contrôles | Rapports envoyés et déclarations VD des membres ; contrôle, retour à corriger |
| Agent | Sa propre identité et chantiers affectés | Mission, rapports, heures, VD, observations, justificatifs | Ses dossiers et documents autorisés ; déclaration et attestation, pas d'auto-approbation |
| QSE | Son agence et périmètre QSE | Contrôles, non-conformités, actions correctives | Incidents, formations et habilitations autorisées ; aucun VD financier |
| RH / Paie | Son agence | Traitement des éléments déjà validés | Heures, frais, indemnités et justificatifs validés ; suivi de transmission et paiement |

Le modèle livré ci-dessous est **additif** : il ne modifie aucun droit historique de l'administration terrain. L'ancien écran `#admin` reste distinct et conserve ses droits existants. Avant la refonte globale, il faut migrer ces droits vers les périmètres nominatifs, associer les codes terrain à des identités vérifiées et identifier les agents/équipes qui se partagent les chantiers. Les fonctions sécurité, calculs, dépêches, signatures et clôtures restent inchangées.

## Flux des rapports — prochaine étape, non livrée

| Objet | Auteur / source | Contrôle | Destination après validation |
|---|---|---|---|
| CADA, compte rendu de poste et intervention | Agent / ASP ; PDF signé et clôturé existant | Chef puis exploitation | Dossier chantier, archive entreprise, agent auteur |
| PN, AP LAM, AP S9, RSO | Agent responsable de la mission | Chef puis exploitation | Archive mission et chantier ; accès selon affectation |
| Incident / non-conformité | Agent ou chef | QSE pour traitement et exploitation pour suivi | Registre QSE, action corrective, retour agent |
| Formations, habilitations, attestions | Agent / RH / QSE selon document | QSE pour habilitation, RH pour dossier personnel | Dossier agent à audience restreinte |
| Feuille d'heures | Agent / planning | Chef puis exploitation | RH / paie, export mensuel |
| VD et frais kilométriques | Agent nominatif | Chef puis exploitation | Paie, archive chronologique |

Un visa administratif ne constitue pas une autorisation de sécurité ferroviaire. Le dossier original signé reste immuable ; une correction produit une version ou un avenant et conserve les événements précédents. Définir les audiences des documents, règles de conservation et autorisations de téléchargements avant d'ouvrir ces flux.

## Premier lot livré : organisation et VD kilométriques

L'écran `#gestion` (« Espace professionnel / VD ») est accessible depuis la connexion terrain, le menu et l'administration. Il utilise un compte Supabase Auth confirmé et nominatif distinct du code terrain. Aucun droit n'est obtenu en créant un compte ; l'administrateur de l'entreprise associe l'e-mail exact à une agence et un rôle. Les rôles agent/chef sont limités à une équipe ; les rôles exploitation, QSE et paie sont limités à une agence. Le même compte peut avoir plusieurs rôles, mais jamais approuver son propre dossier ou donner les deux visas. Les droits sont vérifiés côté base à chaque lecture et mutation, pas uniquement en masquant des boutons.

L'administrateur crée les agences, les équipes, attribue et retire les rôles, renseigne le taux de remboursement propre à l'entreprise et voit le journal d'administration. Le taux n'est pas une valeur réglementaire imposée ; aucun montant n'est envoyé sans taux configuré. Le portail n'effectue aucun paiement. Les sessions du module ne sont pas persistées dans le navigateur ; la connexion et les accès nécessitent du réseau.

Le VD enregistre les dates, le chantier, les communes de départ/arrivée, le véhicule, la distance totale, une observation, le taux figé à la déclaration et son montant calculé côté serveur. Les communes suffisent : aucun suivi de trajet GPS ni adresse de domicile précise nécessaire. La déclaration d'exactitude est une attestation authentifiée ; ce n'est pas une signature électronique qualifiée.

Circuit retenu : **agent → chef d'équipe → exploitation → paie**.

- Brouillon privé puis confirmation explicite ; après soumission, le texte et les kilomètres sont verrouillés.
- Le chef lit uniquement l'équipe, contrôle ou demande une correction motivée.
- L'exploitation voit seulement les dossiers contrôlés de son agence, valide ou retourne pour correction. Un chef ayant aussi le rôle exploitation ne peut donner les deux visas.
- La paie voit uniquement les dossiers validés, transmis ou payés de son agence. Export CSV des dossiers à transmettre (hors déjà transmis/payés), plus relevé historique distinct ; référence stable pour éviter un double traitement. Le marquage payé est une attestation que le remboursement a déjà eu lieu, pas un virement.
- Le journal append-only conserve les états et instantanés à chaque transition, les acteurs, les heures et les motifs. Une modification concurrente avec révision obsolète est refusée.
- Les rôles sont révocables immédiatement. Les anciennes déclarations ne disparaissent pas et ne sont pas mutables en base par les clients. Aucune table du schéma privé `asp_org` n'est ouverte en accès direct ; trois RPC publiques avec SECURITY INVOKER appellent les fonctions privées contrôlées. Ne pas exposer ce schéma dans la Data API.

## Limites / conditions avant production

1. Confirmer le barème et les règles d'éligibilité des VD propres à chaque entreprise, les justificatifs et frais annexes (péages, parking), la gestion des doublons et des variations de taux. Le premier lot gère les kilomètres, pas les pièces jointes financières ni les règles fiscales complexes.
2. Configurer les URL de redirection Auth, les e-mails de création/récupération des comptes et vérifier sur téléphones réels. Prévoir un enrôlement nominatif sûr pour les agents existants et la séparation des comptes sur les téléphones partagés.
3. Définir durée de conservation, suppression/archivage, accès QSE/RH et processus de correction des dossiers déjà validés selon la politique de l'entreprise. Ne pas envoyer de données financières vers un service externe.
4. Mettre en place ensuite le contrôle des rapports de mission, l'archive cloisonnée, les heures, les habilitations, les alertes et les tableaux de bord métiers détaillés. Le super administrateur et l'administration historique nécessitent une migration distincte de leurs droits actuels.
5. Intégrer d'abord la PR #10 et ses propres conditions de publication, puis ce lot ; aucune publication sur GitHub Pages ou migration production sans recette et validation métier.

## Vérification

`supabase/tests/organisation_vd.test.sql` : tests transactionnels de l'isolation d'entreprises/équipes, de l'administration, des révocations, des statuts, du journal et du montant. `app/src/organisation/modele.test.ts` : droits d'écran et export CSV. `app/e2e/organisation-vd.spec.ts` : parcours navigateur de quatre comptes avec serveur simulé, confirmation et export paie (320 px).
