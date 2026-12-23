---
name: diagnostic-projet
description: Use when first onboarding to an existing product or repo, or when an agentic workflow must be adapted to a project's real team, code, infrastructure, CI/CD, AI usage, and constraints.
---

# Diagnostic initial d’un projet

1. Confirmer le périmètre : produit, équipes, dépôts, environnements et décision à préparer.
2. Examiner seulement les sources utiles : instructions, README, architecture, tickets, tests, workflows CI/CD, IaC et pratiques d’équipe. Consulter Git uniquement si les commandes Git sont autorisées ; sinon indiquer que l’état Git est non vérifié.
3. Ne pas lire, copier ou transmettre les valeurs de secrets. Noter seulement leur emplacement logique et le mécanisme de protection.
4. Cartographier du besoin à la production : rôles, étapes, décisions, contrôles et retours.
5. Inventorier l’usage IA réel pour le développement : client, versions, modèles, consignes, skills, agents, outils, permissions et vérifications. Ne pas transformer la présence d’une IA intégrée au produit en analyse métier ou en évaluation de modèle sans mandat explicite.
6. Pour chaque constat, fournir la source et le statut : confirmé, à confirmer, hypothèse ou décision.
7. Séparer faits, difficultés et solutions envisagées. Inclure les points forts à conserver.
8. Rendre les inconnues et questions avec leur propriétaire. Ne pas recommander une architecture ou méthode avant cette synthèse.

## Livrable
Résumé AS-IS, périmètre et sources, carte du workflow, risques/points forts, inventaire IA, inconnues et questions à arbitrer.

## Fin
Arrêter après le diagnostic si aucun mandat n’autorise la conception cible ou la modification du dépôt.
