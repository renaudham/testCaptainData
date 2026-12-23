# Documentation du serveur local

Le guide canonique du serveur local, de ses commandes et de son installation est dans [`serveur-docs/GUIDE-SERVEUR-DOCUMENTATION-LOCALE.md`](serveur-docs/GUIDE-SERVEUR-DOCUMENTATION-LOCALE.md).

La présence du serveur dans le kit ne préautorise pas son démarrage dans un projet cible. Pour une prévisualisation autorisée, commence par `node serveur-docs/local-docs-service.mjs status`; si et seulement si l’état est `stopped` et que les règles en vigueur autorisent le serveur documentaire, exécute `ensure`, puis refais `status`. Vérifie l’identité, le périmètre, le port et les URL nécessaires. Ouvre le guide dans le navigateur uniquement si une vérification de rendu ou d’interaction est requise. Le serveur ne sert que les documents de l’allowlist, jamais l’application, et ne contourne pas une politique du navigateur. Voir le [guide canonique](serveur-docs/GUIDE-SERVEUR-DOCUMENTATION-LOCALE.md) pour les états et les commandes détaillés.
