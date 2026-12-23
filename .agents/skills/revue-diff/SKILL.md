---
name: revue-diff
description: Use when reviewing a pull request or completed change for actionable defects, regressions, missing tests, and deviations from project rules.
---

# Revue d’un diff

1. Identifier le commit/diff exact, le ticket et les critères.
2. Lire les consignes pertinentes et examiner le changement sans le modifier.
3. Vérifier les effets de bord, erreurs, compatibilité, données/droits et cas non couverts pertinents.
4. Relier chaque constat à une ligne ou à un scénario reproductible.
5. Classer le risque ; distinguer défaut confirmé, question de clarification et amélioration facultative.
6. Vérifier quels contrôles ont réellement tourné et ne pas en déduire une garantie plus large.
7. Rapporter aussi les zones non examinées et les conditions de décision.

## Livrable
Findings ordonnés avec emplacement, preuve, impact et correction ou vérification suggérée ; contrôles observés et limites.

## Fin
Ne pas éditer le changement ni remplacer l’approbation humaine prévue par l’équipe.

## Captain Data
Lire AGENTS.md et docs/agentic/decisions.md. Distinguer proposition, exécution autorisée et preuve. Limiter les modifications au lot validé. Pilote workflows sur source fictive uniquement après GO distinct. Préserver les données et les secrets. Rendre les preuves au coordinateur, ne pas annoncer un test non exécuté.
