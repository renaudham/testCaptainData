---
name: triage-ci-release
description: Use when diagnosing a CI failure or preparing a software change for staging, release, deployment, or rollback.
---

# Diagnostic CI et préparation de livraison

1. Identifier branche, commit, job, environnement et artefact exacts.
2. Lire les logs expurgés et la configuration en vigueur ; ne pas imprimer de secrets.
3. Distinguer échec produit reproductible, test instable, problème d’infrastructure et erreur de configuration.
4. Proposer la prochaine vérification minimale et préserver les résultats observés.
5. Avant une promotion, vérifier validations, provenance de l’artefact, migrations, approbations et signaux de santé requis.
6. Documenter condition d’arrêt, action de repli et compatibilité du retour arrière.
7. Demander l’intervention du propriétaire lorsqu’une action nécessite des identifiants, permissions ou décision d’exploitation.

## Livrable
Cause confirmée ou hypothèses, preuve des logs, étapes de correction, contrôles avant livraison et plan d’arrêt/rollback.

## Fin
Ne pas exécuter de déploiement, toucher aux secrets ou modifier une infrastructure sans mandat et garde-fous du projet.
