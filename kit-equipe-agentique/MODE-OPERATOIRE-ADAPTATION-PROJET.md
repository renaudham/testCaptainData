# Mode opératoire réutilisable — auditer et adapter le fonctionnement agentique d’un projet

> **À copier dans le dépôt concerné** comme dossier de préparation. Sa présence ne modifie pas les règles actives. Ne le référence depuis le fichier d’instructions IA du projet qu’après validation de la cible. Diagnostic seul : « Exécute les phases 0 et 1, sans concevoir ni modifier. » Audit et proposition de cible : « Exécute les phases 0 à 2 et arrête-toi avant toute écriture. » Adaptation complète : « Applique les phases 0 à 4 en mode diagnostic et adaptation. »
>
> Ce document est un mandat de méthode, pas une configuration universelle à installer telle quelle. Il faut d’abord vérifier le dépôt, l’équipe, les outils et les contraintes. Les fichiers de rôles et de skills de ce kit sont des exemples à sélectionner et adapter après ce diagnostic.

## Résultat attendu

Établir comment le projet fonctionne réellement, identifier les points à améliorer, concevoir un mode de travail adapté, puis mettre en place les améliorations documentaires et de configuration qui sont autorisées et sans effet externe. Le résultat doit aider l’équipe à utiliser l’IA dans son cycle complet : idée et analyse, conception, développement, revue, tests, CI/CD, livraison et exploitation.

Le processus s’applique à une équipe débutante ou déjà équipée, à un produit web avec ou sans assistants intégrés, et à des cadences Scrum, Kanban, flux continu ou hybrides. Il adapte la profondeur au risque, à la taille de l’équipe et à la réalité technique. La cible est le fonctionnement quotidien de développement et de livraison avec Codex/Devin ; l’IA intégrée au produit reste hors périmètre sauf mandat explicite.

## Mandat et modes d’exécution

- **Diagnostic seul (phases 0–1)** : recueillir les faits et remettre un état des lieux avec les questions ouvertes. Ne pas concevoir de cible ni modifier le dépôt.
- **Diagnostic et cible (phases 0–2)** : compléter le diagnostic par une cible proposée et un plan priorisé. S’arrêter avant toute écriture.
- **Diagnostic et adaptation (phases 0–4)** : concevoir la cible, appliquer les changements locaux réversibles qui relèvent du mandat et les vérifier.
- Sans mode précisé, interpréter « audite » comme phases 0–1, « audite et propose » comme phases 0–2, et « adapte / mets en place / applique » comme phases 0–4.
- Avant toute phase, vérifier le périmètre : la présence d’un chatbot, assistant ou appel de modèle dans le dépôt ne déclenche pas une analyse métier du produit. Celle-ci, ainsi que toute conception, évaluation ou modification d’IA intégrée, nécessite une demande explicite.
- Ne pas s’arrêter pour des décisions de rédaction ou de classement réversibles. Présenter une décision concrète et attendre l’accord lorsque le changement touche une décision produit ou d’architecture engageante, les droits effectifs, des secrets ou données, un service payant, une migration, un déploiement, une fusion ou une action de production.

### Deux accords distincts

- **Accord de bootstrap** : après le diagnostic, le responsable valide la cible d’installation du kit (règles, rôles, skills, contrôles et guide) dans la conversation de coordination. Cet accord porte sur l’installation du dispositif. Il ne préautorise pas les futurs changements de code du projet.
- **GO quotidien** : pour chaque changement de projet, une première demande, même impérative ou contenant « GO », sert à comprendre et proposer. Avant toute écriture, le coordinateur décrit le lot exact, les chemins concernés, les critères et les contrôles attendus. Seul un GO explicite donné ensuite par l'utilisateur dans le chat principal de coordination autorise ce lot. Le coordinateur peut relayer fidèlement ce GO au spécialiste ; celui-ci ne s’auto-approuve pas et n’exige pas que le responsable répète l’accord dans un chat de travailleur. Un GO d’un autre chat ne s’applique pas. Toute extension matérielle exige une nouvelle proposition et un nouvel accord. Une fois le lot approuvé, ses actes routiniers inclus n’exigent pas de nouvelle validation.
- **Récapitulatif préalable** : avant d’exécuter une proposition, même si la demande ne présente pas d’ambiguïté, le coordinateur donne un récapitulatif proportionné de 10 puces maximum : objectif compris ; état actuel et règles/contrats pertinents ; actions prévues et contrôles ; questions ou décisions matérielles numérotées avec recommandation. Les lectures préalables de contexte restent possibles. L’accord explicite porte sur cette proposition précise et doit précéder toute écriture.
- L’approbation de la cible d’onboarding et le GO d’un lot quotidien sont indépendants. Les approbations requises pour modèle, données, architecture, CI privilégiée ou production sont aussi distinctes lorsqu’elles s’appliquent.
- Le coordinateur est l’unique interlocuteur avec le responsable et lui restitue les questions, propositions, résultats et demandes des spécialistes. Il ne demande pas à plusieurs agents de contacter directement l’utilisateur.

## Contrat de la session d’initialisation

Cette procédure est conçue pour être lancée dans une session de travail ouverte sur le dépôt. Le coordinateur lit le kit, les consignes déjà présentes et le dépôt, puis pilote une conversation de configuration ; il ne suppose pas que Codex, Devin ou leurs variantes chargent les mêmes fichiers.

1. **Lire et observer.** Commencer par les règles, les fichiers utiles et les preuves existantes. Vérifier l’état Git seulement si les commandes Git sont autorisées pour cette demande. Ne pas demander à l’utilisateur des informations déjà confirmées dans les sources du projet.
2. **Diagnostiquer.** Présenter l’état constaté, les sources, les points forts, les risques et les inconnues. Distinguer « absent », « présent mais non chargé », « chargé mais non vérifié » et « vérifié en usage ».
3. **Proposer.** Recommander un fonctionnement cible et les fichiers exacts à créer, modifier ou laisser de côté. Expliquer pour chaque élément sa portée, son mécanisme de chargement, son effet, son propriétaire et son contrôle. Ne pas proposer une analyse métier du produit parce qu’un assistant y est présent.
4. **Faire valider la cible.** Poser seulement les questions qui changent réellement l’organisation, les droits ou le produit, avec une recommandation et les compromis. Numéroter les arbitrages. Attendre la validation de la cible avant d’installer les règles et profils retenus.
5. **Installer et prouver.** Après validation, réaliser les changements locaux convenus sans demander une approbation par fichier ; vérifier le diff puis tester ce qui est effectivement chargé. Signaler les réglages qui nécessitent un administrateur ou une intervention dans une interface externe.

Si l’utilisateur demande seulement un diagnostic, s’arrêter après l’état des lieux. S’il demande une proposition, s’arrêter après la cible. Le mode « adaptation complète » inclut le point de validation de la cible avant l’installation : cette validation fait partie du résultat attendu, elle n’est pas une demande d’autorisation répétée pour des détails ordinaires.
## 0. Protéger l’état du projet

1. Lire les consignes applicables, y compris celles héritées des dossiers parents, et les skills pertinentes.
2. Relever le dépôt, la branche, le commit, les modifications existantes, les travaux parallèles et les environnements utilisés. Ne pas écraser, supprimer, cacher ou réinitialiser des changements préexistants.
3. Identifier les dépôts, services, environnements et sources de vérité concernés. Ne pas démarrer un serveur ni lancer un déploiement sans nécessité et autorisation.
4. Ne jamais afficher, copier dans les rapports ou transmettre les valeurs de secrets. Noter seulement leur rôle, leur emplacement logique et le mécanisme de protection.
5. Adapter la portée à la demande : un audit de processus ne justifie pas une exploration exhaustive du code ou des données.

**Livrable de cette phase :** état initial vérifiable, périmètre, limites et sources consultées.

### État de démarrage avant proposition et GO

Au début d’une session ou reprise, le sous-agent lit directement les règles et documents locaux, y compris les fichiers HTML. Le serveur documentaire est destiné à la consultation humaine. Son indisponibilité ne bloque jamais la lecture des fichiers. Si une tâche dépend réellement d’un service, faire vérifier son identité, son périmètre, son port et son état par un sous-agent Luna dédié, puis relayer les preuves nécessaires au lot.

**Proposition après étude en lecture seule.** Lorsque l’utilisateur demande une étude en lecture seule pour préparer une modification, présenter le lot exact et terminer spontanément par « Valides-tu ce lot pour que je puisse le réaliser ? ». Cette question n’autorise aucune écriture. Attendre le GO avant de modifier. Pour une simple question informative qui ne prépare aucune modification, aucune demande de GO n’est nécessaire.

**GO de modification et contrôle serveur séparé.** Dès qu’il présente une proposition prête à exécuter qui implique une écriture, le lead demande explicitement le GO dans le même message, en précisant le fichier, le changement et les contrôles. Il attend la réponse avant toute écriture. Une mission de lecture seule sans proposition d’écriture ne demande pas de GO. Si une mission combine contrôle de serveur documentaire et travail de fond, le lead lance un sous-agent Luna dédié uniquement au statut, à l’identité et aux réponses du service autorisé. Il confie l’analyse et la préparation à un autre sous-agent Terra ou Sol selon la complexité. En cas d’état indéterminé, appliquer le relais documentaire. La preuve relayée ne donne aucune autorisation d’écriture et ne remplace pas la QA indépendante.

**Relais documentaire en cas d’accès indéterminé.** La lecture directe du contenu local reste possible sans serveur. Si un contrôle du serveur est réellement nécessaire et retourne un état indéterminé, le sous-agent demande au lead les preuves datées d’identité et d’accès. Le lead vérifie dans un contexte autorisé ou demande un relais. Le navigateur est utilisé si la tâche exige une preuve de rendu ou une interaction. Un délai expiré ne déclenche aucun démarrage ni redémarrage.

Distinguer **en cours et identifié**, **arrêté confirmé**, **occupé par une identité inconnue**, **inconnu / non vérifié** et **non démarré faute d’autorisation ou pendant l’attente du GO**. Une commande qui échoue, un accès refusé ou l’absence de réponse ne prouve pas qu’un service est arrêté et ne prouve pas qu’un processus a été démarré. Ne jamais arrêter ou remplacer un processus non identifié. Pour réutiliser un service actif, vérifier son identité et son périmètre ; pour démarrer un service, confirmer d’abord son arrêt et disposer d’une autorisation en vigueur ou d’un GO explicite. Après démarrage, vérifier son identité, son périmètre et les réponses nécessaires ; vérifier le rendu navigateur uniquement si le lot l’exige. Sinon, suspendre seulement les étapes dépendantes et poursuivre les diagnostics indépendants en lecture seule.

Le kit copié ne préautorise aucun service du projet cible. Un GO de tâche vaut uniquement pour le lot décrit dans la proposition, dans la conversation de coordination courante ; le coordinateur relaie le même GO à l’exécutant sans lui demander un second accord. Le démarrage d’un service n’est inclus que si les règles courantes le préautorisent ou si l’action exacte figure dans le GO. Pour tout changement d’interface, de mise en page, de navigation ou de parcours utilisateur, une QA indépendante, menée par une personne ou un agent distinct de l’auteur dans le navigateur autorisé, rejoue le parcours réel après l’édition : statut HTTP, healthcheck, capture isolée, diff ou contrôle statique ne s’y substituent pas. Si elle échoue ou reste impossible, suspendre les lots suivants et les écritures Git jusqu’à réussite ou dérogation permise par les consignes du projet et explicitement autorisée par l’utilisateur consignée pour ce lot précis.

## 1. Diagnostiquer l’état réel — AS-IS

Examiner uniquement les éléments utiles. Pour chaque constat, consigner la source, la date ou version si connue, et un statut : **confirmé**, **à confirmer**, **hypothèse**, **décision** ou **proposition**.

### Projet et équipe

- Recueillir le contexte produit, les utilisateurs et les objectifs uniquement dans la mesure nécessaire pour adapter le workflow de développement agentique, ses responsabilités et ses contrôles. Cette collecte ne vaut pas analyse fonctionnelle du produit ni étude de son chatbot ou assistant.
- Produit, utilisateurs, objectifs, domaines sensibles et étapes de vie du produit.
- Équipe réelle : rôles, responsabilités, disponibilités, compétences, dépendances entre équipes et décisions qui leur appartiennent.
- Travail de l’idée à l’exploitation : découverte, spécification, backlog, conception, implémentation, revue, tests, livraison, supervision et retour d’expérience, uniquement pour cartographier le fonctionnement de développement et de livraison.
- Cadence pratiquée, taille des lots, files d’attente, limites de travaux en cours et modes de gestion des urgences.

### Dépôts et chaîne technique

- Architecture réellement présente, composants et intégrations ; distinguer code livré, prototype, maquette et cible envisagée.
- Git : branches, demandes de fusion, protections, propriétaires, stratégie de versions, état local et règle d’intégration.
- Tests et CI : commandes existantes, contrôles bloquants, données de test, qualité des builds et limites constatées.
- Environnements, packaging, artefacts, infrastructure as code, secrets, déploiement, migrations, observabilité, incidents et retour arrière.
- Propriétaires des dépôts, services, pipelines et environnements. Ne pas attribuer automatiquement toute la responsabilité d’infrastructure aux développeurs.

### Usage IA et harness existants

Cartographier les usages réellement pratiqués, pas seulement les licences disponibles : outils et versions, modèles si connus, règles projet, fichiers d’instructions, agents ou profils, sous-agents, skills, MCP ou autres outils, hooks, sandbox, commandes, mémoire, traces, évaluations, incidents et contrôles humains.

Vérifier quels fichiers sont effectivement chargés par chaque outil, quels droits techniques il possède et quel environnement il peut atteindre. Le texte « lecture seule » ou « ne pas déployer » ne constitue pas un contrôle si la sandbox, les permissions ou le pipeline permettent l’action.

### Carte de travail

Tracer le parcours courant depuis une demande jusqu’à sa clôture. Pour chaque étape : entrée, responsable, décision, outils, sortie, preuve, attente et cas d’échec. Faire apparaître les retours en arrière, changements de priorité, demandes floues et tâches exceptionnelles. Distinguer les règles du processus de l’ordre exact d’un run particulier.

**Livrables de cette phase :** résumé AS-IS, carte du workflow réel, inventaire de l’usage IA et de son harness, points forts à préserver, irritants/risques et inconnues avec leur propriétaire.

## 2. Concevoir une cible adaptée — TO-BE

Ne pas convertir chaque absence en chantier. Relier chaque changement à une difficulté observée, un risque ou un objectif de l’équipe. Comparer les options simples avant d’introduire plus d’agents, d’automatisation ou de fichiers.

### Fixer les règles communes, garder le plan flexible

Définir les invariants qui doivent rester vrais pour chaque tâche : sources de vérité, limites de données, droits, conventions de Git, contrôles de qualité, responsabilités humaines, approbations requises et conditions de livraison.

Laisser le coordinateur adapter, pour chaque demande, les étapes utiles, leur ordre, les spécialistes, skills, outils et parallélisme. Une roadmap priorise le produit ; elle ne dicte pas automatiquement le chemin d’exécution de chaque ticket. Un coordinateur LLM peut analyser l’objectif, le contexte, les règles et l’état du dépôt, proposer le prochain pas et mobiliser des agents ou outils bornés. Les tests, permissions, contrats et contrôles déterministes imposent les limites. Il ne s’accorde pas de nouveaux droits et ne décide pas seul de la priorité, de l’architecture ou de la livraison.

### Définir les éléments à installer

- **Instructions durables** : règles communes courtes et vérifiables, avec liens vers les documents de référence. Ajouter des instructions par module seulement quand leur portée diffère réellement.
- **Workflow d’équipe** : étapes et critères de passage adaptés à chaque catégorie de travail ; règles communes de revue, qualité, sécurité et livraison ; exceptions clairement décrites.
- **Rôles réutilisables** : commencer par coordinateur, réalisation et vérification. Ajouter analyste produit, architecte, QA, UI, sécurité ou plateforme seulement si le mandat, l’expertise, le contexte, les outils ou les droits justifient un profil séparé. Les rôles restent activés à la demande.
- **Skills** : procédures récurrentes, telles que cadrage, onboarding, analyse d’impact, tests, revue de diff, sécurité, triage CI ou release. Une skill explique une procédure ; elle ne donne aucune permission.
- **Mémoire et état** : conserver les faits de projet durables et validés, avec source, propriétaire, date et condition de révision. La documentation versionnée et les systèmes de suivi restent la source de vérité pour exigences, décisions, tâches, incidents et versions. La mémoire n’est ni un cache d’autorisations ni une transcription complète des chats.
- **Harness et adaptateurs** : cartographier instructions, profils, skills, modèles, outils, sandbox, fichiers accessibles, commandes, réseau et contrôles effectifs. Maintenir une référence intelligible indépendante du fournisseur puis des adaptateurs testés pour Codex, Claude Code, Copilot ou un autre environnement réellement utilisé.
- **CI/CD et exploitation** : relier le contrôle local, la revue, la CI, l’artefact, les environnements, les approbations de déploiement, la vérification après livraison et le retour arrière. Séparer les contributions non fiables des jobs privilégiés ; ne pas exposer les secrets de production aux demandes de fusion.

Pour les fiches de rôle et skills, réutiliser sélectivement le dossier `roles/` et `skills/` de ce kit. Clarifier les mandats : QA définit les scénarios depuis les critères, l’implémenteur modifie le code, le reviewer examine le diff candidat et la CI exécute les contrôles configurés. Une revue IA ne remplace ni les règles de fusion ni une approbation humaine exigée.

### Prioriser les écarts

Pour chaque proposition, utiliser une ligne de décision :

| Constat et source | Effet attendu / risque | Changement minimal | Responsable | Dépendances | Preuve et critère de réussite | Priorité |
|---|---|---|---|---|---|---|
| À compléter | À compléter | À compléter | À compléter | À compléter | À compléter | P0 / P1 / P2 |

Prioriser d’abord les problèmes qui bloquent le travail, compromettent la sécurité ou rendent les changements impossibles à vérifier. Conserver les pratiques qui fonctionnent. Séparer un choix nécessaire maintenant d’une option à mesurer plus tard.

**Livrables de cette phase :** cible proposée, écart priorisé, workflow par catégories de tâche, règles/profils/skills/mémoire nécessaires, permissions envisagées et décisions humaines restantes.

### Point de validation obligatoire avant installation

À la sortie de la phase 2, fournir une fiche courte et lisible :

- fonctionnement actuel et preuves ;
- cible recommandée et options écartées ;
- invariants de l’équipe et étapes que le coordinateur pourra adapter par demande ;
- outil précis visé (par exemple Codex local, Devin CLI ou Devin Cloud) ;
- liste des fichiers exacts prévus, leur emplacement et la façon dont le client les charge ;
- profils, skills, mémoire partagée, tests, CI/CD et contrôles envisagés ;
- limites de permission, actions manuelles et questions d’organisation restantes.

Demander la validation des choix qui engagent l’équipe avant toute installation. Ne pas transformer le silence ou une question exploratoire en décision. Après validation, modifier les artefacts convenus et les vérifier.

### Artefacts à produire pour le projet configuré

Créer ou adapter uniquement ce que l’audit justifie, dans les emplacements effectivement pris en charge. Installer les fichiers actifs et le guide dans le dossier habituel déjà associé au projet. Avant de conclure, vérifier le chemin de travail d’un chat neuf ouvert depuis l’entrée existante du projet, puis tester une demande ordinaire sans rappel des règles. Un essai dans un autre dossier ou sur une branche dédiée au guide ne valide pas l’installation quotidienne.

Dans le dossier habituel :

1. **Instructions actives courtes** : après validation de la cible, compléter le `AGENTS.md` racine et, si nécessaire, les instructions ciblées. Il indique explicitement le chemin du guide quotidien actif et sa section de départ, même si le document existant porte un autre titre. Il référence les procédures au lieu de recopier leur contenu. Si le client cible n’est pas Codex, générer son adaptateur documenté ; conserver `AGENTS.md` seulement si ce client le prend réellement en charge.
2. **Guide HTML quotidien** : produire le guide à l’emplacement retenu lors de l’audit (par défaut `docs/agentic/index.html` si aucune convention existante n’est préférable) à partir de `MODELE-GUIDE-QUOTIDIEN-PROJET.html`. Remplacer les champs d’identité du projet par des informations confirmées ; indiquer « à confirmer » pour les faits inconnus. Garder les champs entre crochets des exemples de requêtes comme champs à remplacer par l’utilisateur à chaque tâche. Remplacer les commandes fictives par les commandes vérifiées. Cette page explique comment lancer les tâches courantes et suivre le cycle produit jusqu’à l’exploitation. La relier depuis les consignes actives seulement après validation de la cible et de son emplacement.
3. **Rôles et skills sélectionnés** : activer uniquement les rôles nécessaires et les skills déclenchées par des workflows répétitifs. Générer les fichiers propres au client. Les cartes génériques de `roles/` ne sont pas elles-mêmes des agents chargés ; les fichiers de `skills/` du kit ne deviennent pas des skills de projet avant leur copie/adaptation et vérification.
4. **Mémoire de projet partageable** : utiliser d’abord les décisions, spécifications, tickets, ADR et documents existants. Si un résumé durable manque, créer un court index versionné dans `docs/agentic/` avec sources, propriétaire et date de revue. Ne pas confondre cela avec la mémoire personnelle locale de Codex ou Devin ; ne pas déplacer leur mémoire utilisateur dans Git.
5. **Contrôles réels** : configurer hooks, règles de commande, MCP, sandbox, CI, environnement cloud et droits seulement si nécessaires, pris en charge, compris et validés. Un fichier texte ne remplace jamais un contrôle technique.

Le guide HTML doit contenir au minimum : contexte et statut ; règles approuvées ; rôle du coordinateur ; chemins de demande pour cadrage produit, étude, conception, architecture, UI, fonctionnalité, bug, stratégie de test/QA, revue, diagnostic d’échec CI, livraison et incident ; exemples de requêtes copiables ; profils/skills réellement installés ; contrôles et preuves ; approbateurs et actions réservées ; liens vers les vraies sources du dépôt. Les parcours restent adaptatifs : le guide ne force pas toutes les tâches à suivre chaque étape.
## 3. Mettre en place progressivement

En mode **Diagnostic et adaptation**, appliquer les changements dans le périmètre autorisé. Une demande explicite de mise en place autorise les modifications locales réversibles de documentation et de configuration décrites ici : les réaliser et les vérifier sans demander une validation intermédiaire pour chaque fichier. Travailler en petits lots cohérents et garder une source de vérité claire. Les exceptions qui exigent un accord restent celles listées dans le mandat ci-dessus.

Ordre conseillé :

1. Corriger les contradictions et compléter les règles projet indispensables, sans recopier la documentation entière dans `AGENTS.md`, `CLAUDE.md` ou équivalent.
2. Décrire le workflow réel et les critères de passage ; clarifier la stratégie Git, la revue, les tests et la relation aux pipelines existants.
3. Sélectionner les profils et skills utiles du kit ; les adapter aux outils réellement employés et retirer les exemples non pertinents.
4. Établir la politique mémoire et le mode de passation entre tâches/chats ; relier les décisions et tâches à leurs sources de vérité.
5. Configurer les contrôles techniques du harness et les adaptations de CI uniquement dans le périmètre autorisé ; le texte des rôles n’est jamais considéré comme une barrière d’accès.
6. Piloter sur une tâche représentative, fréquente et réversible. Commencer avec accès minimum nécessaire, données fictives ou autorisées et revue humaine selon les règles de l’équipe.
7. Mesurer puis décider : temps de cycle, attente de revue, reprises, échecs CI, incidents, corrections, coût si disponible et retour des utilisateurs. Ne pas conclure à un gain à partir d’un seul exemple.

### Choisir un parcours quotidien et ses preuves

Le coordinateur classe chaque demande selon son risque et son étendue, puis choisit les étapes utiles. Garder les tâches simples rapides : lecture du diff et contrôle ciblé peuvent suffire. Pour un bug, obtenir une reproduction observable et une cause étayée avant correction, puis vérifier le cas corrigé et ses régressions proches. Pour un changement complexe, préciser critères, impacts, dépendances, plan de vérification, puis faire lint et tests pertinents ; une QA indépendante examine ensuite le candidat exact sans le réparer. Après toute modification, cette QA reste séparée de l’auteur. Pour une interface, sa mise en page, sa navigation ou son parcours utilisateur, elle exécute réellement le parcours dans le navigateur autorisé ; les preuves statiques ou HTTP ne le remplacent pas. En cas d’échec ou d’indisponibilité du navigateur, bloquer la progression et les écritures Git, sauf dérogation permise par les consignes du projet et explicitement autorisée et consignée par l’utilisateur pour ce lot. Dans les revues, relier chaque constat au fichier, à la ligne, au scénario ou à une capture consultable.

La demande CI ou livraison se sépare de la production. Une vérification rapide peut examiner l’échec ou l’artefact exact et donner les commandes/contrôles utiles. Une vérification complète inclut les contrôles voisins, les résultats CI et la recette disponible. Une demande de production est un parcours dédié : cible et version précises, proposition, GO distinct, protections conservées, puis preuve post-déploiement avec URL finale et navigateur lorsque disponible. Un contrôle local ou une réponse de healthcheck ne vaut pas vérification complète ni acceptation utilisateur. Pour une passation, le coordinateur remet une fiche courte avec état, révision, décision, preuves/liens, limites, propriétaire et prochaine action ; il actualise ensuite les documents canoniques et le plan partagé après acceptation.

Voir [CHECKLIST-PILOTE-QUOTIDIEN.md](CHECKLIST-PILOTE-QUOTIDIEN.md) pour les premiers prompts et la suite attendue selon chaque parcours.

### Modèles, effort et travail parallèle

Pour chaque runner, le coordinateur annonce son rôle/sa mission, le modèle et l’effort exact, choisis selon complexité, risque, outils et surface du travail. Utiliser le modèle le plus récent effectivement disponible qui convient au travail et aux règles du projet ; ne pas figer des noms de génération dans le modèle générique et ne pas rétrograder silencieusement si une option manque. Vérifier le modèle effectivement obtenu lorsqu’un profil peut remplacer le choix. Appliquer la politique du kit : Luna uniquement pour les serveurs, Git et la génération d’images ; Terra pour le travail courant ; Sol pour les tâches complexes, transverses ou à risque. Respecter les restrictions supérieures et les autorisations applicables. Documenter les limites effectives de capacité et de parallélisme du projet sans inventer de plafond universel.

Pour chaque demande comportant plusieurs volets, le lead identifie les lots prêts, indépendants et compatibles. Dès le départ, il lance simultanément un sous-agent distinct par lot, selon les capacités effectivement disponibles et les limites applicables au projet. Si moins d’agents sont lancés que de lots prêts, il indique la raison factuelle, comme une dépendance, une ressource partagée ou une limite de capacité. Il attribue les périmètres et coordonne les fichiers ou ressources partagés. Il réévalue les possibilités lorsqu’un résultat arrive ou qu’une dépendance se lève. Pour une tâche conséquente confiée à un seul agent alors que d’autres volets existent, il indique brièvement la raison, par exemple une dépendance, un risque de conflit ou une limite de capacité. Une tâche indivisible peut rester confiée à un seul agent ; ne pas créer de missions redondantes pour atteindre un nombre. Les écritures ont des propriétaires et des chemins disjoints explicitement attribués. Les lectures seules peuvent partager le checkout. Si les fichiers ou dépendances se recouvrent, travailler en série ou par handoff ; un worktree isole l’écriture, mais ne résout pas à lui seul les conflits à l’intégration.

Ne pas imposer Scrum, une architecture multi-agent, des profils permanents, une mémoire vectorielle, un outil unique ou une plateforme d’orchestration si le diagnostic ne justifie pas ces choix. Pour une petite équipe, une checklist, quelques skills et les contrôles Git/CI existants peuvent suffire.

## 4. Vérifier le candidat et rendre compte

Avant d’annoncer la mise en place :

- examiner le diff exact et confirmer les fichiers modifiés ; préserver le travail préexistant ;
- vérifier qu’il n’y a pas de règles contradictoires, de références cassées ou de commandes inventées ;
- vérifier le format des profils/skills dans le harness cible et qu’ils sont chargés comme prévu ;
- vérifier les permissions réelles, les limites d’accès et les effets des hooks/jobs sans utiliser de secrets réels ;
- tester les workflows sur quelques tâches représentatives : nominale, ambiguë, hors périmètre ou à risque ; vérifier aussi que l’agent sait s’arrêter et demander une décision quand il le faut ;
- lancer les contrôles pertinents disponibles sur le candidat exact ; distinguer vérification documentaire, validation statique, tests, recette réelle et acceptation humaine ;
- après chaque édition, faire relire indépendamment le diff candidat et les risques ; si une correction suit la QA, refaire les contrôles concernés et la revue indépendante sur la nouvelle révision ;
- pour une documentation, vérifier les liens internes et les liens vers les sources ; pour une page HTML, contrôler le contenu, les ancres et liens dans les fichiers ; inspecter le rendu et la navigation dans le navigateur autorisé lorsque le changement les concerne ; cette QA navigateur est obligatoire pour tout lot touchant une interface, sa mise en page, sa navigation ou son parcours utilisateur, ainsi que tout autre cas prévu par le plan convenu ;
- si la page est indisponible/cassée ou si le navigateur manque, alerter immédiatement le responsable avec l’URL exacte, le symptôme observé et ce qui distingue un problème du service/code d’un problème navigateur/accès ; ne pas annoncer une QA visuelle réussie sur la seule base de contrôles statiques ;
- faire automatiquement les diagnostics sûrs et la récupération autorisée : vérifier la disponibilité et les journaux accessibles, reproduire l’accès au navigateur autorisé, nettoyer uniquement les artefacts temporaires dont ce travail est propriétaire, et réutiliser ou relancer uniquement un service déjà approuvé. Le serveur local de documentation du kit est distinct des serveurs applicatifs : il ne sert que les pages HTML explicitement autorisées dans la configuration du projet et ne doit jamais servir à contourner un refus ou une politique du navigateur. Ne pas créer de serveur applicatif ni de détour navigateur ; corriger les défauts dans le lot autorisé, sinon proposer l’action si elle est incertaine ou hors périmètre ; rejouer les actions réelles au navigateur après correction ;
- jusqu’à réussite de la QA requise ou dérogation permise par les consignes du projet et explicitement autorisée par l’utilisateur, consignée pour le lot exact, ne pas ouvrir le lot suivant ni réaliser d’écriture Git qui fait avancer le candidat (stage, commit, push, merge ou mise à jour équivalente) ; diagnostics/récupération autorisés et commandes Git en lecture seule restent permis seulement si la demande les autorise ; ce verrou de processus documentaire n’est pas une garantie technique d’interdiction ;
- après correction, rejouer les contrôles concernés. Un agent qui a écrit le changement ne constitue pas à lui seul sa revue indépendante.

Le lead résume le résultat, les vérifications, les limites utiles et la décision ou la suite dans le chat. Une phrase peut suffire pour un petit lot ; viser trois à cinq points si nécessaire. Un HTML court peut compléter le chat, notamment pour relire, comparer ou valider : résultat, vérifications effectuées et limites utiles au premier écran. Ajouter des visuels quand ils éclairent le résultat et des liens cliquables vers les preuves pertinentes. Pour un bilan d’usage de l’assistant IA, lier les références du workflow.

Dans le plan ou le suivi de référence, mettre à jour l’entrée du lot avec son état courant, la décision, la suite et les liens vers les preuves. Éviter les bilans redondants et remplacer les statuts périmés. Conserver séparément les traces détaillées utiles à une reproduction ou à une décision. Pour un bilan d’adoption, placer le détail des constats, fichiers, contrôles, responsable et date de revue dans la référence appropriée. Distinguer **proposé**, **approuvé**, **implémenté** et **vérifié**.

## Fiche de sortie à produire pour chaque projet

```text
Projet, dépôts et date du diagnostic :
Personnes / équipes concernées et propriétaires :
Mode choisi : diagnostic seul / diagnostic et cible / diagnostic et adaptation
État Git initial et changements préexistants :
Workflow AS-IS et preuves consultées :
Usage IA / outils / versions / droits constatés :
Points forts à conserver :
Risques, irritants et inconnues :
Workflow cible et règles stables (si phases 0–2 ou 0–4; sinon « non demandé / non conçu ») :
Étapes que le coordinateur adapte par demande (si cible conçue) :
Profils retenus / écartés et raison (si cible conçue) :
Skills retenues / créées / écartées (si cible conçue) :
Sources de mémoire et règles de fraîcheur :
Contrôles Git, tests, CI/CD et déploiement :
Plan pilote, responsable, critère de réussite et arrêt (si cible conçue) :
Décisions humaines et approbations requises :
Fichiers modifiés et preuve de vérification (si adaptation appliquée; sinon « aucun ») :
Date de réexamen du dispositif :
```

## Limites du modèle

Ce mandat aide à concevoir un système de travail ; il ne certifie pas la sécurité du produit, la conformité, la qualité d’un modèle ou l’absence de défaut. Chaque contrôle doit être prouvé dans le dépôt et l’environnement visés. Les noms et formats des fichiers d’agents, skills, permissions ou hooks changent selon les outils et versions : vérifier la documentation officielle au moment de créer ou mettre à jour leurs adaptateurs.

## Commandes Git et périmètre autorisé

Une interdiction explicite de toute commande Git s’applique au lead et à chaque sous-agent, y compris à `git status`, `git diff`, `git log` et aux autres lectures. Le lead transmet cette contrainte dans chaque mandat, vérifie les commandes avant leur lancement et inscrit explicitement « état Git non vérifié » dans sa réponse finale, y compris pour une simple lecture. Chaque sous-agent mentionne aussi cet état dans son retour. Les routines et exemples du kit qui mentionnent Git sont conditionnés au périmètre autorisé. Une commande refusée ne doit pas être remplacée par une autre commande Git.

## Choix du modèle et de l’effort

Luna est réservé au lancement, au contrôle et à la gestion des serveurs, aux opérations Git et à la génération d’images. Un lot Luna reste strictement limité à ces opérations. Confier à Terra toute autre tâche courante, y compris les lectures, la recherche, la conception, le code, la documentation, les tests, la QA, la revue et la recette navigateur. Choisir Sol pour une tâche complexe, transverse ou à risque, un arbitrage difficile ou un blocage de fond. Séparer la génération d’images de leur conception, de leur intégration et de leur validation. Choisir la génération disponible la plus récente de la famille adaptée et annoncer mission, modèle, effort et raison avant lancement. Une mission déjà autorisée peut utiliser Terra ou Sol selon ces critères. Un autre modèle exige un accord explicite. En cas d’indisponibilité, signaler le blocage ou monter en capacité selon cette règle, sans repli sur Luna pour le travail de fond. Les autorisations d’opération et la QA indépendante restent applicables.

L’IA lit directement les règles et documents locaux, y compris les sources HTML et Markdown. Le serveur documentaire fournit des liens aux personnes et sa disponibilité ne conditionne pas cette lecture. Une correction textuelle documentaire simple est vérifiée dans la source, le diff et les liens concernés, avec une revue indépendante ; le navigateur n’est pas obligatoire si le rendu, la mise en page, les interactions et la navigation ne sont pas affectés. Pour un changement d’interface, de rendu, de mise en page, de navigation ou de parcours utilisateur, une QA indépendante dans le navigateur autorisé vérifie le candidat exact et les actions pertinentes.

## Délégation avant le traitement

Avant tout travail de fond, le lead lance au moins un sous-agent, y compris pour une tâche courte ou en lecture seule. La recherche, la lecture de fichiers, l'analyse, la conception, la réalisation et la vérification sont déléguées. Le lead échange avec Renaud, cadre la mission, coordonne et synthétise. Dès que plusieurs lots sont indépendants, prêts et compatibles, les confier à des sous-agents distincts et les lancer de front selon les capacités disponibles. Réévaluer les lots prêts quand une place se libère ; expliquer toute limitation factuelle. Une tâche indivisible ou dépendante peut rester séquentielle, sans créer de missions artificielles. Si aucun lancement ne réussit, signaler le blocage et suspendre le traitement. Les autorisations d'écriture et la QA indépendante restent applicables. Après le lancement, attendre le retour du sous-agent avant de répondre sur son lot. Pendant l'attente, le lead peut coordonner d'autres lots ou communiquer, mais il ne lit, ne recherche ni ne contrôle lui-même les fichiers ou services du lot confié. La consultation de la mémoire, du guide et les contrôles de démarrage relèvent aussi du sous-agent. Si le retour est incomplet, demander un complément ou réattribuer le lot. Inscrire cette règle près du début du fichier d'instructions actif et retirer les formulations contradictoires dans les dossiers spécialisés. Vérifier le lancement réel avec une demande courte en lecture seule dans un chat existant et dans un chat neuf, sans mentionner la délégation dans la demande.

## Notification immédiate de fin de sous-agent

Dès la fin d’un sous-agent ou d’une sous-session, le lead relaie brièvement dans le chat parent le résultat et les points qui changent la suite. Une phrase suffit si elle couvre le résultat, le blocage éventuel et le lien utile. Le lead peut regrouper les résultats qui arrivent ensemble et poursuit le suivi des autres lots.

## Début et clôture de journée

Au début ou à la reprise d’une journée de travail, le coordinateur consulte le plan partagé et les passations disponibles, puis reprend l’existant à partir de son état et de ses priorités actuels. Il déduplique les tâches déjà faites, en cours ou en attente. Si aucun plan/passation exploitable n’existe, il récapitule le dernier état vérifié, sans inventer d’avancement pour la veille, et propose les priorités du jour.

Dans la même reprise, vérifier l’identité et l’état des seuls services locaux nécessaires à la tâche ou dont la consultation est demandée, dans les limites des autorisations du projet. Cela peut inclure séparément le serveur de documentation locale du kit, sans conférer d’autorisation aux serveurs applicatifs. Si le serveur documentaire est nécessaire, commencer depuis la racine du dépôt par `node serveur-docs/local-docs-service.mjs status`. Réutiliser une instance dont l’identité, le port et le périmètre sont confirmés ; si et seulement si l’état est `stopped` et que son démarrage est préautorisé ou inclus dans un GO explicite, utiliser `ensure`, puis refaire `status` et vérifier l’identité et les URL nécessaires. Lire les fichiers locaux directement ; le navigateur n’est requis que si le lot exige une vérification visuelle ou interactive. L’allowlist doit nommer explicitement les pages HTML autorisées. Si le lancement détaché ne persiste pas, n’utiliser `node serveur-docs/local-docs-service.mjs --serve` dans un terminal persistant qu’après confirmation de l’absence d’écoute et de l’autorisation de démarrage. Si un port est occupé ou si l’état est indéterminé, ne pas arrêter, remplacer ni doubler un processus ; signaler le problème. Rapporter les endpoints et contrôles observés. Si un service nécessaire ne peut pas être vérifié ou récupéré dans ce cadre, mettre en pause le travail qui en dépend et en signaler le symptôme. Ne jamais lancer un service dont le GO distinct est encore en attente ; ces règles ne concernent pas la production.

En fin de journée, détecter l’intention de clôture même si elle est exprimée naturellement, par exemple « j’ai fini, suite demain », « j’en finis avec ma journée » ou « on s’arrête pour aujourd’hui ». Produire alors un bref récapitulatif et une passation avec état, preuves, tâches en cours/à faire/bloquées, prochaines actions et URLs/état des services locaux concernés, dont le serveur documentaire s’il est utilisé. Laisser ces services tourner par défaut pour permettre une reprise mobile ou asynchrone ; ne les arrêter que sur demande explicite et bornée de l’utilisateur. Une formule comme « j’ai terminé » peut ne viser que le lot courant : distinguer selon le contexte ou demander une brève précision. Ne déclencher ni automatisation planifiée ni action du seul fait de l’heure ; la clôture est une réaction à l’intention exprimée.
