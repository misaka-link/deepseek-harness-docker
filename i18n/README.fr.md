<div align="center">

# DeepSeek Harness Docker

[简体中文](../README.md) · [English](README.en.md) · [Español](README.es.md) · **Français** · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [日本語](README.ja.md)

Suite conteneurisée clé en main pour [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)<br>
Passerelle sécurisée unifiée · Console d’administration native · Bureau virtuel conteneurisé · Instantanés de configuration — prêt en une seule commande.

[![Suite](https://img.shields.io/badge/Suite-v1.0.9-111827?style=flat-square)](../CHANGELOG.md)
[![DSH Engine](https://img.shields.io/badge/DSH_Engine-%E2%89%A5_0.2.3--alpha.2-4D6BFE?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Debian](https://img.shields.io/badge/Debian-13_Trixie-A81D33?style=flat-square&logo=debian&logoColor=white)](https://www.debian.org/)
[![Arch](https://img.shields.io/badge/Arch-amd64_%C2%B7_arm64_(mini)-6B7280?style=flat-square)](#variants)
[![GHCR](https://img.shields.io/badge/GHCR-deepseek--harness--docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/misaka-link/deepseek-harness-docker/pkgs/container/deepseek-harness-docker)

Version de la suite `1.0.9` ｜ Compatible avec le noyau officiel DSH `>= 0.2.3-alpha.2` (`0.4.1-alpha.1` embarqué)

**[Variantes d’image](#variants)** · **[Démarrage rapide](#quick-start)** · **[Aperçu](#screenshots)** · **[Variables d’environnement](#env-vars)** · **[Déploiement avancé](#advanced)** · **[Journal des modifications](#changelog)**

<sub>[Dépôt Officiel DSH](https://github.com/deepseek-ai/deepseek-harness) · [Releases Officielles](https://github.com/deepseek-ai/deepseek-harness/releases) · [npm `@deepseek-ai/dsh`](https://www.npmjs.com/package/@deepseek-ai/dsh) · [Releases de la Suite](https://github.com/misaka-link/deepseek-harness-docker/releases)</sub>

</div>

<!-- legacy-archive-tags-start -->
> [!IMPORTANT]
> **Prise en charge des anciens moteurs (`<= 0.2.2`)** : La branche principale `1.0.0+` cible `@deepseek-ai/dsh >= 0.2.3-alpha.2` tout en assurant une migration transparente des volumes `0.x` et des instantanés historiques. Pour continuer à exécuter DSH `<= 0.2.2`, basculez sur la branche d’archive `low` ou tirez explicitement `:v0.2.16` / `:v0.2.16-market` / `:v0.2.16-mini`.
<!-- legacy-archive-tags-end -->

## Fonctionnalités clés

| | |
|---|---|
| **Console Web Admin alignée sur DSH** | Charte visuelle identique à DSH officiel ; 8 langues d’interface (`zh` / `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) et thèmes Clair / Sombre / Système / Suivre DSH sans scintillement initial |
| **Changement de noyau à chaud** | Bascule en ligne entre les versions officielles du noyau DSH avec garde-fou de version minimale, instantané préalable et retour arrière automatique en cas d’échec au démarrage |
| **Instantanés et sauvegardes** | Empaquetage asynchrone d’archives `.dsh`, import externe et restauration bi-mode (« Configuration seule » ou « Restauration complète ») |
| **Bureau virtuel conteneurisé** | Chromium + noVNC (`/vnc/`) intégré avec le plugin `dsh-browser-desktop` pour le pilotage web et les captures d’écran par l’IA |
| **Passerelle sécurisée** | Assistant initial de code fort, politique de confiance proxy inverse, vérification d’origine WebSocket et verrouillage fail-closed `503` si la configuration est illisible |
| **Exécution non-root** | Correction automatique des propriétaires via `PUID` / `PGID` puis abaissement des privilèges avec `setpriv`, ou démarrage non-root pur via `user: "1001:1001"` |
| **Mise à niveau fluide** | Montage direct des volumes `0.1.x` / `0.2.x` existants avec conservation des sessions, mappages de chemins et restauration des anciens instantanés |

---

<a id="variants"></a>

## Variantes d’image

Les quatre variantes partagent exactement le même noyau DSH, la passerelle sécurisée, les instantanés et la console d’administration — seules les chaînes d’outils et la pile de bureau diffèrent.

| | **Standard** | **Market** | **Full** | **Mini** |
|---|:---:|:---:|:---:|:---:|
| **Tag d’image** | **`:latest`** | **`:latest-market`** | **`:latest-full`** | **`:latest-mini`** |
| **Usage cible** | Quotidien · Recommandée | Prêt à l’emploi · Recommandée | Dév. full-stack natif | Petits VPS / hôtes ARM |
| **Image de base** | `trixie-slim` | `trixie-slim` | `trixie` (complète) | `trixie-slim` (allégée) |
| **Taille décompressée** | **`~3.85 GB`** | **`~3.87 GB`** | **`~5.41 GB`** | **`~1.87 GB`** |
| **Noyau DSH · Passerelle · Instantanés · Console 8 langues** | ✅ | ✅ | ✅ | ✅ |
| **Bureau virtuel Chromium + noVNC** | ✅ | ✅ | ✅ | — |
| **GitHub CLI (`gh`)** | ✅ | ✅ | ✅ | — |
| **Boutique de plugins préinstallée** (`dshmarket`) | — | ✅ | ✅ | — |
| **Chaîne C/C++** (`gcc` / `g++` / `make`) | — | — | ✅ | — |
| **SDK Golang officiel** | — | — | ✅ | — |
| **Architectures** | `amd64` | `amd64` | `amd64` | `amd64` + `arm64` |

> **Comment choisir** : Optez pour `:latest` au quotidien ; `:latest-market` pour disposer immédiatement de la boutique de plugins ; `:latest-full` pour compiler des modules natifs C/C++ ou développer en Go ; `:latest-mini` pour Raspberry Pi, Apple Silicon ou VPS à faible mémoire.

- **Plugins préinstallés (Market / Full)** : Seul `dshmarket` est préinstallé (enregistré avec des plages semver npm standard, actualisable en un clic via `dshmarket` ou le gestionnaire intégré de DSH avec persistance après redémarrage) ; les autres plugins communautaires s’installent à la demande depuis la boutique.
- **Périmètre d’allègement (Mini)** : Supprime physiquement Chromium / noVNC, Golang et `gh` (`/vnc` renvoie 404, l’API bureau renvoie 403 et la console masque automatiquement les entrées associées) ; le navigateur latéral du client reste disponible.

<details>
<summary><b>Convention de nommage des tags</b> : Tags flottants, versions figées et alias</summary>

<br>

Registre : `ghcr.io/misaka-link/deepseek-harness-docker`. Chaque publication fournit simultanément des tags flottants, des tags figés sur la version de la suite et des tags figés sur la version du noyau DSH embarqué.

| Variante | Tag flottant | Version suite figée | Version DSH figée | Alias | Architectures |
|---|---|---|---|---|---|
| Standard | `:latest` | `:1.0.9` · `:v1.0.9` | `:0.4.1-alpha.1` · `:dsh-0.4.1-alpha.1` | `:standard` · `:latest-standard` | `linux/amd64` |
| Market | `:latest-market` | `:1.0.9-market` · `:v1.0.9-market` | `:0.4.1-alpha.1-market` · `:dsh-0.4.1-alpha.1-market` | `:market` | `linux/amd64` |
| Full | `:latest-full` | `:1.0.9-full` · `:v1.0.9-full` | `:0.4.1-alpha.1-full` · `:dsh-0.4.1-alpha.1-full` | `:full` | `linux/amd64` |
| Mini | `:latest-mini` | `:1.0.9-mini` · `:v1.0.9-mini` | `:0.4.1-alpha.1-mini` · `:dsh-0.4.1-alpha.1-mini` | `:mini` | `linux/amd64` · `linux/arm64` |

Images de base : Standard / Market / Mini reposent sur `node:24.22.3-trixie-slim` ; Full repose sur `node:24.22.3-trixie`.

</details>

---

<a id="quick-start"></a>

## Démarrage rapide

> [!TIP]
> Laissez `AUTH_TOKEN` vide pour ouvrir automatiquement l’assistant `/setup` lors du premier accès (code fort enregistré en mode `0600`, rejetant `admin` / `123456`), ou définissez-le directement via `-e AUTH_TOKEN="<code-fort>"`.

### Méthode 1 : `docker run`

**Standard** (`:latest` / `:standard`)

```bash
docker run -d \
  --name deepseek-harness \
  --restart unless-stopped \
  -p 3080:3080 \
  -v $(pwd)/data/dsh:/root/.dsh \
  -v $(pwd)/workspace:/workspace \
  -v $(pwd)/data/snapshots:/root/.dsh-snapshots \
  -v $(pwd)/data/npm:/root/.npm \
  -v $(pwd)/data/pnpm-cache:/root/.cache/pnpm \
  -v $(pwd)/data/browser:/root/.config/chromium \
  ghcr.io/misaka-link/deepseek-harness-docker:latest
```

<sub>Figer la version : `:1.0.9` ou `:0.4.1-alpha.1`</sub>

<details>
<summary><b>Market</b> (<code>:latest-market</code>) · Avec la boutique de plugins <code>dshmarket</code> préinstallée</summary>

```bash
docker run -d \
  --name deepseek-harness-market \
  --restart unless-stopped \
  -p 3080:3080 \
  -v $(pwd)/data/dsh:/root/.dsh \
  -v $(pwd)/workspace:/workspace \
  -v $(pwd)/data/snapshots:/root/.dsh-snapshots \
  -v $(pwd)/data/npm:/root/.npm \
  -v $(pwd)/data/pnpm-cache:/root/.cache/pnpm \
  -v $(pwd)/data/browser:/root/.config/chromium \
  ghcr.io/misaka-link/deepseek-harness-docker:latest-market
```

<sub>Figer la version : `:1.0.9-market` ou `:0.4.1-alpha.1-market`</sub>

</details>

<details>
<summary><b>Full</b> (<code>:latest-full</code>) · Chaîne C/C++ + SDK Golang + boutique de plugins préinstallée</summary>

```bash
docker run -d \
  --name deepseek-harness-full \
  --restart unless-stopped \
  -p 3080:3080 \
  -v $(pwd)/data/dsh:/root/.dsh \
  -v $(pwd)/workspace:/workspace \
  -v $(pwd)/data/snapshots:/root/.dsh-snapshots \
  -v $(pwd)/data/npm:/root/.npm \
  -v $(pwd)/data/pnpm-cache:/root/.cache/pnpm \
  -v $(pwd)/data/browser:/root/.config/chromium \
  ghcr.io/misaka-link/deepseek-harness-docker:latest-full
```

<sub>Figer la version : `:1.0.9-full` ou `:0.4.1-alpha.1-full`</sub>

</details>

<details>
<summary><b>Mini</b> (<code>:latest-mini</code>) · Multi-architecture amd64 / arm64</summary>

```bash
docker run -d \
  --name deepseek-harness-mini \
  --restart unless-stopped \
  -p 3080:3080 \
  -v $PWD/data/dsh:/root/.dsh \
  -v $PWD/workspace:/workspace \
  -v $PWD/data/snapshots:/root/.dsh-snapshots \
  -v $PWD/data/npm:/root/.npm \
  -v $PWD/data/pnpm-cache:/root/.cache/pnpm \
  ghcr.io/misaka-link/deepseek-harness-docker:latest-mini
```

<sub>Mini n’inclut pas Chromium — **inutile de monter `./data/browser`**. Figer la version : `:1.0.9-mini` ou `:0.4.1-alpha.1-mini`</sub>

</details>

### Méthode 2 : `docker compose`

Quatre fichiers d’orchestration sont fournis à la racine du dépôt :

| Fichier Compose | Variante |
|---|---|
| [`docker-compose.yml`](../docker-compose.yml) | Standard `:latest` |
| [`docker-compose.market.yml`](../docker-compose.market.yml) | Market `:latest-market` |
| [`docker-compose.full.yml`](../docker-compose.full.yml) | Full `:latest-full` |
| [`docker-compose.mini.yml`](../docker-compose.mini.yml) | Mini `:latest-mini` |

```bash
# 1. Copier le modèle d’environnement (optionnel : laisser AUTH_TOKEN vide pour l’assistant initial ou définir un code fort)
cp .env.example .env

# 2. Démarrer la variante souhaitée
docker compose up -d
# Ou : docker compose -f docker-compose.market.yml up -d
# Ou : docker compose -f docker-compose.full.yml up -d
# Ou : docker compose -f docker-compose.mini.yml up -d
```

### Points d’accès

| Entrée | Adresse | Description |
|---|---|---|
| Espace de travail DSH Web | `http://<IP_HÔTE>:3080/` | Interface web officielle de DSH |
| Console d’administration | `http://<IP_HÔTE>:3080/admin/` | Noyau, plugins, bureau virtuel, instantanés et sécurité de la passerelle |
| Initialisation du code | `http://<IP_HÔTE>:3080/setup` | Redirection automatique si `AUTH_TOKEN` n’est pas défini |
| Bureau Chromium (noVNC) | `http://<IP_HÔTE>:3080/vnc/` | Standard / Market / Full uniquement |

---

<a id="screenshots"></a>

## Aperçu

### Espace de travail et vérification d’accès

| Vérification d’accès et assistant initial | Espace de travail officiel DSH Web (`0.4.1-alpha.1`) |
| :---: | :---: |
| ![Vérification d’accès](../doc/01-login-auth.png) | ![Espace DSH Web](../doc/02-dsh-web.png) |
| Ouvre l’assistant `/setup` lorsqu’aucun code n’est configuré (8 langues et mode sombre) | Compression native en flux continu et passage automatique en `wss://` sous HTTPS |

### Console d’administration alignée sur DSH

| Noyau DSH | Centre des versions et mises à jour |
| :---: | :---: |
| ![Noyau DSH](../doc/06-admin-tab-dsh.png) | ![Centre des versions](../doc/remote-test-version-hub.png) |
| État d’exécution, port / PID, changement de noyau à chaud et registre npm | Statut double suite/noyau, matrice de compatibilité et points clés |

| Extensions et Plugins | Navigateur et Bureau |
| :---: | :---: |
| ![Extensions et Plugins](../doc/07-admin-tab-plugins.png) | ![Navigateur et Bureau](../doc/08-admin-tab-desktop.png) |
| Gestion classée des plugins système, intégrés et communautaires | Résolution 1080p / 2K, débogage distant CDP 9222, veille sur inactivité et interrupteur général |

| Instantanés et Sauvegardes | Confirmation du périmètre de restauration |
| :---: | :---: |
| ![Instantanés et Sauvegardes](../doc/09-admin-tab-snapshots.png) | ![Confirmation de restauration](../doc/remote-test-confirm-modal.png) |
| Création asynchrone d’archives `.dsh` avec import externe et téléchargement | « Configuration seule » préserve les sessions actives ; « Restauration complète » écrase les données |

| Passerelle et Sécurité (Clair) | Passerelle et Sécurité (Sombre) |
| :---: | :---: |
| ![Sécurité Clair](../doc/10-admin-tab-settings.png) | ![Sécurité Sombre](../doc/12-admin-dark-mode.png) |
| Port, chemin d’administration, code d’accès, proxy inverse et auto-réparation | Thème sombre synchronisé avec les réglages de DSH |

### Bureau conteneurisé et assistant de connexion distante

| Bureau Chromium noVNC (`/vnc/`) | Assistant de connexion DeepSeek | Détection de session et masquage de confidentialité |
| :---: | :---: | :---: |
| ![Bureau noVNC](../doc/11-vnc-desktop.png) | ![Assistant de connexion](../doc/a3-remote-bottom-signin-popup.png) | ![Confidentialité](../doc/a3-remote-signed-in.png) |
| Vrai Chromium conteneurisé avec rendu CJK et Emoji | Copiez le lien OAuth et collez l’URL de retour pour valider la connexion à distance | Double-clic sur le numéro pour flouter/afficher et pseudonyme personnalisé |

<sub>Le bureau virtuel et le navigateur conteneurisé sont fournis uniquement dans les variantes Standard / Market / Full ; Mini masque automatiquement ces entrées.</sub>

---

<a id="env-vars"></a>

## Variables d’environnement

| Variable | Défaut | Description |
|---|---|---|
| `AUTH_TOKEN` | *(vide)* | Code d’accès ; vide lance `/setup` au premier accès, renseigné écrase le code persistant |
| `PROXY_PORT` | `3080` | Port d’écoute externe unifié (Web, Admin, VNC et `HEALTHCHECK` s’y alignent automatiquement) |
| `ADMIN_PATH` | `/admin` | Chemin d’accès à la Console d’administration |
| `VNC_PATH` | `/vnc` | Chemin du bureau virtuel noVNC *(standard / market / full uniquement ; renvoie 404 sur mini)* |
| `DSH_HOME` | `/root` | Répertoire racine d’exécution (conseillé : `/home/dsh` en mode non-root) |
| `PUID` / `PGID` | *(vide)* | Optionnel : ajuste les propriétaires des volumes au démarrage root puis abaisse les privilèges via `setpriv` |
| `DSH_WORKSPACE` | `/workspace` | Répertoire d’espace de travail par défaut de DSH |
| `NPM_REGISTRY` | `https://registry.npmmirror.com` | Registre npm / pnpm par défaut (modifiable en ligne dans la console et persistant) |
| `TRUST_PROXY` | `0` | Mettre à `1` derrière un proxy inverse de confiance (la variable explicite prime sur la config persistée) |
| `PUBLIC_HOST` | *(vide)* | Liste blanche d’hôtes publics séparés par des virgules pour la vérification d’origine WebSocket |
| `DSH_DESKTOP_ENABLED` | `1` | Activer le bureau virtuel conteneurisé *(standard / market / full uniquement)* |
| `DSH_DESKTOP_WIDTH` / `HEIGHT` | `1920` / `1080` | Résolution du bureau virtuel (ajustable à chaud depuis la console) |
| `DSH_SNAPSHOT_TIMEOUT_MS` | `1800000` | Délai maximal d’empaquetage/vérification/restauration d’instantané en ms (30 min par défaut) |
| `DSH_BACKUP_THREADS` | *(auto ≤ 8)* | Nombre de threads de compression parallèle `pigz` (cœurs disponibles plafonnés à 8 ; accepte `1~64`) |
| `DSH_WATCHDOG_*` | `1` / `30000` / `12000` / `3` / `3` / `1800000` | Paramètres du chien de garde du noyau DSH (`ENABLED` / `INTERVAL_MS` / `TIMEOUT_MS` / `FAIL_THRESHOLD` / `MAX_RESTARTS` / `RESTART_WINDOW_MS` ; réglables à chaud dans la console Admin ; les variables d’environnement priment) |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | *(vide)* | Proxy réseau sortant (ajoute automatiquement `127.0.0.1,localhost,::1` à `NO_PROXY`) |

Modèle complet disponible dans [`.env.example`](../.env.example).

---

<a id="advanced"></a>

## Déploiement avancé

### Déploiement non-root (`PUID`/`PGID` et `1001:1001`)

**Mode A : Correction automatique via `PUID` / `PGID` et abaissement de privilèges** (recommandé pour migrer des volumes existants)

Aucun `chown` manuel requis : le script d’entrée ajuste les propriétaires des volumes puis démarre tous les processus sous l’UID/GID cible via `setpriv` :

```yaml
services:
  deepseek-harness:
    image: ghcr.io/misaka-link/deepseek-harness-docker:latest
    environment:
      - PUID=1001
      - PGID=1001
      - DSH_HOME=/home/dsh
    volumes:
      - ./data/dsh:/home/dsh/.dsh
      - ./workspace:/workspace
      - ./data/snapshots:/home/dsh/.dsh-snapshots
      - ./data/browser:/home/dsh/.config/chromium
      - ./data/npm:/home/dsh/.npm
      - ./data/pnpm-cache:/home/dsh/.cache/pnpm
```

**Mode B : Démarrage non-root pur** (`user: "1001:1001"`)

Préparez d’abord les permissions sur l’hôte :

```bash
mkdir -p ./data/dsh ./data/snapshots ./data/browser ./data/npm ./data/pnpm-cache ./workspace
chown -R 1001:1001 ./data ./workspace
```

Puis activez-le dans `docker-compose.yml` :

```yaml
    user: "1001:1001"
    environment:
      - DSH_HOME=/home/dsh
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    volumes:
      - ./data/dsh:/home/dsh/.dsh
      - ./workspace:/workspace
      - ./data/snapshots:/home/dsh/.dsh-snapshots
      - ./data/browser:/home/dsh/.config/chromium
      - ./data/npm:/home/dsh/.npm
      - ./data/pnpm-cache:/home/dsh/.cache/pnpm
```

> [!NOTE]
> Si un fichier de configuration `0600` existant ne peut pas être lu par l’utilisateur non-root lors d’une mise à niveau, la passerelle affiche une **page de verrouillage sécurisé `503`** indiquant le fichier exact et la commande de correction, sans revenir à l’assistant `/setup`.

### Connexion au compte DeepSeek (accès distant / proxy inverse)

L’OAuth de la plateforme DeepSeek n’accepte que les URL de retour `localhost`. Le correctif de normalisation d’origine et la fenêtre « DSH Container Helper » offrent deux méthodes de connexion à distance :

1. **Tunnel local SSH (entièrement automatique)** : Exécutez `ssh -L 3080:127.0.0.1:3080 <user>@<IP_SERVEUR>` et lancez la connexion depuis `http://localhost:3080/` pour que le retour OAuth aboutisse localement.
2. **Fenêtre intégrée / page manuelle de callback** : Cliquez sur « Sign in » dans le menu du compte en bas à gauche (ou ouvrez `http://<IP_SERVEUR>:3080/account/callback`), autorisez la connexion puis collez l’URL complète `http://localhost:<port>/oauth/callback?code=...&state=...` affichée dans la barre d’adresse sans modifier le nom d’hôte.

### Hôtes ARM64

Seule la variante `mini` (`:latest-mini` / `:1.0.9-mini`) fournit un manifeste multi-architecture `linux/amd64` + `linux/arm64` destiné aux machines Apple Silicon, Raspberry Pi, RK3588 et serveurs ARM64 :

```bash
docker image inspect ghcr.io/misaka-link/deepseek-harness-docker:latest-mini -f '{{.Architecture}}'
docker run --rm ghcr.io/misaka-link/deepseek-harness-docker:latest-mini node -p process.arch
```

> Lors d’une compilation locale de l’image sur du matériel ARM64 physique, prévoyez au moins 3 Go de mémoire vive disponible.

---

<a id="changelog"></a>

## Journal des modifications (3 dernières versions)

### v1.0.9

- **Mise à jour du cœur DSH intégré vers `@deepseek-ai/dsh@0.4.1-alpha.1` (et adaptation `0.4.0-rc.2`)** : synchronisation du hash SHA-512, de la version de secours de l’assistant et de `compatibilityV3` (`<=0.4.1-alpha.1`, incluant `0.4.1-alpha.1` et `0.4.0-rc.2`), avec ajout de gardes Cordis `0.4.1` `fiber.isLive` dans `dsh-browser-desktop` ; en `0.4.1-alpha.1`, le mode Agent (`ptc`) devient le mode par défaut et les modes Chat / Traditional s’activent dans les réglages avancés.
- **Suppression de la préinstallation de `@hytime/dsh-thinking-effort` sur Market / Full (#27)** : seul `dshmarket@latest` reste préinstallé afin de laisser l’utilisateur installer les plugins communautaires à la demande ; la mise à niveau nettoie les liens symboliques cassés tout en préservant les installations utilisateur.
- **Optimisation du chien de garde DSH et réglage à chaud (#28)** : intervalle porté à `30s` et délai de sonde à `12s` (tout en conservant 3 échecs avant redémarrage et 3 redémarrages par 30 min), tolérance des sondes en cours lors d’un arrêt ou changement de version ; ajout des contrôles en 8 langues dans la console Admin et transmission de `DSH_WATCHDOG_*` dans tous les fichiers Compose et `.env.example`.

### v1.0.8

- **Mise à jour du cœur DSH intégré vers `@deepseek-ai/dsh@0.4.0-rc.1`** : synchronisation du hash SHA-512 de la chaîne d’approvisionnement et de la version de secours de l’assistant ; mise à jour de `compatibilityV3` à `<=0.4.0-rc.1` couvrant `0.4.0-rc.1` / `0.4.0-alpha.3` / `0.4.0-alpha.2` / `0.3.0-rc.5` ; ajout en amont de l’index de recherche plein texte SQLite FTS5 pour les sessions et passage à Cordis 4.3 / Schemastery 3.21 stables.
- **Adaptations passerelle proxy inverse / CDN / WAF et durcissement des frontières** : ajout des en-têtes IP réelle Ali-CDN / Tencent EdgeOne / WAF personnalisés et d’interrupteurs à chaud dans la console Admin (`HEALTHZ_PUBLIC_MINIMAL`, `COOKIE_SAMESITE=strict|lax`, `WS_TRUST_FORWARDED_HOST`, ainsi que `ORIGIN_VERIFY_ENABLED` / `HEADER` / `SECRET` avec anti-verrouillage et annulation auto à 60 s), alignement HTTP keep-alive 65 s, heartbeat SSE 20 s, anti-cache stream/HTML/API/instantanés avec `O_NOFOLLOW`, et durcissement des frontières proxy loopback et inter-ports WebSocket.

### v1.0.7

- **Mise à jour du cœur DSH intégré vers `@deepseek-ai/dsh@0.4.0-alpha.1`** : synchronisation du hash SHA-512 et de l’assistant intégré ; introduction de `compatibilityV3` (plafond `>=0.5.0-0`) tout en figeant `compatibilityV2` pour les conteneurs `v1.0.4~v1.0.6` ; adaptation du nettoyage des bundles retirés, du filtrage non-Web et de la préservation native de `landlock-run` / `libvips` (note : `0.4.0-alpha.1` migre `workspace`/`schedule` vers v3 de manière irréversible ; utilisez un instantané pour revenir en `0.3.x`).
- **Moteur unifié d’IP réelle et listes blanche/noire IP à chaud** : ajout de la vérification CIDR `TRUSTED_PROXIES`, des préréglages `CLIENT_IP_HEADER`, du diagnostic de connexion en direct et du contrôle d’accès IP à chaud (`IP_ACL_MODE` / `IP_ALLOWLIST` / `IP_DENYLIST` / `IP_ALLOWLIST_EMERGENCY`) avec CIDR IPv4/IPv6, anti-verrouillage, annulation auto après 60 s et déconnexion WebSocket immédiate ; correction de l’usurpation d’en-têtes proxy et de la limitation de débit Bearer/Header.

L’historique complet est disponible dans [CHANGELOG.md](../CHANGELOG.md) (en chinois) ; les versions `0.x` sont archivées sur la branche `low`.

---

## Remerciements

La conception architecturale et la conteneurisation se sont inspirées des projets open source suivants :

- [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- [runzhliu/deepseek-harness-docker](https://github.com/runzhliu/deepseek-harness-docker)
- [smanx/deepseek-harness-docker](https://github.com/smanx/deepseek-harness-docker)
