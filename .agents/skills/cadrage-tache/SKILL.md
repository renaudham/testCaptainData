---
name: cadrage-tache
description: Use when a product request or bug is unclear, too broad, or missing observable acceptance criteria before implementation.
---

# Cadrer une tâche

1. Reformuler le résultat attendu et identifier les personnes concernées.
2. Examiner le ticket et les sources accessibles ; citer ce qui confirme chaque affirmation.
3. Séparer le comportement existant, le problème, les hypothèses et les inconnues.
4. Définir critères d’acceptation observables, cas nominal et cas d’erreur utiles.
5. Identifier hors périmètre, données et actions autorisées, dépendances et risque de régression.
6. Proposer une découpe qui permette une intégration et une vérification indépendantes.
7. Remonter les décisions produit ou de périmètre à leur responsable.

## Livrable
Problème, résultat, critères, scénario(s), limites, dépendances et questions ouvertes.

## Fin
Ne pas commencer le code si une question non tranchée peut changer matériellement la solution.

## Captain Data
Lire AGENTS.md et docs/agentic/decisions.md. Distinguer proposition, exécution autorisée et preuve. Limiter les modifications au lot validé. Pilote workflows sur source fictive uniquement après GO distinct. Préserver les données et les secrets. Rendre les preuves au coordinateur, ne pas annoncer un test non exécuté.
