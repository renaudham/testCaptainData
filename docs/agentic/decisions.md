# Captain Data · État de reprise

## État du POC

Le run 12 a répondu au périmètre demandé avec 49 profils sur cinq pages. Le run 17 reste la dernière lecture complète, avec 97 profils sur dix pages et un JSON final confirmé par l’API. Un traitement séparé a enrichi 74 des 76 organisations liées au run 17 et s’est arrêté après des réponses HTTP 429 répétées.

Le run 18 a enregistré huit pages et 77 liens après la réorganisation, puis s’est arrêté sur une demande de connexion avant la lecture des profils. Les runs 25 et 27 sont des essais historiques ciblés sur des profils déjà sélectionnés et leurs organisations. Visuary comptait alors 12 champs renseignés sur 13. Après l’avis LinkedIn signalant de nombreux accès aux profils, les collectes automatisées réelles sont suspendues; ces essais historiques ne constituent pas une autorisation de les reprendre.

La recherche et la pagination de la version réorganisée restent à vérifier de bout en bout, mais aucune nouvelle collecte réelle n’est prévue après l’avis de restriction. Le correctif a passé 46 tests applicatifs, 14 tests Chrome locaux, le lint et la vérification TypeScript dans les contrôles antérieurs; lors de la reprise actuelle, `npm test` (46 tests), le lint et TypeScript ont été revérifiés. [État des essais](../../index.html#dernier-run) · [Bilan partageable](../poc/Bilan-Presentation-Captain-Data.html)

## Cadrage initial du kit CD-00

Responsable : Renaud. Revue du 18 décembre 2026. Lot CD-00, installation du dispositif uniquement, validation humaine en attente.
- Références locales : [guide](index.html), [checklist](CHECKLIST-PILOTE-QUOTIDIEN.md), [règles](../../AGENTS.md), [kit de référence](../../kit-equipe-agentique/README.md).
- Dossier privé hors livraison : [registre des essais](../../index.html), [brief](../poc/demande-originale.md), [conception](../poc/Cadrage-Test-Captain-Data.html) et [alternatives](../poc/Pistes-Test-Captain-Data.html). Ne pas publier les documents de préparation ni les données personnelles.
- Priorité documentaire : préparer un essai qui recherche des profils LinkedIn réels puis récupère le détail des profils trouvés. La source et le périmètre d’accès restent à définir et à autoriser. Aucun fichier applicatif ni outil de build attendu dans CD-00.
- Après accord sur CD-00, soumettre le premier lot à un accord distinct avant développement ou essai. Tout accès à la source demande aussi une autorisation. Après un essai, faire examiner les résultats par Renaud avant toute extension.
- Aucun serveur requis. Ni Git, ni CI, ni environnement de déploiement initialisés par ce lot. Avant création du dépôt, définir la sélection des fichiers publics et privés.

## Vérification CD-00 · Historique CLI
37 fichiers de référence comparés octet par octet. 4 TOML lisibles et 6 en-têtes SKILL vérifiés. Guide contrôlé statiquement. Session neuve CLI 0.179.0-alpha.5.1 en lecture seule : bon dossier, consignes CD-00 reconnues, six skills déclarés et délégation déclenchée. Configuration locale signalée non approuvée ; lecture par le spécialiste bloquée par le runtime Windows. Profils personnalisés non confirmés. Navigation locale file: refusée par les outils navigateur. À reprendre ensemble avant CD-01. Aucun changement de confiance effectué.

Les essais en CLI normale et en session éphémère ont terminé sans preuve de lecture par un spécialiste local. Le code de sortie de la CLI ne valide pas les profils.


## Recette Desktop CD-00
[Annexe et protocole](kit-ia.html). La délégation et la lecture locale ont abouti dans le fil de coordination. Les essais CLI antérieurs restent consignés ci-dessus.

| Contrôle | Preuve acquise | Suite |
| --- | --- | --- |
| A · Délégation Desktop | Racine vérifiée. Trois spécialistes ont lu les fichiers locaux et remis leurs constats dans le fil. | Trace disponible dans le fil. |
| B · Quatre profils nommés | Quatre TOML valides. Le lanceur accessible ne permet pas de sélectionner un profil local. | Prouver les quatre lancements nommés et leurs retours. |
| C · Six skills | Six `SKILL.md` lus. `cadrage-tache` et `conception-tests` appliquées au cadrage. | Prouver la sélection native des six skills dans le client. |
| D · Navigation | 153 liens locaux vérifiés, dont 63 ancres résolues. Le navigateur interne était indisponible avant ouverture. | Rejouer le parcours kit → guide → rôles → kit dans le navigateur autorisé. |

Pour chaque reprise, consigner le client, le fil, la racine, le résultat et la trace. **Validation humaine de CD-00 en attente.** Après examen des preuves, consigner la décision de Renaud et ses conditions. Un accord distinct reste requis avant développement ou essai.


## Méthode POC
Le [premier essai réel P01](../../index.html#bilan) a été lancé par Renaud via Postman sur la v03, avec une page CTO et un arrêt prévu après la première fiche lue. La recherche a trouvé 9 liens distincts, dont 3 sélectionnés. La lecture a échoué au rang 1 avec `selector_mismatch`. Le résultat est de 0 fiche lue et 3 restantes en 18,2 s. La cause exacte reste à établir.

La v03 reconnaît les deux rendus de l’en-tête observés. Le passage de validation `run-03` a lu trois fiches, avec arrêt après la première et reprise au même identifiant. Le JSON final contient trois URL conformes et distinctes. Nom et intitulé sont présents sur les trois fiches. Employeur explicite et localisation sont absents de l’export. Durée cumulée de 5,5 s. Les passages en échec sont conservés.

La v03 a d’abord été testée via son API sur deux pages CTO. Le `run-06` a été repris au même identifiant après 16 fiches et terminé avec 19 URL uniques, dont 9 de la page 1 et 10 de la page 2. Les 16 premières fiches ont été conservées sans relecture.

Le `run-09` a confirmé le parcours complet sans pause en 43,3 s et sans incident. Le JSON final compte 19 noms, intitulés, localisations et postes actuels, 7 employeurs avec lien LinkedIn, 15 établissements de formation et aucun extrait Infos. Les pages société n’ont pas été ouvertes. Le contrôle final écarte les degrés de relation des intitulés.

Le `run-10` historique a couvert cinq pages CTO via l’API v03. Le JSON final contenait 49 URL uniques (9, puis 10 par page), 35 employeurs et 33 liens relevés sur les profils. Durée de 126,955 s et aucun incident. Sur les 19 profils du `run-09` retrouvés, 12 employeurs et 10 liens ont été renseignés, contre 7 et 7. Le [bilan HTML](../../index.html#bilan-cinq-pages) contient les données mesurées et la projection du temps machine. Les procédures de collecte réelle sont suspendues; le [guide Postman](../poc/Mode-emploi-Postman.html#tests) décrit les vérifications locales.

Le `run-11` confirme la reprise à cinq pages après arrêt du serveur de test. L’identifiant, les 12 fiches déjà lues et leurs tentatives sont conservés. Les 37 fiches restantes ont été traitées. Le JSON final contient 49 URL uniques et le serveur rejette la reprise d’un workflow terminé. Le test local vérifie aussi la reprise depuis trois pages enregistrées avec recouvrements entre pages.

Les bilans HTML détaillés des onze exécutions v03 ont été reconstruits à partir des états locaux. Le [comparatif HTML](../../runs/bilans.html) et sa [version Markdown](../../runs/bilans.md) renvoient à chaque bilan et à ses preuves. Les nouveaux essais actualisent ces comparatifs et produisent les deux formats par exécution.

La détection HTTP 429 a été étendue aux réponses Fetch/XHR du cadre principal et de l’origine suivie. Un 429 arrête le workflow et laisse les fiches durables consultables. L’incident affiche le statut HTTP et le type de réponse dans les rapports. La reprise de ce workflow est refusée. Le budget des indisponibilités temporaires reste d’une relance par fiche. Les tests Chrome utilisent un serveur local et un profil temporaire. Le test du workflow vérifie la conservation des résultats, le suivi des tentatives et le 409 de reprise. [Règles et recette locale](../poc/Mode-emploi-Postman.html#relances)

Le `run-12` a terminé cinq pages CTO via l’API sans pause en 129,6 s. Les 49 fiches uniques correspondent à 49 tentatives, sans relance ni 429 détecté. L’état, le JSON et le bilan HTML concordent. Les 33 liens employeurs sont distincts. L’enrichissement est resté au stade de la conception pour cet échantillon et a fait l’objet d’un essai séparé sur le run 17. Bilan détaillé local dans `runs/run-12/bilan.html`. [Annexe employeurs](../poc/Extension-Employeurs-Captain-Data.html)

La recette v03 sur un échantillon fixe de trois profils compare la fiche seule avec les sous-pages Expériences puis Compétences, lorsqu’un lien les propose. La lecture a ajouté 6 expériences et 42 compétences en 18,2 s. Deux listes de compétences restent partielles. Les trois profils sont lus et aucune fiche société n’est ouverte. Le premier passage a été arrêté trop tôt par le contrôle de fin de défilement. Le passage de diagnostic a retrouvé les mêmes vingt compétences sur les deux listes partielles. Dans Edge, le bouton adjacent développe les profils recommandés. [Bilan retenu](../../runs/comparaison-sous-pages/bilan.html) · [Premier passage](../../runs/comparaison-sous-pages/bilan-premiere-lecture.html) · [Vérification du chargement](../../runs/comparaison-sous-pages/bilan-verification-chargement.html)

Le run 13 traite dix pages CTO et 97 profils uniques avec la v03 enrichie. Le temps cumulé est de 800,5 s, soit 8,25 s par profil, contre 2,65 s au run 12. Les reprises au même identifiant ont conservé les pages et profils lus. Deux nouvelles tentatives de fiche ont abouti. Le JSON final est complet et aucun HTTP 429 n’a été consigné. Dans les 44 profils communs, la formation passe de 34 à 42 profils et l’employeur reste à 31. [Comparatif des runs 12 et 13](../../runs/comparaison-run-12.html) · [Bilan du run 13](../../runs/run-13/bilan.html)

- Avant décision, préciser l’hypothèse, la source, le périmètre d’accès autorisé, les données utilisables, les résultats attendus, les critères d’arrêt et la preuve de comparaison. Un contrôle bloqué reste ouvert. Consigner ce qu’il empêche de conclure et soumettre la suite à Renaud.
- Après un essai autorisé, conserver la version exacte, les données de référence, les répétitions, les preuves, les échecs et les temps. Distinguer vérifications statiques, observations d’exécution et validation humaine. Reporter la décision au [registre des essais](../../index.html) avant de soumettre une extension à un nouvel accord.
