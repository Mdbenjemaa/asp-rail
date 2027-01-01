# Cohérence DAPR ↔ matériel terrain (P0)

Correctif additif proposé sur la branche de la PR #15. Les migrations précédentes restent intactes.

- Le code de parc est unique par entreprise. Un même code exact dans la même agence est rapproché par un UUID matériel stable, protégé par une clé étrangère composite et une contrainte d'unicité. Un code identique dans une autre entreprise est indépendant ; une agence discordante impose un contrôle humain et bloque le rapprochement. Ne pas déduire une identité d'un libellé ressemblant.
- Le parc DAPR seul conserve son fonctionnement et affiche « Registre non lié ». Créer une fiche DAPR ne crée pas implicitement de stock ; créer ensuite la fiche nominative rapproche le code et récupère les rapports antérieurs.
- Un rapport DAPR contenant une anomalie crée une anomalie de registre identifiée par l'UUID du rapport et une seule ligne de journal. Le registre conserve la détention, la provenance, le chantier et le lieu précédents : le constat ne constitue ni une remise ni une restitution. Un équipement rendu/archivé n'est pas réintroduit.
- Un signalement du registre rend le boîtier DAPR indisponible pour les nouvelles missions d'installation/déplacement. Les déclarations de récupération restent possibles pour un matériel signalé encore dans le parc. Les matériels rendus au propriétaire ou archivés ne peuvent plus être affectés. Le parc affiche le statut du registre sans révéler le détenteur.
- Le signalement invalide la révision d'une remise en attente. Le responsable doit l'annuler ou l'agent la refuser. Un nouvel envoi est bloqué. La restitution d'un matériel détenu reste possible et conserve l'état anomalie. La clôture d'une mission ou d'un signalement n'est jamais une réintégration de stock : seule une action logistique distincte et documentée, sans anomalie ouverte ni mission DAPR non clôturée, peut réintégrer.
- Les RPC existantes prennent un verrou transactionnel commun de l'entreprise avant les lignes. Les déclencheurs internes et fonctions de liaison ne sont pas directement accessibles à anon/authenticated. Les droits d'accès par entreprise et agence des RPC restent inchangés.

## Recette

`supabase/tests/dapr_materiel_coherence.test.sql` couvre les deux directions, le rejeu, la remise devenue obsolète, une nouvelle remise, les entreprises distinctes, la restitution, la réintégration explicite, l'ajout tardif de fiche, le conflit d'agence et les rôles. Les tests existants restent nécessaires.

Avant installation sur une base distante, vérifier que les deux parcs n'utilisent pas un même code pour deux équipements différents, et que les agences concordent. La migration échoue sans rapprochement automatique lorsqu'un code correspond à des agences distinctes. Le verrou commun doit être testé avec deux connexions PostgreSQL indépendantes en préproduction. L'interface et les tests locaux ne constituent aucune validation opérationnelle de sécurité, ni aucune décision de couverture ou de placement.

Aucune modification de la production. Migration et PR additionnelle à approuver séparément.
