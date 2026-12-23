# Kit de démarrage — fonctionnement agentique d’un projet web

Ce kit sert à **initialiser puis faire évoluer le dispositif quotidien de développement assisté par Codex/Devin d’un projet réel** : règles, AGENTS, mémoire d’équipe, harness, workflows, rôles, skills, tests, revue, Git, CI/CD et livraison. Ce n’est ni un cours, ni une configuration active simplement parce qu’on a copié les fichiers.

## Périmètre à verrouiller

Le sujet principal est le fonctionnement de l’équipe pour construire, vérifier et livrer le logiciel. L’IA intégrée au produit (chatbot, assistant, génération ou modération métier) reste un **contexte** et non un chantier automatique. La présence de tels mots dans le dépôt ne déclenche ni analyse métier, ni conception de prompt, ni évaluation de modèle, ni modification du produit. Ces travaux exigent un mandat explicite dans la demande.

Le coordinateur applique ce garde-fou avant toute délégation : « Cette demande vise-t-elle le fonctionnement de développement et de livraison, ou explicitement une fonctionnalité IA du produit ? » En cas de doute, il reste sur le fonctionnement agentique et signale la question au responsable.

L’IA lit directement les règles et documents locaux, y compris les sources HTML et Markdown. Le serveur documentaire fournit des liens aux personnes et sa disponibilité ne conditionne pas cette lecture. Une correction textuelle documentaire simple est vérifiée dans la source, le diff et les liens concernés, avec une revue indépendante ; le navigateur n’est pas obligatoire si le rendu, la mise en page, les interactions et la navigation ne sont pas affectés. Pour un changement d’interface, de rendu, de mise en page, de navigation ou de parcours utilisateur, une QA indépendante dans le navigateur autorisé vérifie le candidat exact et les actions pertinentes.

Si une demande interdit toute commande Git, le lead transmet cette limite aux sous-agents. Aucun `git status`, `git diff`, `git log` ou autre commande Git ne doit être lancé, même en lecture. Le bilan indique que l’état Git est non vérifié.

## Démarrer dans un projet

Utiliser le dossier local déjà associé au projet dans Codex ou Devin. Installer les consignes, le guide quotidien et les ressources actives dans ce même dépôt, en intégrant les fichiers existants. Un dossier de travail isolé peut servir à préparer un lot, mais la vérification finale se fait dans le dossier habituel, sans créer un projet Codex ni une branche réservée au guide.

1. Copier le dossier intact à la racine du dépôt sous le nom `kit-equipe-agentique/`. Ne pas remplacer les consignes déjà présentes.
2. Ouvrir Codex ou Devin sur le dépôt et lancer une session avec cette demande :

> Dans ce dépôt, lis d’abord `kit-equipe-agentique/MODE-OPERATOIRE-ADAPTATION-PROJET.md` et `kit-equipe-agentique/ADAPTATEURS-CODEX-DEVIN.md`. Le périmètre est le fonctionnement quotidien de développement et de livraison avec Codex/Devin ; ne lance aucune analyse métier ou modification de chatbot/assistant du produit sans mandat explicite. Commence par auditer en lecture seule les consignes, le code, les workflows et l’outil utilisé. Distingue faits, inconnues, règles présentes, fichiers réellement chargés et contrôles vérifiés. Puis recommande une cible adaptée, liste les fichiers exacts à installer et pose-moi les arbitrages nécessaires. Attends ma validation de la cible avant les modifications. Après validation, mets en place et vérifie le dispositif convenu, dont un guide HTML quotidien à l’emplacement adapté au dépôt (par défaut `docs/agentic/index.html` si aucune convention existante n’est préférable). Au début d’une journée de travail, consulte le plan partagé et les passations, reprends les travaux déjà réalisés selon leur état et leurs priorités actuels, et évite les doublons. Si le plan est absent ou vide, récapitule le dernier état vérifié sans inventer d’avancement et propose les priorités. Avant d’exécuter toute proposition de travail, présente un récapitulatif préalable compact (au plus 10 puces, proportionné) : objectif compris ; état actuel et contrats/règles pertinents ; actions prévues et contrôles ; questions ou décisions matérielles numérotées avec recommandation. Les lectures préalables restent possibles. Attends l’accord explicite sur cette proposition précise avant toute écriture ; les actes routiniers déjà inclus dans le lot approuvé ne nécessitent pas une nouvelle validation. À chaque fin de sous-agent ou de sous-session distincte, informe immédiatement Renaud dans la conversation parent de ce qui est fait, en cours, à faire ou bloqué lorsque pertinent, avec preuves/vérifications, défauts ou risques, liens et prochaine action ; ne retarde pas ce retour pour attendre d’autres résultats, sauf pour regrouper des résultats arrivant simultanément. En fin de journée, détecte l’intention de clôture même formulée naturellement (par exemple « j’en finis avec ma journée » ou « on s’arrête pour aujourd’hui ») et fournis le récapitulatif de clôture et la passation autorisés. « J’ai terminé » peut désigner seulement le lot courant : tranche selon le contexte ou demande une courte précision. Ne déclenche ni automatisation planifiée ni action du seul fait de l’heure.

Au démarrage ou à la reprise, vérifie l’identité et l’état des seuls services locaux de développement préautorisés nécessaires à la tâche ou dont la consultation est demandée, réutilise ceux qui tournent et ne redémarre un service arrêté qu’avec les commandes approuvées. Vérifie leur accessibilité, rapporte endpoints et contrôles, laisse intact tout port occupé et mets en pause le travail dépendant si le service requis reste indisponible. Ne lance jamais un service avec un GO distinct en attente et n’applique pas cette règle à la production. À la clôture, indique les URLs et l’état des services ; laisse-les tourner par défaut pour une reprise mobile/asynchrone et arrête-les seulement sur demande utilisateur explicite et bornée.

Cette demande lance l’audit et la proposition ; elle ne vaut pas GO pour modifier le dépôt. Le responsable approuve la cible proposée dans cette même conversation de coordination. Le responsable de cette conversation reste l’unique interlocuteur public : les spécialistes lui remettent leurs résultats, et il restitue les décisions, demandes et réponses à l’équipe.

## Prévisualiser le kit avec le serveur de documentation

Le kit inclut un petit serveur local réservé à la consultation de documentation HTML approuvée. Il ne sert ni l’application du projet, ni un service public. Il ne peut exposer que les chemins déclarés dans sa liste d’autorisation propre au projet. N’ajoute à cette liste que les fichiers HTML destinés à la lecture.

Pour prévisualiser ce kit, commence par `node serveur-docs/local-docs-service.mjs status`. Si l’état est `stopped` et que les règles en vigueur autorisent le serveur documentaire, exécute `node serveur-docs/local-docs-service.mjs ensure`, puis refais `status` et vérifie l’identité du service. L’adresse [http://127.0.0.1:5190/](http://127.0.0.1:5190/) est destinée à la consultation humaine ; ouvre-la dans un navigateur seulement si une vérification de rendu ou de parcours est nécessaire. Lorsque le serveur documentaire est nécessaire ou que sa consultation est demandée, vérifie d’abord son état et réutilise seulement une instance dont l’identité et le périmètre correspondent. Une connexion impossible ou une identité inconnue n’équivaut pas à un service arrêté ; ne crée pas de doublon et ne libère pas le port en terminant un processus non identifié. Pour un autre dépôt, la copie du kit ne préautorise pas le démarrage du serveur.

Pour un autre dépôt, copie `serveur-docs/` à sa racine, adapte `serveur-docs/local-docs-service.projet.example.json` sous le nom `serveur-docs/local-docs-service.json`, et vérifie que l’allowlist nomme uniquement des pages documentaires approuvées. Les chemins de documents sont relatifs à la racine du dépôt. Le [guide du serveur local](serveur-docs/GUIDE-SERVEUR-DOCUMENTATION-LOCALE.md) donne les commandes, les contrôles de reprise et les limites. N’utilise pas ce service pour contourner un refus ou une politique du navigateur.

Si le dossier est placé ailleurs, adapte le chemin dans la demande. Pour un diagnostic sans cible, demande seulement les phases 0–1. Pour une cible sans écriture, demande les phases 0–2.

## Ce que la session doit produire dans le projet

Après audit et validation, la session adapte les consignes réellement reconnues, sélectionne les seuls rôles et skills utiles, configure les surfaces de l’outil si elles sont prises en charge, et vérifie leur activation. Elle crée ensuite le guide HTML quotidien à l’emplacement convenu (par défaut `docs/agentic/index.html`) à partir de [MODELE-GUIDE-QUOTIDIEN-PROJET.html](MODELE-GUIDE-QUOTIDIEN-PROJET.html) : les faits inconnus y sont marqués « à confirmer », tandis que les champs des exemples de requêtes restent à remplir chaque jour. Le guide décrit les chemins courants avec les commandes et références réellement constatées, de la conception à la livraison. Copier aussi [CHECKLIST-PILOTE-QUOTIDIEN.md](CHECKLIST-PILOTE-QUOTIDIEN.md) près du guide, ou adapter ses premiers prompts et parcours au guide si le projet préfère une page unique ; vérifier les liens après adaptation.

Les règles et la mémoire partagées restent dans le dépôt et ses sources de vérité. Les mémoires locales Codex/Devin sont personnelles ou propres à leur service ; elles ne remplacent pas une documentation d’équipe. Les modifications de droits, secrets, services payants, architecture engageante, CI privilégiée ou production requièrent les validations prévues dans le mode opératoire.

### Résultat de l’onboarding

À la fin, remettre un état initial et un diagnostic sourcés, une cible approuvée, la liste des fichiers effectivement créés ou adaptés, les rôles et skills retenus avec leur mécanisme de chargement, un guide quotidien renseigné, un plan de pilote et ses critères, ainsi que les contrôles réellement passés et leurs limites. Marquer chaque élément comme proposé, approuvé, installé ou vérifié. Les inconnues restent « à confirmer » ; aucun contrôle ne doit être annoncé sans preuve.

## Fichiers du kit

- [MODE-OPERATOIRE-ADAPTATION-PROJET.md](MODE-OPERATOIRE-ADAPTATION-PROJET.md) — dialogue d’initialisation, diagnostic, cible, point de validation, installation et vérification.
- [ADAPTATEURS-CODEX-DEVIN.md](ADAPTATEURS-CODEX-DEVIN.md) — emplacements officiels, chargement et limites Codex, Devin CLI et Devin Cloud, vérifiés le 11 décembre 2026.
- [MODELE-GUIDE-QUOTIDIEN-PROJET.html](MODELE-GUIDE-QUOTIDIEN-PROJET.html) — structure à remplir avec les décisions et preuves du projet audité.
- [CHECKLIST-PILOTE-QUOTIDIEN.md](CHECKLIST-PILOTE-QUOTIDIEN.md) — scénario d’acceptation réutilisable pour l’accord avant écriture et les parcours quotidiens.
- [serveur-docs/GUIDE-SERVEUR-DOCUMENTATION-LOCALE.md](serveur-docs/GUIDE-SERVEUR-DOCUMENTATION-LOCALE.md) — usage et adaptation du serveur local de pages documentaires approuvées.
- `serveur-docs/` — serveur de documentation locale et allowlist de pages ; il ne sert pas l’application du projet.
- `roles/` — mandats génériques de spécialistes ; ils ne sont pas des profils actifs avant adaptation au client.
- `skills/` — procédures réutilisables ; seules celles retenues après diagnostic sont installées.

### Rôles canoniques

- `coordinateur-projet` : comprend la demande, choisit les étapes et spécialistes, orchestre et vérifie.
- `analyste-produit` : clarifie besoin, critères, hypothèses et questions.
- `architecte-technique` : analyse les impacts et options de conception.
- `implementateur` : réalise le changement borné et fournit ses preuves.
- `qa-testeur` : conçoit les scénarios depuis les critères.
- `reviewer-technique` : examine le diff candidat sans le modifier.
- `specialiste-ui` : vérifie les parcours et états d’interface.
- `specialiste-plateforme` : traite CI/CD, environnements, IaC et exploitation.
- `specialiste-securite` : examine les accès, données et risques.

Ce catalogue n’impose pas neuf agents permanents : le coordinateur n’active un profil que si le contexte, le livrable, les outils ou les permissions le justifient.

Pour tout lot qui touche une interface, sa mise en page, sa navigation ou son parcours utilisateur, la QA réelle au navigateur autorisé est un critère bloquant du lot. Si le navigateur est indisponible ou si la page ne s’ouvre pas, alerter immédiatement le responsable avec l’URL, le symptôme et la distinction entre panne de service/code et blocage navigateur ; diagnostiquer et récupérer dans le périmètre autorisé, puis rejouer les actions réelles. Ne pas créer un serveur ni un détour navigateur. Ne pas ouvrir le lot suivant ni faire avancer le candidat par des écritures Git tant que la QA n’a pas réussi ou qu’une dérogation permise par les consignes du projet et explicitement autorisée par l’utilisateur n’est pas consignée pour ce lot précis. Les diagnostics sûrs, la récupération autorisée et les lectures Git restent possibles seulement si la demande les autorise.

### Skills canoniques

- Socle : `diagnostic-projet`, `cadrage-tache`, `analyse-impact-technique`, `implementation-verification`, `conception-tests`, `revue-diff`.
- Spécialistes si nécessaires : `revue-ui`, `revue-securite`, `triage-ci-release`.

Une skill est une procédure, un rôle décrit une mission, un sous-agent est une exécution déléguée, et un hook/CI peut appliquer un contrôle technique. Ces éléments ne sont pas interchangeables.

## Principe de fonctionnement

Le projet valide une fois son cadre et ses responsabilités. Ensuite, le coordinateur choisit un parcours souple selon chaque demande, dans les règles et permissions stables. La roadmap n’oblige pas chaque tâche à répéter le même workflow. Le guide HTML indique à l’équipe quoi demander, quel résultat attendre et où les approbations sont nécessaires. Il reste un guide opérationnel quotidien, pas un support de formation ni une documentation du produit.

Les formats Codex, Devin CLI et Devin Cloud diffèrent. Suivre le document d’adaptateurs et la documentation officielle la plus récente pour le client réellement utilisé ; ne pas supposer qu’un fichier est chargé sans l’avoir vérifié.

### Exemple de harnais

- [Carte du harnais de travail](exemples/harnais-travail/harnais.html) — exemple autonome, non canonique, conservé dans son état source. Les liens vers des pages opérationnelles liées au projet source aboutissent à des pages génériques explicatives ; seuls les guides de cadrage et de livraison génériques sont inclus.

