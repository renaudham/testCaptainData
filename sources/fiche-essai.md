# Protocole initial P01 · v03 avec API Postman

Cette fiche décrit le protocole initial, avant le déplacement du code de `essais/linkedin/v03/` vers `sources/`. Le run 17 reste la dernière lecture complète (97 profils sur dix pages). Le run 18 s’est arrêté après la réorganisation. Le run 27 a vérifié la lecture d’un profil déjà sélectionné et de son organisation. [Guide Postman courant](../docs/poc/Mode-emploi-Postman.html) · [État des essais](../index.html#dernier-run)

Le protocole initial portait sur une à cinq pages CTO. Une page sélectionne jusqu’à trois profils. Dès deux pages, le moteur sélectionne jusqu’à vingt profils par page et déduplique par URL. Postman déclenche les opérations par HTTP. Node.js et Puppeteer gèrent la lecture, l’état local et la reprise.

## Utilisation locale

Pour la version actuelle, suivre le [mode d’emploi Postman](../docs/poc/Mode-emploi-Postman.html#serveur). Dans le protocole historique, les commandes ci-dessous étaient lancées dans le dossier v03. Le chemin standard est à adapter si Chrome a été installé ailleurs.

```powershell
$env:P01_NAVIGATEUR = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
npm run api:dev
```

Puppeteer utilise l’installation de Chrome indiquée. `api:dev` redémarre le serveur à chaque modification du code. L’API écoute sur `127.0.0.1:3001` en mode passif. `GET /` indique l’état de la collecte, la disponibilité du navigateur et les routes. Le lancement et la reprise du pilote répondent `503 collecte_desactivee`. Les GET de suivi et de résultats lisent les essais enregistrés dans v03.

Importer [la collection Postman v03](Captain-Data-v03.postman_collection.json) ou configurer `baseUrl` à `http://127.0.0.1:3001`. Envoyer les POST avec `Content-Type: application/json`.

| Action | Méthode et chemin | Corps JSON |
|---|---|---|
| Vérifier l’API | `GET /` | |
| Ouvrir le navigateur dédié | `POST /api/v1/session` | `{}` |
| Lancer le pilote | `POST /api/v1/workflows` | `{"keywords":"CTO","pages":1,"arreterApresPremiere":true}` |
| Suivre | `GET /api/v1/workflows/{{workflowId}}` | |
| Lire les résultats | `GET /api/v1/workflows/{{workflowId}}/results` | |
| Reprendre le pilote | `POST /api/v1/workflows/{{workflowId}}/resume` | `{}` |

La route de session ouvre Chrome sur [la page de connexion LinkedIn](https://www.linkedin.com/login) et répond `202` quand la fenêtre est ouverte. Si `pageConnexionChargee` vaut `false`, Chrome reste ouvert. Ouvrir le lien dans cette fenêtre et se connecter manuellement. La route répond `503 navigateur_non_configure` si Chrome n’a pas été configuré au démarrage. Fermer la fenêtre dédiée pour libérer le profil avant tout essai. Une seconde ouverture pendant que le profil est utilisé répond `409`.

Conserver le `workflowId` retourné avec le `202` et suivre `statusUrl`. La requête Postman **2c. Lancer cinq pages CTO sans pause** utilise `pages: 5` et `arreterApresPremiere: false`. Après une interruption, attendre `actif: false`, examiner le motif, puis reprendre avec le même identifiant. Comparer les fiches déjà lues et vérifier l’unicité des URL. Chaque fiche garde la page, l’URL de recherche et le rang de sa première carte.

Chaque nouvel essai reçoit un identifiant et un dossier privé `run-NN` qui contient `etat.json`, `resultats.json`, `bilan.md` et le bilan détaillé `bilan.html`. Le comparatif local `runs/bilans.html` regroupe les exécutions. Noter dans le bilan l’empreinte ou la référence immuable du code exécuté au moment de l’essai. Un POST de reprise conserve le dossier et l’identifiant. Les résultats HTTP reflètent le dernier point écrit et peuvent être partiels tant que `isFinal` vaut `false`. Après l’arrêt du serveur, un état `en_cours` avec `actif: false` signale un traitement à reprendre explicitement.

## Protocole historique de collecte réelle

La copie d’exécution doit être privée et hors dépôt, avec des droits Windows vérifiés pour `.browser-profile` et les dossiers d’essai. La préparation du profil dédié reste locale. Le serveur lit le chemin du navigateur via `P01_NAVIGATEUR` ou l’argument local `--navigateur`. Aucun secret n’entre dans les requêtes Postman.

Le lancement explicite `npm.cmd run api -- --autorise` active la collecte uniquement dans un périmètre déjà autorisé. Si une connexion est requise dans ce périmètre, elle est effectuée manuellement dans le navigateur dédié, puis la fenêtre est fermée. Le `POST` de lancement utilise ensuite le même profil et accepte de une à cinq pages CTO. La session connectée reste dans le profil local. En cas de blocage, consulter l’état avant toute décision de reprise.

## Vérification de v03

```powershell
npm.cmd run typecheck
npm.cmd test
```

Les contrôles HTTP utilisent l’injection Fastify. Un diagnostic séparé peut ouvrir un vrai navigateur sur `about:blank` à la suite d’une requête HTTP locale. Indiquer un navigateur installé via `P01_NAVIGATEUR`, puis exécuter `npm.cmd run test:navigateur-local`. Le diagnostic utilise un profil temporaire, lit le titre d’une page neutre et rend le verdict par HTTP. Il ne lance aucune recherche, ne lit aucun profil et ne crée aucun résultat de collecte.
