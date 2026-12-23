# Essai P01 · une page CTO et trois profils

**État.** Code préparé. Navigation, collecte et reprise sur LinkedIn restent à vérifier.

- Commande TypeScript autonome. Chromium installé, visible, piloté via `puppeteer-core`.
- Une recherche CTO et une seule page. La liste des trois premiers profils distincts est enregistrée avant la lecture des fiches.
- L’URL et le rang de chaque résultat établissent la provenance. Champs absents à `null`. Les coordonnées restent hors périmètre.
- `etat.json` conserve le point de reprise et compte chaque départ avant la lecture. Une fiche en échec temporaire (délai de navigation ou HTTP 502, 503 ou 504) peut être retentée une fois. Le plafond de deux tentatives par fiche s’applique aussi après interruption. Les fiches déjà enregistrées sont conservées.
- Une fiche introuvable (404 ou 410) reste indisponible. Un refus, une limitation ou une demande d’authentification interrompt le parcours. Le bilan signale l’épuisement du budget si la deuxième lecture a été interrompue avant son enregistrement.
- `resultats.json` et `bilan.md` sont dérivés de cet état. Code retour `0` pour exactement trois fiches lues, `2` pour un parcours incomplet ou bloqué, `130` pour une interruption et `1` pour une erreur de commande ou de stockage.

## Plan d’exécution des sous-agents

Le coordinateur applique le [guide du projet](../../../docs/agentic/index.html#roles). Il fixe le mandat, les chemins et les contrôles, puis annonce le rôle, la mission, le modèle et l’effort de chaque lancement. Il organise jusqu’à trois lots indépendants en parallèle. Chaque fichier modifié a un seul auteur à la fois. Les spécialistes exécutent directement leur mandat.

| Quand | Rôle et modèle prévus | Travail et preuve attendue |
|---|---|---|
| 1. Cadrage, deux lectures en parallèle | **Architecte**, GPT‑6.2 Sol, effort moyen pour la reprise durable. **QA**, GPT‑6.1 Terra, effort moyen. | L’architecte fixe le contrat CTO, trois profils distincts, l’identifiant stable, le checkpoint et les états de blocage. La QA prépare les scénarios, les critères et les preuves à conserver. Le coordinateur rassemble les deux retours avant l’écriture. |
| 2. Développement, un seul auteur | **Implémenteur**, GPT‑6.2 Sol, effort moyen pour le stockage et la reprise. | Après le GO du lot, modifier les seuls chemins approuvés. Remettre une version candidate identifiée, la liste des fichiers touchés et les contrôles locaux exécutés. |
| 3. Version gelée, deux contrôles en parallèle | **Reviewer** et **QA**, GPT‑6.1 Terra, effort moyen chacun. | Le reviewer examine le diff candidat et localise les risques, dont les doublons, les écritures concurrentes et les secrets. La QA indépendante rejoue le typecheck et les commandes passives, puis vérifie l’état, le verrou et la cohérence du JSON sur la même version. |
| 4. Correction et décision | **Implémenteur**, puis **reviewer et QA**. Le coordinateur remet les preuves à **Renaud**. | Si un défaut est relevé, l’auteur corrige dans le périmètre approuvé. Les contrôles concernés sont rejoués sur la nouvelle version. Le coordinateur transmet la version, les résultats, le temps et les limites. Renaud accepte la tranche avant une extension. |

Skills par étape : `cadrage-tache` et `analyse-impact-technique` pour fixer le lot, `conception-tests` pour définir les preuves, `implementation-verification` pour les contrôles locaux, `revue-diff` pour la revue et `revue-securite` si la frontière de session change.

Terra couvre aussi une retouche courante de conception ou d’implémentation. Une course d’écriture, une perte de checkpoint ou un doublon difficile à reproduire justifie de soumettre un lot Sol à effort élevé, avec l’accord prévu au guide. Le coordinateur signale un modèle indisponible ou hérité avant de poursuivre. Luna est réservé aux opérations Git, aux services et aux images.

**Trace de v01.** Le cadrage, l’implémentation et la QA indépendante ont été effectués par trois sous-agents avec GPT‑6.2 Sol hérité. L’effort exact n’a pas été exposé. L’activation des profils locaux nommés et la sélection native des skills restent des [contrôles ouverts du kit](../../../docs/agentic/decisions.md). Le crawler s’exécute sans LLM.

**Essai réel.** Après un accord distinct couvrant le lancement et un accès autorisé, la QA vérifie la recherche, les trois fiches, la reprise et le JSON sur la version gelée. Le coordinateur soumet les observations et les écarts à Renaud avant toute extension.

## Vérifications locales

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run typecheck
npm.cmd run crawler -- aide
npm.cmd run crawler -- statut
```

L’aide et le statut se contentent du dossier local. `run-01/` est prévu pour la première exécution.

## Protocole réservé à l’essai autorisé

Réserver la version de travail aux contrôles locaux sans navigateur. Avant toute commande d’accès, utiliser une copie hors dépôt dans un dossier privé du profil Windows. Vérifier les droits effectifs de cette copie et de ses sous-dossiers : `.browser-profile/` et `run-XX/` doivent hériter de droits privés. L’exclusion Git ne protège pas l’accès local. Choisir le chemin absolu du binaire `msedge.exe` ou `chrome.exe` et confirmer le périmètre de collecte. Les sélecteurs du rendu restent une hypothèse tant que l’observation des champs n’a pas été rapprochée du JSON.

1. Ouvrir la session dédiée avec `npm.cmd run crawler -- session --autorise --navigateur CHEMIN_ABSOLU`. Le navigateur s’ouvre sur une page vide. Renaud effectue sa connexion, puis ferme cette fenêtre. Le profil `.browser-profile/` reste local et privé.
2. Exécuter `npm.cmd run crawler -- lancer --autorise --navigateur CHEMIN_ABSOLU --arreter-apres-premiere`. Vérifier l’arrêt volontaire après la première fiche enregistrée et relever son identifiant via `statut`.
3. Exécuter `npm.cmd run crawler -- reprendre --autorise --navigateur CHEMIN_ABSOLU --id IDENTIFIANT`. La première fiche doit être conservée et les deux fiches restantes traitées avec la même liste de cibles.
4. Contrôler dans `run-01/` les trois URLs distinctes, leur ordre, la concordance des champs visibles, le JSON valide, les compteurs et le temps. Noter le temps humain et le verdict séparément dans la preuve de recette.

Le déclenchement de la reprise appartient au lanceur. Le pilote fournit la commande sur le même identifiant et dossier. Après un arrêt brutal, le verrou expiré peut prendre environ dix secondes à se libérer. Un dossier différent sert à une nouvelle exécution. Une session expirée produit `auth_required` et conserve le dernier point écrit. Un refus ou un défi interrompt le parcours.

Le chemin du navigateur peut aussi être configuré avec `P01_NAVIGATEUR`. Les répertoires d’exécution, le profil dédié et les fichiers `.env` sont ignorés par toute future livraison Git. Les identifiants, cookies et jetons restent dans la session dédiée, sans export.
