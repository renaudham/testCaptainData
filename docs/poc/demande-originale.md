# Captain Data — Demande originale

> Courriel transmis par Renaud dans le fil de préparation. Texte du recruteur conservé ci-dessous, mise en forme Markdown normalisée. Ce document est une référence de périmètre, pas une autorisation d’action externe.

---

Merci encore pour l'échange d'hier ! J'ai fait le point avec l'équipe tech et on est partants pour la suite. Comme convenu, voici l'exercice pour que tu puisses avancer de ton côté.

**Exercice technique**

L'idée est de récupérer les données de LinkedIn :

- Créer un petit projet en mode API pour lancer un "workflow" (le séquencement des 2 scripts ci-dessous)
- Un script qui récupère les résultats de la recherche (4/5 pages suffisent), par exemple sur [https://www.linkedin.com/search/results/people/?keywords=CTO&origin=SWITCH_SEARCH_VERTICAL](https://www.linkedin.com/search/results/people/?keywords=CTO&origin=SWITCH_SEARCH_VERTICAL)
- Un script qui récupère le détail des profils issus de cette recherche ([`linkedin.com/in/`](http://linkedin.com/in/)`<identifiant>/`)
- Enchaîner les deux (1/ la recherche, 2/ le détail des profils), appelable depuis l'API, qui renvoie les résultats

**À savoir :**

- Code propre en TypeScript, testable en curl ou via Postman, hébergé sur un repo GitHub privé à partager avant l'entretien avec moi (skwidy), Alexandre (aegenet2) et Mathieu (mgervais93)
- Tu choisis tes libs HTTP, Puppeteer ou autre
- Le site a des protections : il faudra comprendre un minimum leur fonctionnement, et si tu n'y arrives pas, nous expliquer comment tu les contournerais autrement
- Tu auras peut-être besoin d'IPs (résidentielles, ou la tienne en local si tu restes raisonnable sur le volume)
- Idéalement on lance une API et on récupère les résultats via cette API ; si c'est plus simple pour toi en script exécutable, c'est ok
- Et une petite doc propre :)

Prends le temps qu'il te faut, et dis-nous combien de temps tu y as passé.
