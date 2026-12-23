---
name: revue-ui
description: Use when reviewing a web screen or interaction change against existing product references, states, and responsive behavior.
---

# Revue d’interface

1. Lire les critères, captures/références, navigation et composants voisins.
2. Repérer les états concernés : chargement, vide, erreur, succès, permissions et contenu long.
3. Inspecter le rendu et les interactions à la taille d’écran pertinente dans le navigateur autorisé : pour un lot d’interface, de mise en page, de navigation ou de parcours utilisateur, une personne ou un agent distinct de l’auteur rejoue réellement le parcours sur le candidat exact ; les contrôles statiques, un HTTP 200, un healthcheck ou une capture isolée ne le remplacent pas. Une dérogation permise par les consignes du projet et explicitement autorisée par l’utilisateur n’est valable que pour le lot précis qu’elle nomme.
4. Comparer composition, hiérarchie, styles, libellés, icônes et comportements au produit existant.
5. Vérifier clavier, focus, formulaires et libellés quand ces points font partie du périmètre.
6. Si la page échoue ou que le navigateur est inaccessible, alerter immédiatement le responsable avec l’URL et le symptôme, et séparer les éléments de panne service/code de ceux de blocage navigateur/accès. Faire les diagnostics sûrs et récupérations autorisées ; ne créer ni serveur ni détour navigateur. Réparer dans le périmètre approuvé puis rejouer les actions réelles, ou proposer au responsable la suite incertaine/hors périmètre.
8. Décrire précisément les écarts et joindre des références ou étapes de reproduction.
9. Distinguer une observation visuelle d’une validation d’usage.

## Livrable
États examinés, écarts localisés, sévérité, capture ou scénario si disponible, suggestion ciblée et limites.

## Fin
Ne pas inventer une refonte, changer le flux métier ou déclarer une acceptation utilisateur sans validation. Si la QA navigateur requise n’a pas réussi et qu’aucune dérogation permise par les consignes du projet et explicitement autorisée par l’utilisateur n’est consignée pour ce lot, ne pas ouvrir le lot suivant ni faire avancer le candidat par une écriture Git ; les diagnostics/récupérations autorisés et lectures Git restent possibles seulement si la demande les autorise. Cette règle ne crée pas un blocage technique automatique.
