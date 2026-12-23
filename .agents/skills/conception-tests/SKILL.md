---
name: conception-tests
description: Use when defining test coverage for a feature, bug fix, permission rule, or integration; include AI-enabled behavior only when the task explicitly mandates testing the product AI.
---

# Concevoir les tests

1. Partir du besoin et des critères avant de lire en détail l’implémentation.
2. Écrire des scénarios observables : entrée, contexte/droits, action, résultat attendu.
3. Couvrir nominal, bornes, vide, erreurs, accès refusé, dépendance indisponible et régression pertinente.
4. Choisir le niveau le plus rapide qui prouve le comportement : unitaire, contrat, intégration, bout en bout ou manuel. Ajouter une évaluation IA uniquement si le mandat porte explicitement sur une fonctionnalité IA du produit.
5. Garder les règles calculables exactes dans des tests déterministes ; pour les sorties IA variables, ajouter un jeu de cas et des critères d’évaluation adaptés uniquement si le mandat porte explicitement sur l’IA intégrée au produit.
6. Utiliser fixtures synthétiques ou autorisées et vérifier qu’elles ne divulguent pas d’informations sensibles.
7. Relier chaque test à un critère, éviter de recopier aveuglément le code testé.

## Livrable
Matrice critères/scénarios, niveau de test, préconditions, données utilisées et preuve attendue.

## Fin
Signaler les critères qu’aucun test réaliste ne peut actuellement vérifier et proposer comment les lever.

## Captain Data
Lire AGENTS.md et docs/agentic/decisions.md. Distinguer proposition, exécution autorisée et preuve. Limiter les modifications au lot validé. Pilote workflows sur source fictive uniquement après GO distinct. Préserver les données et les secrets. Rendre les preuves au coordinateur, ne pas annoncer un test non exécuté.
