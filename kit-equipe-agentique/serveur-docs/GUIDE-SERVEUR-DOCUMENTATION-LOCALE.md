# Serveur local de documentation

Ce petit serveur Node.js expose une page d’accueil et les fichiers choisis dans `local-docs-service.json`. Il ne nécessite aucune dépendance externe. Le dossier `serveur-docs` peut être conservé dans le kit ou copié à la racine d’un dépôt.

## Autorisation et état avant un GO

Copier le kit dans un projet ne préautorise pas le démarrage de son serveur documentaire ni d’un serveur applicatif. Dans le projet cible, utiliser uniquement les services explicitement autorisés par ses règles ou par un GO précis. Ce script ne sert que la documentation couverte par son allowlist ; ne l’élargir pas pour héberger l’application ou contourner une politique du navigateur.

Le serveur documentaire fournit des URL locales aux lecteurs humains. Les agents lisent les fichiers locaux directement pour comprendre les règles et les documents. Lorsque le lot dépend réellement du service, vérifier identité, périmètre, port et réponse des URL utiles ; vérifier le rendu navigateur uniquement lorsque le lot l’exige.

Dans le compte rendu, distinguer « en cours et identifié », « arrêté confirmé », « occupé par une identité inconnue », « inconnu/non vérifié » et « non démarré — autorisation absente ou GO en attente ». Une connexion impossible ou un démarrage refusé ne prouve pas qu’un service est arrêté, ni qu’un processus a été lancé. Si l’identité, le périmètre ou le port ne sont pas prouvés, ne pas démarrer, arrêter ou remplacer un processus ; suspendre la seule étape qui dépend du service.

## Démarrer et vérifier

Depuis la racine du kit ou du dépôt :

```powershell
node serveur-docs/local-docs-service.mjs status
```

Commencer par `status`. Si l’état est `running`, confirmer ensuite `serviceId`, port et périmètre avec `/__docs/identity`, puis vérifier `/`, la route `/docs/<chemin-autorisé>` et, si une vérification visuelle est requise, le chargement du guide dans le navigateur autorisé. Réutiliser uniquement l’instance qui correspond à l’identité, au port et au périmètre configurés.

Si et seulement si `status` confirme `stopped` et que le démarrage du serveur documentaire est préautorisé par les règles du projet ou inclus dans un GO explicite, exécuter `ensure`, puis répéter `status`, `/__docs/identity` et les contrôles HTTP des pages nécessaires. Ouvrir le guide dans le navigateur uniquement si le lot exige une vérification visuelle ou interactive. `ensure` démarre le serveur en arrière-plan avec une fenêtre masquée si le service configuré n’est pas actif. Si le port est pris par une autre identité, il la laisse intacte et termine avec le code 2. Le statut CLI `occupied-by-unrecognized-service` ne signifie ni arrêté ni autorisé à remplacer le processus.

`status` distingue `running`, `stopped`, `occupied-by-unrecognized-service` et `unknown`. Seul `ECONNREFUSED` confirme l’arrêt. En cas d’état indéterminé, un sous-agent demande au lead une preuve HTTP datée lorsque le service est nécessaire, sans bloquer la lecture des fichiers locaux. Le navigateur est requis si le lot exige une vérification visuelle ou interactive. Si le service doit être redémarré, vérifier auparavant que son démarrage est autorisé et que le port est libre. En mode `--serve`, le processus reste au premier plan :

```powershell
node serveur-docs/local-docs-service.mjs --serve
```

L’URL par défaut du kit est `http://127.0.0.1:5190/`. Pour un dépôt cible, utiliser uniquement le port configuré et confirmé dans ses règles ; ne jamais déduire qu’il s’agit du port par défaut du kit. Le service écoute uniquement sur l’interface de boucle locale. Il n’existe pas de commande d’arrêt dans ce script ; pour arrêter une instance démarrée en arrière-plan, obtenir une demande explicite et bornée, vérifier d’abord son identité à `/__docs/identity`, puis terminer uniquement le processus Node dont le PID est retourné.

## Installer dans un dépôt

1. Copier le dossier `serveur-docs` à la racine du dépôt cible.
2. Copier `local-docs-service.projet.example.json` vers `local-docs-service.json` dans ce dossier.
3. Adapter `serviceId`, `title`, `port`, `allowlist` et `links` au dépôt. Choisir un identifiant unique et vérifier que les chemins déclarés existent.
4. Lancer les commandes depuis la racine du dépôt.

Le périmètre est toujours le parent direct du dossier `serveur-docs`. Tous les chemins `allowlist` et `links` sont relatifs à cette racine et utilisent `/`, y compris sous Windows. Après copie à la racine d’un dépôt, la racine de consultation devient donc celle du dépôt.

## Configuration

`serviceId` est un identifiant stable et propre à cette installation. `title` est le titre affiché sur la page d’accueil. `port` est un port TCP entre 1024 et 65535 ; le kit utilise 5190 par défaut.

Chaque entrée `allowlist` nomme un fichier ou un dossier et doit énumérer explicitement les extensions autorisées. Les types pris en charge sont `.html`, `.css`, `.md`, `.png`, `.jpg`, `.jpeg` et `.webp`. Un dossier autorise uniquement ces extensions sous ce dossier ; il n’active jamais d’index de répertoire. Chaque entrée `links` indique un chemin autorisé, son libellé et sa description ; `section` regroupe les liens sur la page d’accueil.

Les fichiers Markdown sont servis comme texte brut (`text/plain`) afin de rester lisibles directement dans le navigateur.

Les chemins absolus, les segments `.` et `..`, les extensions inconnues, les chemins inexistants et les résolutions qui sortent du périmètre sont refusés dès le chargement de la configuration. Les fichiers servis sont de taille limitée à 15 Mio. Une configuration invalide fait échouer la commande avec un message explicite.

## Routes et limites

- `GET /` : page d’accueil configurée.
- `GET /__docs/identity` : JSON avec `serviceId`, `title`, le chemin canonique du périmètre, le port, le PID et l’adresse locale.
- `GET /docs/<chemin>` : fichier couvert par l’allowlist et une extension prise en charge.
- `HEAD` : mêmes routes sans corps de réponse.

Les autres méthodes reçoivent `405`; les chemins absents ou non autorisés reçoivent `404`. Le serveur ne fournit ni liste de fichiers, ni accès aux dossiers, ni accès hors du périmètre canonique. Les chemins symboliques sont résolus et contrôlés à la fois au chargement de la configuration et à chaque requête. La politique de sécurité du contenu et les en-têtes anti-cadrage et anti-détection de type sont également définis par le serveur.

## Dépannage

- **Port occupé** : ne pas arrêter, remplacer ou démarrer une seconde instance sur un autre port par défaut. Signaler l’identité inconnue et suspendre les étapes qui dépendent du service. Un changement de port exige une autorisation explicite et une configuration adaptée.
- **État contradictoire ou inconnu** : noter « inconnu/non vérifié » et comparer `status`, identité, port, réponses HTTP et URL du guide chargé. Ne pas inférer `stopped`, ne pas créer un doublon et ne pas lancer `--serve` tant que l’absence d’écoute n’est pas confirmée.
- **Configuration invalide** : vérifier le JSON, l’existence des chemins, les extensions et les liens déclarés.
- **Lien en erreur** : vérifier que le fichier existe, que son extension est autorisée par la règle qui le couvre et que son chemin est relatif à la racine du dépôt.
- **Service déjà actif** : `ensure` le réutilise seulement si l’identité et le périmètre renvoyés correspondent à cette configuration.
