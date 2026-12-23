---
name: revue-securite
description: Use when a change touches authentication, authorization, personal or sensitive data, external tools, secrets, untrusted input, dependencies, or production actions.
---

# Revue sécurité et données

1. Délimiter les composants, données, acteurs, outils et frontières de confiance affectés.
2. Examiner les permissions côté serveur et les chemins de refus ; ne pas se fier à une instruction de prompt.
3. Repérer données transmises, journaux, secrets, entrées non fiables et accès réseau.
4. Vérifier les protections et tests existants, puis identifier les manques avec des scénarios concrets.
5. Distinguer vulnérabilité observée, risque théorique et exigence réglementaire à confirmer.
6. Proposer des mesures au moindre privilège et des preuves de vérification.

## Livrable
Risques classés, scénario, fichiers/flux concernés, contrôle attendu, vérification et approbateur humain requis.

## Fin
Ne pas effectuer d’action intrusive ou de test sur une production sans autorisation explicite.

## Captain Data
Lire AGENTS.md et docs/agentic/decisions.md. Distinguer proposition, exécution autorisée et preuve. Limiter les modifications au lot validé. Pilote workflows sur source fictive uniquement après GO distinct. Préserver les données et les secrets. Rendre les preuves au coordinateur, ne pas annoncer un test non exécuté.
