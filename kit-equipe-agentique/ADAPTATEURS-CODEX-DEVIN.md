# Adaptateurs officiels — Codex et Devin

**Vérifié le 11 décembre 2026.** Les emplacements et capacités évoluent. Au démarrage d’un nouveau projet, confirmer le client réellement utilisé (Codex desktop/CLI/IDE, Devin CLI ou Devin Cloud), la version, les permissions et la documentation officielle du moment. Ne pas installer toutes les options de ce tableau par défaut.

## Principe d’installation

Un même workflow peut avoir une définition humaine canonique, mais chaque outil ne charge que ses propres formats et peut appliquer des règles différentes. Après l’audit du dépôt, garder une fiche de référence neutre et générer uniquement les adaptateurs nécessaires. Vérifier ce qui est effectivement chargé dans une nouvelle session. Un fichier présent sur disque n’est pas à lui seul la preuve qu’un agent l’a lu ou qu’une permission est bloquée.

## Codex local

| Besoin | Emplacement / mécanisme du dépôt | Activation et limites |
|---|---|---|
| Règles persistantes du projet | `AGENTS.md` à la racine et, si nécessaire, dans les sous-dossiers ; `AGENTS.override.md` pour un remplacement ciblé | Codex construit une chaîne d’instructions du global vers le dossier courant au démarrage de la session. Les fichiers s’additionnent par dossier. Garder la racine courte, mettre une règle près du code concerné et créer une nouvelle session après une modification d’instructions. Les instructions ne constituent pas une sandbox. |
| Skills du projet | `.agents/skills/<nom>/SKILL.md` avec les références/scripts utiles | Chemin canonique actuel documenté par Codex. Codex découvre d’abord les métadonnées, puis charge le contenu quand la skill est choisie ou invoquée. Une skill n’est donc pas nécessairement exécutée à chaque tâche. Les skills personnelles sont dans `~/.agents/skills/`, hors dépôt. |
| Profils d’agents personnalisés | `.codex/agents/<nom>.toml` | Définit un spécialiste réutilisable ; ne lance pas un sous-agent tout seul. Le coordinateur choisit le profil et lance au moins un sous-agent avant le premier travail de fond. Les sous-agents héritent des permissions et de la sandbox du parent ; leur fichier ne crée pas une permission séparée. |
| Configuration locale | `.codex/config.toml` | Couche projet chargée seulement quand le dépôt est approuvé par Codex. Elle peut définir des valeurs par projet, notamment agents, sandbox, approbations ou MCP selon les champs supportés. Ne pas changer le niveau de confiance du dépôt ni accorder des capacités sans validation. Les clés personnelles/provider ne se déplacent pas dans un dépôt. |
| Hooks | `.codex/hooks.json` **ou** tables `[hooks]` de `.codex/config.toml` | À installer explicitement pour un besoin identifié et après examen du code exécuté. Les hooks projet dépendent de la confiance accordée au dépôt et du client/version. Ne pas présenter un hook comme actif avant une vérification d’exécution. Choisir une seule représentation de hook par couche de configuration. |
| Règles d’exécution des commandes | `.codex/rules/*.rules` dans une couche de configuration active | Mécanisme expérimental, principalement pour décider si une commande hors sandbox est autorisée, doit demander confirmation ou est interdite. Ce n’est pas le bon endroit pour les conventions métier ou les critères produit. Le dépôt doit être approuvé pour charger ses règles locales. Tester les règles avec les exemples `match`/`not_match` et le CLI disponible. |
| MCP et outils externes | Serveurs déclarés dans la configuration reconnue du client, éventuellement `.codex/config.toml` | Optionnel. Ajouter seulement les systèmes réellement nécessaires. Examiner les outils exposés, les droits et la gestion des secrets ; ne pas versionner de credentials. Distinguer une source de lecture d’une capacité d’écriture. |
| Mémoire locale Codex | `$CODEX_HOME/memories_v2/` pour les profils utilisant la mémoire v2, ou `$CODEX_HOME/memories/` selon l’installation existante | Mémoire personnelle locale au profil Codex, désactivée par défaut. Elle n’est pas un stockage d’équipe, un registre fiable des décisions ni un moyen d’imposer une règle. Ne pas modifier le home Codex global pendant l’installation d’un dépôt. |
| Configuration personnelle globale | `$CODEX_HOME/AGENTS.md` ou `$CODEX_HOME/AGENTS.override.md`, `$CODEX_HOME/config.toml`, `~/.agents/skills/`, `$CODEX_HOME/agents/` | `$CODEX_HOME` vaut généralement `~/.codex`; `AGENTS.override.md` remplace `AGENTS.md` au niveau global. Ces réglages touchent d’autres projets de l’utilisateur. Ne pas les modifier pendant un bootstrap projet, sauf demande distincte et explicite. |

### Vérifier Codex

Après l’installation, ouvrir une nouvelle session sur le bon dépôt et vérifier au minimum : les instructions racine et ciblées prises en compte, le chemin de chaque skill retenue, les agents personnalisés reconnus, la configuration projet chargée uniquement si le dépôt est approuvé, et les effets techniques des hooks/règles éventuels. Pour une permission, tester le refus ou la demande d’accord dans le harness réel ; ne pas se contenter de lire le fichier.

## Devin : identifier le client avant de configurer

**Devin CLI et Devin Cloud sont deux environnements différents.** Ne pas déduire qu’une configuration locale du CLI s’applique à un Devin Cloud hébergé, ou l’inverse.

### Devin CLI

- `AGENTS.md` à la racine est le format recommandé et lu automatiquement. Les autres noms documentés comprennent `AGENTS.local.md` (personnel, à ignorer par Git), `AGENT.md`, `.windsurfrules` et `CLAUDE.md`. Les règles globales sont dans `~/.config/devin/AGENTS.md` ou `%APPDATA%\devin\AGENTS.md` sous Windows.
- La configuration versionnée du projet est `.devin/config.json`, avec un périmètre de champs documenté (notamment permissions et imports). Les préférences locales sont dans `.devin/config.local.json` et ignorées par Git. La configuration utilisateur est `~/.config/devin/config.json` ou `%APPDATA%\devin\config.json` ; ne pas supposer que les options réservées au niveau utilisateur fonctionnent dans le fichier projet. Ne jamais placer de secrets dans la configuration versionnée.
- Les profils d’agents personnalisés du CLI peuvent utiliser `.devin/agents/<nom>.md` (ou le format documenté `<nom>/AGENT.md`). Ils sont distincts des profils `.codex/agents/*.toml` ; vérifier activation et permissions dans la version utilisée.
- Les skills de dépôt sont découvertes sous `.agents/skills/<nom>/SKILL.md` ; Devin CLI reconnaît également `.devin/skills/<nom>/SKILL.md` et d’autres chemins compatibles. Leurs métadonnées peuvent permettre invocation ou sélection par le modèle. Ne pas traiter `allowed-tools` comme une barrière d’autorisation, et vérifier les limites lorsque la skill tourne en sous-agent.
- Le CLI a ses propres permissions, hooks (`.devin/hooks.v1.json` ou configuration), plugins et serveurs MCP. Leur format, événements et portée doivent être vérifiés selon la version. Ne pas les copier depuis Codex. Devin Cloud configure séparément les dépôts, environnements/snapshots, variables, secrets et commandes d’installation.
- La mémoire Devin est propre à l’utilisateur dans chaque organisation, stockée dans un dépôt de mémoire séparé ; elle n’est pas partagée avec les collègues. Un Devin Bot a sa propre mémoire partagée par ceux qui l’utilisent. Les faits d’équipe restent versionnés dans le dépôt.

### Devin Cloud

- Auditer les réglages d’environnement et de dépôt visibles dans l’organisation : dépôts autorisés, environnement/snapshot, commandes d’installation et de test, variables et secrets, indexation du dépôt, règles/AGENTS et skills disponibles. Devin Cloud injecte automatiquement jusqu’à 16 KiB au début de chaque fichier `AGENTS.md`; garder les règles essentielles dans cette limite et placer le contenu contextuel dans les skills ou documents consultables.
- La configuration de l’environnement cloud et ses credentials sont gérés hors du dépôt par les interfaces et mécanismes autorisés de l’organisation. Le bootstrap ne doit ni demander ni écrire des secrets dans Git.
- Les mécanismes de mémoire et de personnalisation de Devin ne sont pas tous partagés par défaut avec l’équipe. Garder les conventions collectives dans `AGENTS.md`, les skills et la documentation versionnée ; établir séparément si une mémoire personnelle, un bot partagé ou une configuration d’organisation est utile.
- Avant d’affirmer qu’un réglage est en place, vérifier l’environnement réel et l’état indiqué par l’interface Devin. Les captures ou la documentation seule ne prouvent pas qu’un snapshot ou une permission a été appliqué.

## Socle commun, sans fausse portabilité

`AGENTS.md` et `SKILL.md` peuvent servir de formats partagés lorsque les clients les reconnaissent. Les profils d’agents, hooks, règles d’exécution, réglages d’environnement, permissions, intégrations, mémoires et workflows cloud restent propres à chaque harness. Le dossier `roles/` de ce kit décrit les mandats canoniques ; il n’est pas directement un fichier d’agent actif. Adapter chaque rôle au format réel de Codex ou Devin seulement si le projet utilise ce client.

Le fait qu’un dépôt contienne un chatbot, un assistant ou un appel de modèle ne change pas ce socle : les adaptateurs décrivent le fonctionnement de développement et de livraison, pas le métier de l’IA intégrée au produit. Toute analyse de prompts, d’évaluation de modèle, de modération ou de parcours assistant doit être portée par une demande explicite et un périmètre séparé.

## Sources officielles

### Codex

- [Instructions `AGENTS.md`](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Personnalisation Codex](https://learn.chatgpt.com/docs/customization/overview)
- [Configuration de base](https://learn.chatgpt.com/docs/config-file/config-basic) et [configuration avancée](https://learn.chatgpt.com/docs/config-file/config-advanced)
- [Skills](https://learn.chatgpt.com/docs/build-skills)
- [Agents personnalisés et sous-agents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
- [Hooks](https://learn.chatgpt.com/docs/hooks)
- [Règles de commandes](https://learn.chatgpt.com/docs/agent-configuration/rules)
- [Mémoire locale](https://learn.chatgpt.com/docs/customization/memories)

### Devin

- [AGENTS.md pour Devin](https://docs.devin.ai/onboard-devin/agents-md)
- [Configuration de l’environnement Devin Cloud](https://docs.devin.ai/onboard-devin/environment)
- [Skills Devin](https://docs.devin.ai/product-guides/skills)
- [Mémoire Devin](https://docs.devin.ai/product-guides/memory)
- [Configuration Devin CLI](https://docs.devin.ai/cli/extensibility/configuration)
- [Profils et sous-agents Devin CLI](https://docs.devin.ai/cli/subagents.md)
- [Extensibilité Devin CLI](https://docs.devin.ai/cli/extensibility/index)
- [Règles et AGENTS.md Devin CLI](https://docs.devin.ai/cli/extensibility/rules.md)
- [Skills Devin CLI](https://docs.devin.ai/cli/extensibility/skills/overview.md)
- [Hooks Devin CLI](https://docs.devin.ai/cli/extensibility/hooks/overview.md)

Réexaminer les liens et capacités avant chaque installation importante : les interfaces, conditions de confiance, chemins et fonctions peuvent évoluer.
