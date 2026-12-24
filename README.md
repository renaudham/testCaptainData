# Test technique Captain Data

Ce projet TypeScript enchaîne une recherche de profils LinkedIn et leur lecture détaillée, avec une API Fastify et Puppeteer.

**Le prototype a été démontré sur un périmètre limité. Ces résultats ne sont pas extrapolables à une collecte en volume avec cette solution. Je n’ai pas identifié de méthode fiable pour passer à grande échelle avec ce mode d’accès.**

- **Parcours demandé** · 49 profils distincts sur 5 pages. J’ai poursuivi jusqu’à 10 pages et 97 profils lus pour observer comment le prototype réagirait aux risques anticipés de limitation de débit (HTTP 429) ou de blocage en cours de collecte.
- **Extension aux organisations** · 74 fiches enrichies sur 76, puis arrêt après des réponses HTTP 429 répétées et épuisement des relances.
- **Après réorganisation** · le run 18 s’est arrêté sur une demande de connexion après 8 pages et 77 liens, avant la lecture des profils. La version actuelle reste à valider de bout en bout. Un avis LinkedIn signalant de nombreux accès aux profils a conduit à suspendre les essais automatisés sur le compte.

Le compte utilisé était **Premium Career, sans Sales Navigator**. Des filtres plus fins pourraient aider à découvrir d’autres profils, sans garantie de volume. Les restrictions sur l’automatisation continuent de s’appliquer. [Filtres Sales Navigator](https://business.linkedin.com/sell/sales-navigator/how-to-use) · [Règles LinkedIn sur l’automatisation](https://www.linkedin.com/help/linkedin/answer/a1340567/automated-activity-on-linkedin?lang=en)

Les lots planifiés restent une hypothèse à étudier sur une source qui l’autorise, avec des droits et quotas connus. Aucun délai ni seuil sûr n’a été établi pour le compte utilisé.

Le travail a pris **environ un jour au total**, à raison d’un tiers de journée pendant trois jours. Codex a assisté le développement, avec des tâches de réalisation, de tests et de revue réparties entre spécialistes. Le workflow s’exécute sans IA.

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
