---
name: implementation-verification
description: Use when implementing a bounded code change and reporting evidence that its acceptance criteria are met.
---

# Implémenter et vérifier un changement

1. Vérifier le ticket, les critères et les instructions ; préserver tout travail préexistant. Vérifier l’état Git uniquement si les commandes Git sont autorisées. Si elles sont interdites, le signaler et indiquer que l’état Git reste non vérifié.
2. Confirmer le périmètre et les fichiers probablement concernés. Signaler les ambiguïtés avant de l’élargir.
3. Faire une modification ciblée selon les exemples et conventions existants.
4. Ajouter ou adapter des vérifications qui couvrent le comportement demandé, pas seulement la forme du code.
5. Exécuter uniquement les commandes autorisées et pertinentes. Rapporter commande, résultat, échec et limites sans embellir.
6. Pour tout changement d’interface, mise en page, navigation ou parcours utilisateur, faire réaliser et rapporter la QA réelle sur le candidat exact par une personne ou un agent distinct de l’auteur, dans le navigateur autorisé selon les critères convenus. Si la page ou le navigateur échoue, alerter immédiatement le responsable (URL, symptôme, distinction service/code vs navigateur/accès), effectuer les diagnostics/récupérations sûrs et autorisés, puis rejouer le parcours après correction. Ne créer aucun serveur ni détour navigateur.
7. Relire le diff complet, y compris les fichiers générés, la configuration et les suppressions.
8. Tant que la QA navigateur requise n’a pas réussi ou qu’une exception permise par les consignes du projet n’a pas été explicitement autorisée et consignée pour ce lot exact, ne pas ouvrir le lot suivant ni faire avancer le candidat par des écritures Git ; les diagnostics/récupérations autorisés et lectures Git restent possibles seulement si la demande les autorise. Ce verrou de processus n’est pas une interdiction technique.
9. Fournir un résumé par critères avec décisions, hypothèses, zones non testées et prochaine étape.

## Livrable
Diff, fichiers touchés, preuve par critère, résultat exact des vérifications et risques résiduels.

## Fin
Ne pas fusionner, publier, déployer ou accéder à la production sans autorisation et contrôles prévus par le projet.

## Captain Data
Lire AGENTS.md et docs/agentic/decisions.md. Distinguer proposition, exécution autorisée et preuve. Limiter les modifications au lot validé. Pilote workflows sur source fictive uniquement après GO distinct. Préserver les données et les secrets. Rendre les preuves au coordinateur, ne pas annoncer un test non exécuté.
