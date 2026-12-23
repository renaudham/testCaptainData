---
name: analyse-impact-technique
description: Use before cross-module changes, external integrations, data migrations, architecture choices, or changes with unclear technical impact.
---

# Analyser l’impact technique

1. Lire les consignes applicables et inspecter les points d’entrée, contrats, dépendances et tests.
2. Relier chaque constat à un fichier, configuration, test ou décision existante.
3. Cartographier modules affectés, appels, données, permissions, compatibilité et déploiement.
4. Identifier hypothèses et zones non vérifiées.
5. Comparer les options réellement faisables, dont l’option la plus simple, avec avantages et coûts.
6. Proposer vérifications, migration et retour arrière adaptés au risque.
7. Rédiger un ADR brouillon seulement si la décision est durable et suffisamment étayée.

## Livrable
Carte d’impact, options/compromis, risques, tests et décisions à demander.

## Fin
Ne pas présenter une inférence comme architecture confirmée ni appliquer une migration sans mandat.
