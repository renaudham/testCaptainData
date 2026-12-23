# Essai P01 · v02 avec API Postman

v02 reprend le moteur TypeScript de [v01](../v01/fiche-essai.md) pour une page CTO et jusqu’à trois profils distincts. Postman déclenche les opérations par HTTP. La lecture des pages rendues, l’état local et la reprise sont gérés par le code Node.js et Puppeteer.

## Utilisation locale

Dans le dossier v02, installer les dépendances verrouillées si besoin, puis démarrer l’API locale.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run api
```

Cette commande écoute sur `127.0.0.1:3000` en mode passif. Les deux POST répondent `503 collecte_desactivee`. Les GET permettent de consulter les états et les résultats déjà enregistrés dans v02.

Configurer `baseUrl` à `http://127.0.0.1:3000` dans Postman. Envoyer les POST avec `Content-Type: application/json`.

| Action | Méthode et chemin | Corps JSON |
|---|---|---|
| Lancer le pilote | `POST /api/v1/workflows` | `{"keywords":"CTO","pages":1,"arreterApresPremiere":true}` |
| Suivre | `GET /api/v1/workflows/{{workflowId}}` | |
| Lire les résultats | `GET /api/v1/workflows/{{workflowId}}/results` | |
| Reprendre le pilote | `POST /api/v1/workflows/{{workflowId}}/resume` | `{}` |

Conserver le `workflowId` retourné avec le `202` et suivre `statusUrl`. Pour vérifier une reprise, attendre que `actif` devienne `false` et que le JSON de suivi indique une fiche lue. Reprendre le même identifiant et comparer le JSON final avec les trois profils. Omettre `arreterApresPremiere` pour poursuivre jusqu’au bout dès le premier lancement.

L’état, les résultats et le bilan restent dans le dossier `run-NN` alloué à l’essai. Un POST de reprise conserve ce dossier et l’identifiant. Un nouveau POST de création demande un nouvel essai. Les résultats HTTP reflètent le dernier point écrit et peuvent être partiels tant que `isFinal` vaut `false`. Après l’arrêt du serveur, un état `en_cours` avec `actif: false` signale un traitement à reprendre explicitement.

## Collecte réelle après accord distinct

La copie d’exécution doit être privée et hors dépôt, avec des droits Windows vérifiés pour `.browser-profile` et les dossiers d’essai. La préparation du profil dédié reste locale. Le serveur lit le chemin du navigateur via `P01_NAVIGATEUR` ou l’argument local `--navigateur`. Aucun secret n’entre dans les requêtes Postman.

Le lancement explicite `npm.cmd run api -- --autorise` active la collecte uniquement dans un périmètre déjà autorisé. Le contrat HTTP reste limité à la page CTO et plafonné à trois profils. La session connectée n’est jamais exportée vers Postman. En cas de blocage, consulter l’état avant toute décision de reprise.

## Vérification de v02

```powershell
npm.cmd run typecheck
npm.cmd test
```

Les contrôles HTTP utilisent l’injection Fastify. Le double de contrôle porte sur l’enchaînement des appels et la forme des réponses, avec une liste de résultats vide. Cet essai ne constitue pas une preuve de navigation ou de collecte sur LinkedIn.
