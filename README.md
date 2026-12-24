# Test technique Captain Data

Ce projet TypeScript enchaîne une recherche de profils LinkedIn et leur lecture détaillée, avec une API Fastify et Puppeteer.

Le parcours a été démontré avant la réorganisation sur cinq pages et 49 profils. Après réorganisation, le dernier essai s'est arrêté après huit pages et 77 liens, avant la lecture des profils. **La version actuelle reste à valider de bout en bout.**

Un avertissement LinkedIn a été reçu sur le compte utilisé. Les essais automatisés sur ce compte sont suspendus.

## Consulter le dossier

- [Accueil et état du projet](index.html)
- [Résultats et limites du test](docs/poc/Bilan-Presentation-Captain-Data.html)
- [Vérification locale et mode d'emploi Postman](docs/poc/Mode-emploi-Postman.html)

Sur GitHub, les pages HTML sont affichées comme fichiers source. Clonez le dépôt et ouvrez `index.html` dans un navigateur pour consulter le dossier mis en forme. Les bilans détaillés et données des runs sont locaux et exclus du dépôt.

## Code et vérifications

Le code se trouve dans `sources/` et utilise Node.js 24 ou supérieur.

```sh
cd sources
npm ci
npm run lint
npm run typecheck
npm test
```

Le guide détaille les autres commandes et le fonctionnement de l'API.
