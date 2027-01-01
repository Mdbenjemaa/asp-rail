# ASP Rail

Appli web pour l'agent sécurité du personnel (ASP) et les annonceurs, l'agent PN, l'AP LAM et l'AP S9 : se repérer
sur le réseau (ligne et PK), calculer le délai et la distance d'annonce, placer les points d'annonce et le dispositif,
garder sa fiche et ses check-lists, suivre une mission PN, LAM ou S9 pas à pas avec son journal horodaté et son carnet
de dépêches, et réviser. Elle s'installe sur l'écran d'accueil (iPhone et Android) et marche sans réseau là où on est déjà passé.

Appli autonome : repérage, suivi du PK et carte des voies sont construits ici à partir des données ouvertes
(SNCF Réseau, OpenStreetMap), avec l'espace ASP.

**Adresse :** https://mdbenjemaa.github.io/asp-rail/ (accès par code, voir plus bas)

> Aide à la préparation, jamais une référence de sécurité. Le calcul suit les règles du support de formation
> « TES M – compétence ASP » (S2MIH, v1.3 du 30/05/2023) ; l'activité PN suit le support ETF « Formation TES F –
> intervenant PN » ; l'activité LAM / S9 suit le « Livret technique AP-LAM / AP-S9 » (version 2). La fiche de travail,
> la consigne PN ou LAM, la situation géographique et le livret de service du PN priment. Il ne remplace ni les textes SNCF Réseau en vigueur, ni les
> consignes et particularités locales, ni le carnet CADA et l'AAn. PK, vitesses et signaux viennent de données
> ouvertes (SNCF Réseau, OpenStreetMap) : ils peuvent être faux, incomplets ou périmés. Vérifie toujours sur le
> terrain. L'ASP reste responsable de son dispositif.

## Comment l'appli est rangée

Quatre onglets en bas, comme les applis du téléphone : **Accueil**, **Carte**, **Calcul**, **Réviser**. Une seule
action principale par écran, en bas sous le pouce ; le bouton retour du téléphone ferme l'écran ouvert. Sur ordinateur,
tablette couchée et téléphone couché, ces onglets passent à gauche (règles de taille d'écran : `app/src/responsive.css`). L'affichage
suit le téléphone : clair le jour, sombre la nuit (réglable dans le menu). Le menu règle aussi la **taille du texte et
des boutons** : Compact (plus de choses à l'écran), Normal, ou Grand (soleil, gants).

| Écran | Ce qu'il fait |
| --- | --- |
| Accueil | À l'ouverture, le choix de la mission (Annonce, Agent PN, AP LAM / S9) avec ce qui est en cours : toucher la ligne du jour ouvre directement sa fiche ; puis mon planning ETF. Dans l'Annonce, « Mon chantier du jour » : délai d'annonce, distance et PK du point d'annonce pour chaque voie et chaque sens (un toucher : y aller sur la carte), état « Prêt » ou « à régler ». Une seule action en couleur (l'étape du moment) ; « Nouveau chantier » en bouton discret. Cases « en direct » : ligne et PK de l'agent qui suivent ses pas (si la position est déjà autorisée ; le GPS s'arrête dès qu'on quitte l'accueil), distance d'annonce à la vitesse de la ligne là où il est, une règle du mémo qui défile, la progression au quiz ; puis la question du jour et les autres chantiers. |
| Nouveau chantier, pas à pas | Une question par écran, de gros choix et des valeurs par défaut : lieu (position GPS en un toucher, ou ligne et PK), type et horaire, voies (plateformes types dessinées), vitesses (celle de la ligne proposée), outillage, délai de dégagement, cas particuliers. Puis le résultat : DD + MS = DA, distances, points d'annonce, alertes, et « Placer un annonceur par sens ». |
| Fiche chantier | Le résultat en haut ; ce qui reste à régler, regroupé dans une carte « 3 points à régler » qui s'ouvre d'un toucher (avec la correction en un toucher quand l'interdiction de circulation est obligatoire) ; le dispositif (ASP, annonceurs, répétiteurs, sentinelles, chacun dans une feuille) ; check-lists ; équipe et notes ; chaque réglage rouvre son étape. En bas : Partager (fiche CADA en PDF, résumé par message) et Carte. |
| Dans la chaîne | En haut de l'accueil de l'Annonce : **ASP** (je prépare le chantier) ou **Dans la chaîne** (annonceur, répétiteur, sentinelle ; gardé sur le téléphone). Côté chaîne : **mon poste** (rôle et code A1, R1, S1…, ligne et PK, ce que je surveille, jusqu'où je dois voir arriver les trains, mon ASP avec « Appeler »), saisi à la main ou **pris dans la chaîne que mon ASP partage** sur le chantier partagé (PK, voies et point d'annonce viennent de lui et suivent quand il me déplace). Le GPS dit si je suis à mon poste (« Ton poste est à 218 m, vers les PK décroissants »). **Mon service** : « Je suis en place », +1 à chaque train annoncé (par point d'annonce s'il y en a plusieurs), incidents et observations, « Fin de poste », puis **compte rendu de poste en PDF** signé par l'agent et l'ASP. **Mes gestes et signaux** : fiche réflexe annonceur, répétiteur, sentinelle, et ce qui vaut pour tous (avant le poste, ce que j'annonce, si je ne peux plus assurer mon poste, arrêt d'urgence), reprise du mémo. Mon poste et ce que je dois voir sont aussi sur la carte. Côté ASP, la fiche et l'accueil montrent qui a pris chaque poste de sa chaîne et s'il est en place. |
| Intervention | Dans la fiche (et sur l'accueil pour le chantier du jour) : un bouton pour le prochain moment, qui note l'heure d'un toucher (arrivée, dispositif en place, début et fin des travaux, dispositif levé ; chaque heure se corrige), « +1 » par voie et sens à chaque train annoncé (le dernier s'annule), incidents et observations avec l'heure. Au « Dispositif levé », le compte rendu est proposé : **PDF** (horaires et durées, trains annoncés par voie avec leurs heures, incidents et observations, plan de situation, dispositif, signatures au doigt de l'ASP et du responsable du chantier) ou par message. |
| Carte | Une seule barre en bas (les onglets) : « Rechercher » et « Me repérer » en ronds, « Suivre le PK » au milieu. Le repérage (voir plus bas), plus la zone de travail, les points d'annonce et les agents du chantier. **Appui long sur un agent** (ASP, annonceur, répétiteur, sentinelle), puis le glisser : il reste posé sur la voie du chantier, son PK et sa distance au point d'annonce s'affichent en direct ; au relâcher, le PK est enregistré dans la fiche (avec « Annuler ») et ce qu'il doit voir, ou ce qui devient à régler, est signalé. Sans appui long (pratique sur iPhone) : toucher l'agent, « Déplacer A1 », puis toucher ou glisser sur la voie ; deux doigts pour zoomer pendant ce temps. Chaque annonceur (et sentinelle) a un trait pointillé jusqu'au point d'annonce qu'il doit voir, avec la distance (« A1 → PA V1 ▲ · 432 m », gris s'il est au-delà du point) ; en le touchant, sa fiche donne son point d'annonce, ce qu'il doit voir et le calcul (vitesse × délai = distance avant le chantier). |
| Calcul | Distance d'annonce selon la vitesse, le dégagement et la marge, avec le tableau des valeurs applicables (30 à 200 km/h, jusqu’à 220 km/h uniquement pour les TGV et matériels assimilés hors LGV, 5 à 60 s). |
| Réviser | Une mission à la fois (bascule Annonce · Agent PN · LAM / S9, celle du jour par défaut). « Ma séance » : la progression au quiz en grand et **Réviser 5 min** (10 questions, mes erreurs d'abord, puis celles jamais vues). Trois cases avec leur barre de progression : mémo des règles du support (avec recherche, fiches lues), quiz avec explications (série de 10, par thème, « mes erreurs »), cas pratiques (les 7 exercices « Terrain et CADA » corrigés par le même moteur de calcul, ou les procédures à remettre dans l'ordre). « À savoir par cœur » : les règles essentielles en cartes à retourner. |

### Trois activités : Annonce (TES M), Agent PN (TES F), LAM / S9

À chaque ouverture, l'**accueil général** : bonjour, « Mon planning ETF » (prochain service, ma semaine,
« Préparer » qui ouvre la bonne mission préremplie), puis **« Choisis ta mission »** : trois grosses cartes
**Annonce** (ASP · TES M), **Agent PN** (passage à niveau · TES F) et **AP LAM / S9**, chacune avec ce qui est prévu
ou en cours aujourd'hui (« Aujourd'hui · Traverses — Chaîne d'annonce en place depuis 22:05 », « PN 26 — PN gardé :
agent en poste »…) et l'étiquette « Dernière » sur la dernière choisie. La carte touchée ouvre l'accueil de la
mission (son nom en titre, la flèche en haut à gauche revient à l'accueil général). L'accueil de la mission, les
cases en direct, le 3e onglet (Calcul, Dérangement ou Urgences) et « Réviser » suivent la mission choisie.

| Écran (activité PN) | Ce qu'il fait |
| --- | --- |
| Accueil | « Ma mission PN » : l'étape à faire maintenant et l'avancement ; « Nouvelle mission PN » ; « Un PN ne marche pas ? Diagnostic ». Cases en direct : PN le plus proche sur la ligne (numéro, distance, sens), ligne et PK, une règle du mémo PN, la progression au quiz PN ; question du jour PN. |
| Nouvelle mission PN | Quatre écrans : mission (agent PN en travaux, ou agent franchissement mobile travaux) ; PN (les PN les plus proches trouvés par le GPS dans les données ouvertes, ou saisie numéro, ligne, PK, route) ; équipement (SAL 2, 2B, 4, FC, 0 ; boîtier de commutateurs ou commutateur Marche-Arrêt ; ligne BAL ; voies) ; chantier (horaire, contrat, indice, CCh, RPTx). |
| Mission PN | L'étape à faire en grand avec son bouton « Fait à 14:32 » (et le n° de dépêche quand il y en a une) ; les phases (avant, vérifications, prise en travaux selon le boîtier, le blocage BAL ou le Marche-Arrêt, fin de mission jusqu'à l'ARF) ; pendant les travaux, « Un mobile travaux arrive » et « Mettre en voie un LAM » ; le journal horodaté (étapes, dépêches, passages, dérangements, notes) à partager par message ou recopier dans le carnet du PN. |
| Mobile travaux, LAM | Les gestes numérotés dans l'ordre (SAM le plus éloigné retiré d'abord, le plus proche remis d'abord…), puis « Terminé : noter au journal » avec l'heure de début et de fin. |
| Dérangement (3e onglet) | Deux questions (quand, ce que tu vois) → raté d'ouverture, raté de fermeture ou pas de dérangement ; la conduite à tenir ; noté au journal de la mission si on vient d'une mission. |
| Réviser | Mémo PN (16 fiches), quiz PN avec explications, et 6 cas pratiques « remets les gestes dans l'ordre ». |

| Écran (activité LAM / S9) | Ce qu'il fait |
| --- | --- |
| Accueil | « Ma mission LAM / S9 », « Nouvelle mission », « Urgence ou aléa ? Fiches réflexes ». Cases en direct : contrôle de pose d'un DSh (LGV : interdit ; signal à moins de 30 m ou PN à moins de 3 km : à vérifier ; indicatif, le sens de la voie n'est pas dans les données), ligne et PK, une règle du mémo, la progression au quiz ; question du jour. |
| Nouvelle mission | AP LAM ou AP S9 ; lieu (position GPS ou ligne, PK, voie) ; LAM : nombre d'engins (3 au plus), agrément, mise en voie ou traversée de PN ; S9 : repère du bouclage et outils de la fiche de travail (DSh, SAM + pétard, commutateur de blocage, observation) ; chantier (consigne LAM ou fiche, CCh, RPTx). |
| Mission AP LAM | Avant (briefing, consigne LAM), vérifications de l'engin (agrément, agrès, limiteurs), mise en voie (5 minutes, ARF, PN, autorisation verbale), puis en voie : rappel du mode chantier et situations (SAM à franchir, appareil de voie, PN, traversée du personnel) notées au journal ; mise hors voie, stationnement, consigne rendue. |
| Mission AP S9 | Mise en place du bouclage sur ordre (dépêches), gestes selon les outils (emplacement du DSh, pose en 10 gestes, SAM et pétard, commutateur et cadenas), confirmation ; pendant : « Un train travaux doit passer » (pinces, pétard, SAM, dépêche… puis l'inverse) ; retrait et confirmation. |
| Carnet de dépêches | Chaque dépêche : avec qui, l'objet, le n° reçu et le n° donné, à l'heure ; l'appli propose un numéro à deux chiffres pris au hasard, sans suite avec les numéros déjà échangés (« Autre numéro » pour en tirer un autre). Le carnet et le journal se partagent par message. |
| Urgences (3e onglet) | Fiches réflexes du livret : conducteur défaillant, SAM franchi, gabarit ou point protégé engagé, dérive, vitesse excessive, conducteur électrique tombé ; aléas (consignes non respectées, panne, câble endommagé, changement de point de mise en voie ou d'organisation, aléa S9). Notées au journal si on vient d'une mission. |
| Réviser | Mémo LAM / S9 (20 fiches), quiz avec explications, et 7 cas pratiques « remets les gestes dans l'ordre ». |

### Quatrième activité : RSO (représentant de la sécurité opérationnelle)

| Écran (activité RSO) | Ce qu'il fait |
| --- | --- |
| Accueil | « Ma mission RSO » avec la prochaine chose à faire (vérifications, attestation à obtenir, ARF à délivrer, restitutions), « Écart ou danger ? Fiches réflexes », mémo et quiz RSO. |
| Nouvelle mission | Lieu (GPS ou ligne et PK), ISF (numéro reporté sur les ARF, validité, MOE travaux, présence continue), RCE des entreprises (spécialisée caténaire ou non), phases avec leurs mesures par voie recopiées de l'ISF (AVIC, AMHT, AAN et leurs PK). |
| Mission RSO | Vérifications d'avant travaux ; pour chaque phase, les attestations reçues (écarts de voie ou de PK signalés) puis l'ARF de chaque RCE, avec les PK les plus restrictifs calculés voie par voie ; annonce seule : l'AAN vaut autorisation, pas d'ARF ; entreprise spécialisée caténaire : ARF sans l'AMHT. Fin : ARF restituées (cadre C) avant de rendre l'AMHT, la voie (dépêche au CCh) et l'AAN. Carnet de dépêches, journal, PDF et clôture. |
| Aléas (3e onglet) | Danger grave et imminent, obstacle (coupure d'urgence, couverture), entreprise sans ARF, intervention non prévue à l'ISF, mesures non conformes, pas d'ISF, évolution des mesures, litige, dégradations. |
| Réviser | Mémo RSO (12 fiches), quiz (35 questions), 6 cas pratiques « remets les gestes dans l'ordre ». D'après le programme de formation RSO (Fer Expert). |

La mission RSO ne se partage pas encore sur un chantier partagé.

### Export PDF des journaux et de la fiche CADA

Le bouton « Journal » d'une mission PN ou LAM / S9, et « Partager › Fiche CADA en PDF » d'un chantier, ouvrent la
feuille « Exporter en PDF » : nom de l'agent (gardé sur le téléphone), signature au doigt (facultative, gardée pour la
mission ou le chantier), puis « Créer le PDF et partager » (menu de partage du téléphone, sinon téléchargement).

Le PDF (A4, jsPDF) est fait sur le téléphone, même sans réseau. Il porte « Créé le JJ/MM/AAAA à HH:MM » dans le
bandeau, le pied de chaque page et le nom du fichier (`Journal-PN-PN26-2026-11-25-1025.pdf`,
`Journal-AP-S9-A3-…`, `CADA-…`). Contenu : la mission ou le chantier ; un plan de situation dessiné depuis la
géométrie de la ligne (voie tournée pour que les PK croissent vers la droite, gares, PN, signaux, repères de PK, nord,
échelle, coordonnées et lien « Ouvrir dans une carte » ; zone de travail, points d'annonce et agents pour la fiche
CADA) ; les étapes par phase avec leur heure et leur dépêche ; le carnet de dépêches (LAM / S9) ; les événements ; deux
cadres de signature (l'agent, avec sa signature au doigt, et le CCh, RPTx ou responsable du chantier à signer sur le
papier). Le journal en texte reste dans le menu « ⋯ » pour un message rapide.

Les noms et notes en arabe ou avec des lettres hors alphabet latin s'impriment correctement : la police DejaVu Sans
(réduite aux caractères utiles, licence dans `app/src/assets/fonts/`) n'est chargée que si le texte en a besoin.

### Journal fiable

- **Annuler une étape cochée par erreur** : l'appli demande confirmation ; l'heure d'origine reste au journal, barrée
  « annulée à HH:MM », suivie d'une ligne « Annulé : … » (et la dépêche liée est marquée annulée).
- **Fin de mission** : une mission n'est « terminée » que quand toutes les étapes obligatoires sont faites (cocher la
  dernière seule ne suffit pas) ; l'heure de fin est celle de la dernière étape.
- **Après minuit** : une heure d'un autre jour que celui de la mission porte la date (`00:10 (26/11)`).
- **Stockage plein** : si le téléphone refuse d'enregistrer, une alerte le dit tout de suite (exporter, puis supprimer
  d'anciennes missions ou fiches) ; l'appli demande au téléphone de garder ses données durablement.
- **Fiches vides** : une mission ou un chantier créé puis abandonné avant la première saisie disparaît au lancement.
- Une mise à jour de l'appli n'interrompt jamais une feuille ouverte (signature, note…) ; le zoom à deux doigts reste
  possible partout.

### Mon planning ETF

Le planning « Sécurité chantiers » reçu chaque semaine par mail (PDF) s'importe depuis l'accueil ou l'écran
« Mon planning ETF ». Le PDF est lu sur le téléphone (pdf.js) : l'appli retrouve les jours (en-têtes « lun 23 nov »)
et la ligne de l'agent (choisie une fois dans la liste au premier import, puis retrouvée seule), et **ne garde que
cette ligne**, jamais le PDF ni les autres agents.

- **Accueil** : le service du moment (la nuit d'hier tant qu'elle n'est pas finie, sinon le jour), la semaine en un
  coup d'œil (L M M J V S D), et « Préparer » : chantier d'annonce, mission PN ou LAM / S9 selon le poste ([ANN],
  [APN], [APLAM/S9]…).
- **Préremplissage** : un nouveau chantier ou une nouvelle mission reprend la date, jour ou nuit, le chantier, le lieu
  et la prise de service du service du moment (modifiables), et le résumé du planning dans les notes.
- **Codes** : RH (repos hebdomadaire), Z (fin de la nuit du vendredi, comptée en grand déplacement), AMO (attente de
  mission), CP, JF ; les autres sont montrés tels quels.
- **Partager depuis Gmail (Android)** : l'appli installée apparaît dans le menu « Partager » d'un PDF
  (`share_target` du manifeste). Le service worker reçoit le PDF (`app/public/partage-sw.js`), le garde un instant
  dans le cache « asp-partage », puis ouvre « Mon planning » qui l'importe et vide le cache. Sur iPhone, ce menu
  n'existe pas pour les applis web : on enregistre le PDF puis on l'importe. Plusieurs PDF peuvent être choisis ou
  partagés ensemble (un seul message à la fin).
- Un définitif n'est jamais remplacé par le provisoire de la même semaine (statut lu dans le nom du fichier). Les
  provisoires « courts » (3 pages) n'ont qu'une partie des agents : l'appli le dit si la ligne n'y est pas.

Code : `app/src/planning/` (`lire.ts` lecture du tableau par la position du texte, `jour.ts` sens d'une case,
`store.ts` semaines gardées). Vérifié sur 28 plannings réels (S20 à S49) : chaque case retrouvée à l'identique.

## Repérage

| Fonction | Ce qu'elle fait |
| --- | --- |
| Me repérer | Rattache la position GPS à la ligne la plus proche : PK, vitesse, électrification, signaux, PN, gares autour. Appui long sur la carte : « me placer ici ». Loin des voies : la voie la plus proche et sa distance ; à l'étranger : « Hors du réseau ferré français ». |
| Suivre le PK | Compteur PK au mètre qui défile en avançant, dans les deux sens. |
| Aller au PK | Taper un PK, le voir sur la carte, la distance depuis ta position et l'itinéraire. |
| Recherche, couches, mes accès, signalements | Recherche de ligne, gare ou PK ; couches de la carte ; import de ses accès (KML, KMZ, lien Google My Maps) ; « Signaler une anomalie » est dans le Menu. |

## Code d'accès

L'appli s'ouvre avec un code personnel de 8 signes (par exemple `ABCD-EF23`), vérifié en ligne au premier
lancement, puis **chaque minute** tant que l'appli est ouverte et à chaque retour sur l'appli. Un code coupé,
supprimé ou arrivé à sa fin ferme l'appli dans la minute sur les téléphones connectés.

Chaque code a, au choix de l'administrateur à sa création :

- **une durée** : 1 heure, 1 jour, 7 jours, 30 jours ou sans limite (l'appli se ferme à l'heure de fin, même sans
  réseau) ;
- **un temps sans réseau** : réseau obligatoire (5 minutes de tolérance), 24 heures, 7 jours ou 30 jours. Sans
  réseau, la coupure ne peut pas arriver jusqu'au téléphone : l'appli reste ouverte ce temps-là après la dernière
  vérification, puis demande du réseau.

L'administrateur ouvre `https://mdbenjemaa.github.io/asp-rail/#admin` (lien « Espace administrateur » sous l'écran du
code) et se connecte avec son e-mail et son mot de passe. L'espace administrateur est un écran plein, comme l'appli,
avec cinq onglets en bas (données relues toutes les 30 secondes) :

- **Aujourd'hui** : combien d'agents en poste, sur les chantiers, en ligne, de chantiers ouverts ; **à surveiller**
  (agent en mission sans nouvelles depuis 10 minutes, appel du chef d'équipe sans réponse, chantier ou code qui
  arrive à sa fin) ; les chantiers ouverts (qui est sur place, dernier appel) ; qui est sur le terrain ; les arrivées,
  ouvertures de mission et prises de poste des dernières 24 heures ; « Nouvel agent », « Nouveau chantier ».
- **Agents** : un code par personne (ou équipe), avec son état (en poste depuis…, mission ouverte, sur le chantier,
  en ligne, vu il y a…). « Nouvel agent » : nom, durée, temps sans réseau, case **chef d'équipe** ; le code s'affiche,
  prêt à envoyer (le lien remplit le code tout seul). La fiche d'un agent : son code à envoyer, la case chef d'équipe,
  **ses téléphones** (« Android · Chrome · appli installée », vu il y a… : un identifiant tiré au hasard sur le
  téléphone, rien d'autre ; 20 au plus par code), son historique sur 7 jours, et à part « Couper le code »,
  « Réactiver » (un code arrivé à sa fin repart sans limite) et « Supprimer ».
- **Chantiers**, **Archives**, **Entreprise** : voir plus bas. Le menu « ⋯ » en haut donne le compte connecté, le
  choix de l'entreprise, « Revenir à l'appli » et « Se déconnecter ».

Côté serveur (projet Supabase « asp-rail », propre à ASP Rail ; adresse dans `app/src/lib/server.ts` ; schéma complet dans
`supabase/migrations`, à appliquer dans l'ordre, le socle `20261124_asp_socle.sql` en premier) : tables `asp_codes` (avec `expire_le`, `hors_ligne_h` et
`entreprise_id`) et `asp_appareils` (lecture et écriture réservées aux administrateurs de l'entreprise), fonctions
`asp_verifier_code` (seule ouverte sans compte : répond oui ou non, pourquoi — coupé, fini, inconnu —, le nom du code,
sa fin, son temps sans réseau et son entreprise ; note le téléphone), `asp_logo` et `asp_creer_code`. Les chantiers,
missions et plannings, eux, ne quittent le téléphone que si l'agent les partage sur un chantier partagé (ci-dessous).

## Fin de mission : clôture et archives

À la fin de chaque mission — chantier de l'ASP, mission d'agent PN, mission AP LAM / S9, poste d'annonceur, de
répétiteur ou de sentinelle — l'agent **clôture** :

1. **un dossier PDF complet**, créé sur le téléphone, avec son nom et sa signature (et celle du responsable du chantier
   ou de l'ASP) : pour l'ASP, le compte rendu de l'intervention, le plan et toute la fiche CADA ; pour les autres, le
   journal ou le compte rendu complet. Un bandeau « Dossier de fin de mission · clôturé le … » est en tête ;
2. **téléchargé** par le partage du téléphone (Enregistrer dans Fichiers, mail, WhatsApp…) ;
3. **archivé et verrouillé** : la mission quitte les listes, plus rien ne la modifie (même un écran resté ouvert), et
   elle s'ouvre en lecture seule ; le dossier reste dans « Mes archives » (accueil), prêt à être retéléchargé ;
4. **envoyé à l'entreprise** de l'agent (celle de son code d'accès) : sans réseau, il attend et repart tout seul
   (ouverture de l'appli, retour du réseau, toutes les 5 minutes), ou par « Renvoyer ».

Tant qu'une mission finie (ou d'un jour passé, depuis moins de 14 jours) n'est pas clôturée, l'accueil le rappelle
(« Une mission à clôturer »). On clôture aussi depuis la fiche du chantier (« Fin de mission »), la feuille
« Intervention finie », l'écran d'une mission PN ou LAM / S9 (et son menu « Plus d'actions »), ou « Mon poste ».

Côté entreprise : onglet **Archives** de l'espace administrateur — les dossiers reçus, par mois, à chercher (chantier,
agent) et filtrer (ASP, PN, LAM / S9, chaîne), à télécharger ou supprimer. Côté serveur : table `asp_archives` et
espace de stockage privé `asp-archives` (`<entreprise>/<AAAA-MM>/<réf>.pdf`), lisibles et supprimables seulement par
les administrateurs de l'entreprise ; fonction serveur `asp-archive` (`supabase/functions/asp-archive`), qui vérifie le
code d'accès, refuse ce qui n'est pas un PDF (10 Mo au plus, 40 dossiers par code et par jour) et ignore un envoi
répété. Les dossiers contiennent des noms et des signatures : l'entreprise décide combien de temps elle les garde.

## Espace par entreprise

Chaque entreprise cliente a son espace : **ses codes d'accès, ses chantiers partagés, ses administrateurs, son nom et
son logo**. L'espace administrateur montre l'entreprise choisie (menu « ⋯ » en haut quand il y en a plusieurs).

- **L'administrateur d'ASP Rail** (table `asp_admins`) voit toutes les entreprises (menu « ⋯ »). Il crée
  une entreprise, règle **son contenu dans l'appli** (lecture du planning ETF, mémos, quiz et cas pratiques : rien
  n'est activé pour une nouvelle entreprise) et **invite son administrateur** : un lien à envoyer (WhatsApp, SMS,
  mail), valable 7 jours et une seule fois, où la personne choisit elle-même son mot de passe. « Nouveau lien » sert
  aussi quand un administrateur d'entreprise a oublié son mot de passe.
- **L'administrateur d'une entreprise** ne voit que la sienne : codes de ses agents, chantiers partagés, nom et logo,
  agents actifs (aujourd'hui, 7 jours, 30 jours : quels codes ont servi et quand). Le contenu de l'appli est réglé par
  l'administrateur d'ASP Rail.

Côté agents : le nom et le logo de l'entreprise s'affichent sur l'accueil et en tête des PDF ; ce qui n'est pas inclus
(carte « Mon planning ETF », mémos, quiz, question du jour, cas pratiques ; l'onglet « Réviser » s'il ne reste rien)
disparaît à la vérification suivante du code. Les fiches réflexes des onglets Dérangement (PN) et Urgences (LAM / S9)
et « Mes gestes et signaux » restent pour tous. Sur un chantier partagé, des agents de plusieurs entreprises peuvent se
retrouver (il suffit d'un code d'accès valable et du code du chantier) : l'entreprise de chacun est indiquée.

Côté serveur : tables `asp_entreprises` (nom, logo, contenu), `asp_entreprise_admins` et `asp_invitations` (jeton
gardé en empreinte SHA-256 seulement) ; droits par entreprise sur toutes les tables (`asp_peut_gerer`) ; fonctions
`asp_mon_role`, `asp_resume_entreprises`, `asp_creer_entreprise`, `asp_maj_entreprise`, `asp_supprimer_entreprise`,
`asp_inviter_admin`, `asp_voir_invitation`, `asp_accepter_invitation`, et la fonction serveur `asp-invitation`
(`supabase/functions/asp-invitation`), qui crée le compte de la personne invitée avec le mot de passe qu'elle a choisi.

## Fiches chantier

Une **fiche par chantier** (onglet « Documents » de l'appli ; « Chantiers » › « Fiches chantier » de l'espace
administrateur) : photos, état du chantier, **formations nécessaires** et **documents**. L'administrateur et les responsables
qu'il désigne la mettent à jour ; tous les agents de l'entreprise la consultent, sauf si l'administrateur la réserve aux
agents inscrits. Seuls les inscrits confirment « J'ai lu » et signent. Les dossiers personnels restent privés.

Côté serveur : `asp_doc_chantiers` (`consultation` : `tous` ou `inscrits`), `asp_doc_formations`, `asp_doc_membres`,
`asp_documents` ; règle de lecture dans `asp_doc_consulte`. Test : `supabase/tests/fiche_chantier.test.sql`.

## Chantier partagé

L'administrateur crée un **chantier partagé** (onglet « Chantiers » de l'espace administrateur : un nom, une
durée de 12 heures à 31 jours) et envoie son **code de 6 signes** (`K7P-3QX`, ou le lien `…/asp-rail/#chantier=K7P-3QX`)
aux intervenants : ASP, agent PN, AP LAM / S9. Seuls ceux qui ont rejoint ce chantier se voient.

Chacun choisit, d'un interrupteur sur l'accueil (ou Menu › Chantier partagé), de partager **son chantier ou sa
mission**, avec son nom et son téléphone :

- **ASP** : zone de travail, points d'annonce, agents de la chaîne à leur PK, et l'état de l'annonce (« Chaîne
  d'annonce en place depuis 22:05 · travaux en cours », « levée à 05:05 ») ;
- **agent PN** : le PN gardé et son état (en poste, arrivée d'un mobile travaux, mise en voie d'un LAM, mission finie) ;
- **AP LAM / S9** : le lieu, la protection ou le LAM en voie, un passage de train travaux.

Sur la carte, chaque intervenant a sa couleur (ASP bleu canard, agent PN orange, AP LAM / S9 violet ; cerclé de vert
quand c'est en place) ; en le touchant : qui, quoi, l'état, l'heure de mise à jour et **Appeler**. L'accueil liste les
intervenants avec « Voir sur la carte » et « Appeler ». L'appli lit le chantier toutes les 30 secondes et renvoie ce
qu'elle partage dès que ça change (au moins toutes les 2 minutes) ; un partage sans nouvelle depuis 12 heures n'est
plus montré. Information entre intervenants, à titre indicatif : les dépêches, l'AAn et les annonces font foi.

### Présence, chef d'équipe et appel

Dès qu'un agent a rejoint un chantier partagé, sa **présence** part d'office (sans interrupteur) : qu'il est sur le
chantier, sa mission du jour (ou celle qu'il partage) et son état — ouverte, en poste depuis…, finie —, avec l'heure
et le PK, son nom et son téléphone. **Pas de position GPS.** L'agent en est prévenu dans le panneau du chantier
partagé ; pour arrêter, il quitte le chantier. La présence est renvoyée quand elle change, au moins toutes les
2 minutes (sinon : « pas de nouvelles depuis… »).

Le **chef d'équipe** (case cochée par l'administrateur sur son code d'accès) voit dans ce panneau **Mon équipe** :
chaque agent du chantier, son état, depuis quand, où, vu il y a…, avec « Appeler », et l'historique du chantier. Il
**fait l'appel** : chaque agent du chantier voit un bandeau « Appel de … · Présent » sur tous les écrans de l'appli
(le téléphone vibre si possible ; l'appli doit être ouverte : elle lit le chantier toutes les 30 secondes) et a
15 minutes pour répondre ; le chef voit qui a répondu et qui manque, avec « Appeler », et peut relancer. Le chef compte
présent d'office.

Côté administrateur, l'onglet **Chantiers** : créer un chantier (nom, durée ; le code s'affiche, prêt à envoyer), et
pour chacun, qui est sur place et en poste, le dernier appel (présents, sans réponse), ce que chacun partage sur la
carte, l'historique, « Arrêter le chantier » et « Supprimer ».

Côté serveur : tables `asp_sessions` et `asp_partages`, `asp_presences` (une ligne par téléphone et chantier),
`asp_presence_journal` (chaque changement : rejoint, mission ouverte, en poste, finie, quitte), `asp_appels` et
`asp_appel_reponses`, toutes lisibles seulement par les administrateurs de l'entreprise qui a créé le chantier ;
colonne `chef` sur `asp_codes`. Fonctions `asp_creer_session` (administrateur), `asp_rejoindre_session`,
`asp_partager`, `asp_voir_session` (avec l'appel en cours), `asp_presence`, `asp_repondre_appel`, et pour le chef
d'équipe seulement `asp_equipe` et `asp_lancer_appel` (chacune vérifie le code d'accès et que le chantier partagé est
ouvert ; 40 partages, 60 présences et 24 ko par partage au plus). Un chantier arrêté ou fini disparaît des téléphones ;
il est effacé 7 jours après, avec ses présences, son journal et ses appels.

## Développement

```bash
cd app
npm ci
npm run dev      # http://localhost:5173
npm test         # tests unitaires (règles de l'annonce, 7 exercices du support, PK, GPS, recherche…)
npm run check    # tout : lint, tests unitaires, construction, puis tests dans un vrai navigateur
```

Le moteur de l'annonce est dans `app/src/asp/rules.ts` (testé dans `rules.test.ts` et `cas.test.ts`) ; les écrans de
l'ASP dans `app/src/asp/`, l'activité PN dans `app/src/pn/`, LAM / S9 dans `app/src/lam/`, le code d'accès dans
`app/src/access/` et l'administration dans `app/src/admin/`. Partagé : `lib/collection.ts` (missions gardées sur le
téléphone, brouillons, stockage plein), `lib/temps.ts` (heures et dates), `lib/pdfKit.ts` (mise en page des PDF),
`app/` (thème, mise en page, accès, signalements, création — sortis de `App.tsx`).

L'import d'un lien Google My Maps (« Mes accès ») passe par la fonction serveur `asp-mymaps`
(`supabase/functions/asp-mymaps`, propre à ASP Rail) : le navigateur ne peut pas lire Google directement.

### Base de données : recréer, tester, comparer

```bash
bash scripts/tester_base.sh                         # Supabase local (Docker) : migrations + tests de cloisonnement
PROD_DB_URL='postgresql://…' bash scripts/ecart_schema.sh   # écart entre la production et le dépôt
```

`tester_base.sh` recrée la base depuis `supabase/migrations` dans un Supabase local, puis lance
`supabase/tests/cloisonnement.test.sql` (pgTAP) : RLS partout, rien d'ouvert à `anon`, un administrateur ne voit,
ne modifie ni ne crée rien dans une autre entreprise, un e-mail non confirmé ne donne aucun droit.
`ecart_schema.sh` compare l'empreinte du schéma (`supabase/tests/empreinte.sql` : tables, colonnes, contraintes,
index, fonctions et leurs droits, règles RLS, espaces de stockage) entre la production, lue en lecture seule, et la
base recréée. **Toute modification de la base passe par une migration dans le dépôt.**

Le workflow GitHub « Vérifier » (`.github/workflows/verifier.yml`) lance l'appli (lint, tests, construction, tests
dans Chrome) et la base à chaque pull request, et chaque nuit compare la production au dépôt si le secret
`PROD_DB_URL` est défini.

### Tests dans un navigateur

`npm run e2e` (après `npm run build`) ouvre l'appli construite dans Chrome et, s'il est installé
(`npx playwright install webkit`), dans Safari (WebKit, le moteur de l'iPhone), en téléphone simulé avec un GPS simulé
le long de la ligne 830 000 à Lieusaint. Repérage : premier lancement, Me repérer, suivi du PK, recherche, Aller au
PK, couches, mes accès, signalements, menu, GPS refusé, petit écran, sans réseau. ASP : code d'accès (refusé,
accepté, gardé, coupé pendant que l'appli est ouverte, arrivé à sa fin, réseau obligatoire, lien reçu), espace administrateur (durée, sans réseau, en ligne, téléphones), espace par entreprise (contenu, nom et logo, lien d'invitation, administrateur d'une seule entreprise), nouveau chantier pas à pas (position, vitesse de la ligne,
résultat, annonceurs, fiche, modification d'une étape, check-list, résumé, PDF, carte, rechargement), interdiction
obligatoire corrigée en un toucher, agent déplacé sur la carte (au doigt dans Chrome, à la souris dans Safari, PK enregistré, Annuler), bouton retour du téléphone, onglets Calcul et Réviser, petit écran. PN et
LAM / S9 : missions pas à pas, dépêches, journal et PDF, annulation d'une étape, nom en arabe dans le PDF. Planning
ETF : import d'un faux planning (agents fictifs), choix de sa ligne, semaine, chantier prérempli, plusieurs PDF
d'un coup, partage depuis Gmail (envoi au service worker, Chrome). Dans
Safari, six tests qui simulent des capteurs ou des gestes propres à Chrome sont sautés (raison indiquée dans le test).
Internet est coupé pendant les tests (le serveur du code est simulé). `SHOTS=1` enregistre des captures dans
`app/e2e-shots/`.

## Publication

```bash
bash scripts/deploy_pages.sh
```

Lance le lint et les tests unitaires, construit l'appli avec le bon chemin (`/asp-rail/`), la teste dans un
navigateur, puis la publie sur la branche `gh-pages` (GitHub Pages). Si un test échoue, rien n'est publié.

Tout ce qu'ASP Rail garde sur le téléphone porte le préfixe `asp-`, pour ne jamais se mélanger avec une autre appli
publiée sur le même site (`mdbenjemaa.github.io`).

## Licence

**Tous droits réservés** (fichier `LICENSE`) : le code est visible, mais il ne peut être ni copié, ni modifié,
ni réutilisé sans l'accord écrit de l'auteur.

Les dessins de la signalisation sont faits pour l'appli d'après la description réglementaire de chaque signal
(forme, couleurs, feux, inscriptions) : `scripts/dessiner_signaux.py`, rendu avec rsvg-convert
et la police Roboto.

Données : © SNCF Réseau (open data), © contributeurs OpenStreetMap (ODbL), fond plan OpenFreeMap / OpenMapTiles,
photo aérienne © IGN. Règles de l'annonce : d'après le support « TES M – compétence ASP » (S2MIH).
