<div align="center">

# DeepSeek Harness Docker

[简体中文](../README.md) · [English](README.en.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [日本語](README.ja.md)

Suite en contenedor lista para usar de [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)<br>
Puerta de enlace segura unificada · Panel de Administración nativo · Escritorio virtual en contenedor · Instantáneas de configuración, todo con un solo comando.

[![Suite](https://img.shields.io/badge/Suite-v1.0.4-111827?style=flat-square)](../CHANGELOG.md)
[![DSH Engine](https://img.shields.io/badge/DSH_Engine-%E2%89%A5_0.2.3--alpha.2-4D6BFE?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Debian](https://img.shields.io/badge/Debian-13_Trixie-A81D33?style=flat-square&logo=debian&logoColor=white)](https://www.debian.org/)
[![Arch](https://img.shields.io/badge/Arch-amd64_%C2%B7_arm64_(mini)-6B7280?style=flat-square)](#variants)
[![GHCR](https://img.shields.io/badge/GHCR-deepseek--harness--docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/misaka-link/deepseek-harness-docker/pkgs/container/deepseek-harness-docker)

Versión de la suite `1.0.4` ｜ Compatible con el núcleo oficial DSH `>= 0.2.3-alpha.2` (incluye `0.3.0-rc.1`)

**[Variantes de imagen](#variants)** · **[Inicio rápido](#quick-start)** · **[Capturas](#screenshots)** · **[Variables de entorno](#env-vars)** · **[Despliegue avanzado](#advanced)** · **[Registro de cambios](#changelog)**

<sub>[Repo Oficial DSH](https://github.com/deepseek-ai/deepseek-harness) · [Lanzamientos Oficiales](https://github.com/deepseek-ai/deepseek-harness/releases) · [npm `@deepseek-ai/dsh`](https://www.npmjs.com/package/@deepseek-ai/dsh) · [Lanzamientos de la Suite](https://github.com/misaka-link/deepseek-harness-docker/releases)</sub>

</div>

<!-- legacy-archive-tags-start -->
> [!IMPORTANT]
> **Soporte para motores antiguos (`<= 0.2.2`)**: La rama principal `1.0.0+` se enfoca en `@deepseek-ai/dsh >= 0.2.3-alpha.2` manteniendo actualización transparente para volúmenes `0.x` e instantáneas históricas. Si necesitas seguir ejecutando DSH `<= 0.2.2`, cambia a la rama archivada `low` o descarga explícitamente `:v0.2.16` / `:v0.2.16-market` / `:v0.2.16-mini`.
<!-- legacy-archive-tags-end -->

## Capacidades principales

| | |
|---|---|
| **Panel Web Admin integrado con DSH** | Diseño visual alineado con DSH oficial; 8 idiomas (`zh` / `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) y temas Claro / Oscuro / Sistema / Seguir DSH sin parpadeo inicial |
| **Cambio de núcleo en caliente** | Cambia versiones oficiales del núcleo DSH en línea con protección de versión mínima, instantánea previa y reversión automática ante fallos de arranque |
| **Instantáneas de configuración** | Empaquetado asíncrono de instantáneas `.dsh`, importación externa y restauración en dos modos («Solo configuración» o «Restauración completa») |
| **Escritorio virtual en contenedor** | Chromium + noVNC (`/vnc/`) integrado junto con `dsh-browser-desktop` para automatización web y capturas controladas por IA |
| **Puerta de enlace segura** | Asistente inicial de clave robusta, política de confianza para proxy inverso, validación de origen WebSocket y bloqueo fail-closed `503` si la configuración no es legible |
| **Ejecución sin root** | Ajuste automático de permisos con `PUID` / `PGID` y reducción de privilegios mediante `setpriv`, o arranque no-root puro con `user: "1001:1001"` |
| **Actualización sin fricciones** | Los volúmenes `0.1.x` / `0.2.x` existentes se montan directamente conservando sesiones, rutas y compatibilidad con instantáneas anteriores |

---

<a id="variants"></a>

## Variantes de imagen

Las cuatro variantes comparten exactamente el mismo núcleo DSH, puerta de enlace segura, sistema de instantáneas y panel de administración; solo varían en las herramientas adicionales y el entorno de escritorio.

| | **Standard** | **Market** | **Full** | **Mini** |
|---|:---:|:---:|:---:|:---:|
| **Etiqueta** | **`:latest`** | **`:latest-market`** | **`:latest-full`** | **`:latest-mini`** |
| **Perfil** | Uso diario · Recomendada | Lista al instante · Recomendada | Desarrollo full-stack | VPS ligeros / hosts ARM |
| **Imagen base** | `trixie-slim` | `trixie-slim` | `trixie` (completa) | `trixie-slim` (reducida) |
| **Tamaño descomprimido** | **`~3.85 GB`** | **`~3.87 GB`** | **`~5.41 GB`** | **`~1.87 GB`** |
| **Núcleo DSH · Puerta de enlace · Instantáneas · Panel 8 idiomas** | ✅ | ✅ | ✅ | ✅ |
| **Escritorio Chromium + noVNC** | ✅ | ✅ | ✅ | — |
| **GitHub CLI (`gh`)** | ✅ | ✅ | ✅ | — |
| **Tienda de plugins preinstalada** (`dshmarket` + Thinking Effort) | — | ✅ | ✅ | — |
| **Compiladores C/C++** (`gcc` / `g++` / `make`) | — | — | ✅ | — |
| **SDK oficial de Golang** | — | — | ✅ | — |
| **Arquitecturas** | `amd64` | `amd64` | `amd64` | `amd64` + `arm64` |

> **Cómo elegir**: Usa `:latest` para el día a día; `:latest-market` si quieres la tienda de plugins lista al arrancar; `:latest-full` para compilar módulos nativos C/C++ o proyectos Go; `:latest-mini` para Raspberry Pi, Apple Silicon o VPS con poca memoria.

- **Plugins preinstalados en Market / Full**: `dshmarket` y `@hytime/dsh-thinking-effort` se registran con rangos semver estándar de npm, permitiendo actualizarlos en un clic desde `dshmarket` o el gestor de plugins de DSH y conservando los cambios tras reiniciar.
- **Alcance de reducción en Mini**: Elimina físicamente Chromium / noVNC, Golang y `gh` (`/vnc` devuelve 404, la API de escritorio devuelve 403 y el panel oculta automáticamente las entradas correspondientes); el navegador lateral del cliente se mantiene intacto.

<details>
<summary><b>Convención de etiquetas</b>: Etiquetas flotantes, versiones fijadas y alias</summary>

<br>

Registro: `ghcr.io/misaka-link/deepseek-harness-docker`. Cada compilación publica etiquetas flotantes, etiquetas fijadas por versión de suite y etiquetas fijadas por versión del núcleo DSH integrado.

| Variante | Flotante | Versión de suite fijada | Versión DSH fijada | Alias | Arquitecturas |
|---|---|---|---|---|---|
| Standard | `:latest` | `:1.0.4` · `:v1.0.4` | `:0.3.0-rc.1` · `:dsh-0.3.0-rc.1` | `:standard` · `:latest-standard` | `linux/amd64` |
| Market | `:latest-market` | `:1.0.4-market` · `:v1.0.4-market` | `:0.3.0-rc.1-market` · `:dsh-0.3.0-rc.1-market` | `:market` | `linux/amd64` |
| Full | `:latest-full` | `:1.0.4-full` · `:v1.0.4-full` | `:0.3.0-rc.1-full` · `:dsh-0.3.0-rc.1-full` | `:full` | `linux/amd64` |
| Mini | `:latest-mini` | `:1.0.4-mini` · `:v1.0.4-mini` | `:0.3.0-rc.1-mini` · `:dsh-0.3.0-rc.1-mini` | `:mini` | `linux/amd64` · `linux/arm64` |

Imágenes base: Standard / Market / Mini usan `node:24.22.3-trixie-slim`; Full usa `node:24.22.3-trixie`.

</details>

---

<a id="quick-start"></a>

## Inicio rápido

> [!TIP]
> Si dejas `AUTH_TOKEN` vacío, la primera visita abrirá automáticamente el asistente `/setup` para crear una clave segura (guardada con permisos `0600`, rechazando claves débiles como `admin` o `123456`). También puedes definirla directamente con `-e AUTH_TOKEN="<clave-segura>"`.

### Opción 1: `docker run`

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

<sub>Fijar versión: `:1.0.4` o `:0.3.0-rc.1`</sub>

<details>
<summary><b>Market</b> (<code>:latest-market</code>) · Con <code>dshmarket</code> y plugin de esfuerzo de razonamiento preinstalados</summary>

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

<sub>Fijar versión: `:1.0.4-market` o `:0.3.0-rc.1-market`</sub>

</details>

<details>
<summary><b>Full</b> (<code>:latest-full</code>) · Compiladores C/C++ + SDK Golang + plugins preinstalados</summary>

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

<sub>Fijar versión: `:1.0.4-full` o `:0.3.0-rc.1-full`</sub>

</details>

<details>
<summary><b>Mini</b> (<code>:latest-mini</code>) · Multi-arquitectura amd64 / arm64</summary>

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

<sub>Mini no incluye Chromium — **no es necesario montar `./data/browser`**. Fijar versión: `:1.0.4-mini` o `:0.3.0-rc.1-mini`</sub>

</details>

### Opción 2: `docker compose`

La raíz del repositorio incluye cuatro archivos Compose:

| Archivo Compose | Variante |
|---|---|
| [`docker-compose.yml`](../docker-compose.yml) | Standard `:latest` |
| [`docker-compose.market.yml`](../docker-compose.market.yml) | Market `:latest-market` |
| [`docker-compose.full.yml`](../docker-compose.full.yml) | Full `:latest-full` |
| [`docker-compose.mini.yml`](../docker-compose.mini.yml) | Mini `:latest-mini` |

```bash
# 1. Copiar plantilla de entorno (opcional: dejar AUTH_TOKEN vacío para el asistente inicial o definir clave fuerte)
cp .env.example .env

# 2. Iniciar la variante deseada
docker compose up -d
# O bien: docker compose -f docker-compose.market.yml up -d
# O bien: docker compose -f docker-compose.full.yml up -d
# O bien: docker compose -f docker-compose.mini.yml up -d
```

### Puntos de acceso

| Acceso | Dirección | Descripción |
|---|---|---|
| Espacio de trabajo DSH Web | `http://<IP_HOST>:3080/` | Interfaz web oficial de DSH |
| Panel de Administración | `http://<IP_HOST>:3080/admin/` | Gestión del núcleo, plugins, escritorio, instantáneas y seguridad |
| Inicialización de clave | `http://<IP_HOST>:3080/setup` | Redirección automática si `AUTH_TOKEN` no está definido |
| Escritorio Chromium (noVNC) | `http://<IP_HOST>:3080/vnc/` | Solo en Standard / Market / Full |

---

<a id="screenshots"></a>

## Capturas

### Espacio de trabajo y verificación de acceso

| Verificación e inicialización de clave | Espacio de trabajo oficial DSH Web (`0.3.0-rc.1`) |
| :---: | :---: |
| ![Verificación de acceso](../doc/01-login-auth.png) | ![Espacio DSH Web](../doc/02-dsh-web.png) |
| Abre el asistente `/setup` cuando no hay clave configurada (8 idiomas y modo oscuro) | Compresión nativa en streaming y actualización automática a `wss://` bajo HTTPS |

### Panel de Administración integrado con DSH

| Núcleo DSH | Centro de versiones y actualizaciones |
| :---: | :---: |
| ![Núcleo DSH](../doc/06-admin-tab-dsh.png) | ![Centro de versiones](../doc/remote-test-version-hub.png) |
| Estado de ejecución, puerto / PID, cambio de versión del núcleo y registro npm | Estado dual suite/núcleo, matriz de compatibilidad y novedades |

| Extensiones y Plugins | Navegador y Escritorio |
| :---: | :---: |
| ![Extensiones y Plugins](../doc/07-admin-tab-plugins.png) | ![Navegador y Escritorio](../doc/08-admin-tab-desktop.png) |
| Gestión clasificada de extensiones del sistema, integradas y comunitarias | Resolución 1080p / 2K, depuración remota CDP 9222, suspensión por inactividad e interruptor general |

| Instantáneas y Respaldos | Confirmación del alcance de restauración |
| :---: | :---: |
| ![Instantáneas y Respaldos](../doc/09-admin-tab-snapshots.png) | ![Confirmación de restauración](../doc/remote-test-confirm-modal.png) |
| Creación asíncrona de archivos `.dsh` con soporte para importación y descarga | «Solo configuración» conserva sesiones activas; «Restauración completa» sobrescribe los datos |

| Puerta de enlace y Seguridad (Claro) | Puerta de enlace y Seguridad (Oscuro) |
| :---: | :---: |
| ![Seguridad Claro](../doc/10-admin-tab-settings.png) | ![Seguridad Oscuro](../doc/12-admin-dark-mode.png) |
| Puerto, ruta del panel, código de acceso, proxy inverso y autorrecuperación | Tema oscuro sincronizado con la preferencia de DSH |

### Escritorio en contenedor y asistente de inicio de sesión

| Escritorio Chromium noVNC (`/vnc/`) | Asistente remoto de cuenta DeepSeek | Detección de sesión y máscara de privacidad |
| :---: | :---: | :---: |
| ![Escritorio noVNC](../doc/11-vnc-desktop.png) | ![Asistente de sesión](../doc/a3-remote-bottom-signin-popup.png) | ![Privacidad](../doc/a3-remote-signed-in.png) |
| Chromium real dentro del contenedor con soporte CJK y Emoji | Copia el enlace OAuth y pega la URL de retorno para iniciar sesión remotamente | Doble clic en el teléfono para ocultar/mostrar y soporte de alias |

<sub>El escritorio virtual y el navegador en contenedor solo están disponibles en Standard / Market / Full; Mini oculta estas entradas automáticamente.</sub>

---

<a id="env-vars"></a>

## Variables de entorno

| Variable | Por defecto | Descripción |
|---|---|---|
| `AUTH_TOKEN` | *(vacío)* | Código de acceso; vacío abre el asistente `/setup` en la primera visita, definido explícitamente sobrescribe la clave guardada |
| `PROXY_PORT` | `3080` | Puerto único de escucha externa (Web, Admin, VNC y `HEALTHCHECK` lo siguen automáticamente) |
| `ADMIN_PATH` | `/admin` | Ruta URL del Panel de Administración |
| `VNC_PATH` | `/vnc` | Ruta del escritorio virtual noVNC *(solo standard / market / full; devuelve 404 en mini)* |
| `DSH_HOME` | `/root` | Directorio raíz de ejecución (usar `/home/dsh` en despliegues sin root) |
| `PUID` / `PGID` | *(vacío)* | Opcional: al iniciar como root corrige propietarios de volúmenes y reduce privilegios con `setpriv` |
| `DSH_WORKSPACE` | `/workspace` | Directorio de espacio de trabajo por defecto de DSH |
| `NPM_REGISTRY` | `https://registry.npmmirror.com` | Registro npm / pnpm predeterminado (cambiable en línea desde el panel y persistente) |
| `TRUST_PROXY` | `0` | Definir en `1` detrás de un proxy inverso de confianza (la variable explícita prevalece sobre el ajuste guardado) |
| `PUBLIC_HOST` | *(vacío)* | Lista blanca de dominios públicos separados por comas para validación WebSocket |
| `DSH_DESKTOP_ENABLED` | `1` | Habilitar escritorio virtual en contenedor *(solo standard / market / full)* |
| `DSH_DESKTOP_WIDTH` / `HEIGHT` | `1920` / `1080` | Resolución del escritorio virtual (ajustable en vivo desde el panel) |
| `DSH_SNAPSHOT_TIMEOUT_MS` | `1800000` | Tiempo máximo para crear/verificar/restaurar instantáneas en ms (por defecto 30 min) |
| `DSH_BACKUP_THREADS` | *(auto ≤ 8)* | Hilos de compresión paralela `pigz` (por defecto núcleos disponibles hasta 8; admite `1~64`) |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | *(vacío)* | Proxy de red saliente (añade automáticamente `127.0.0.1,localhost,::1` a `NO_PROXY`) |

Consulta la plantilla completa en [`.env.example`](../.env.example).

---

<a id="advanced"></a>

## Despliegue avanzado

### Despliegue sin root (`PUID`/`PGID` y `1001:1001`)

**Modo A: Ajuste automático con `PUID` / `PGID` y reducción de privilegios** (recomendado para migrar volúmenes existentes)

Sin `chown` manual: el script de entrada ajusta los propietarios de los volúmenes y ejecuta todos los servicios bajo el UID/GID indicado mediante `setpriv`:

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

**Modo B: Arranque no-root puro** (`user: "1001:1001"`)

Prepara primero los permisos en el host:

```bash
mkdir -p ./data/dsh ./data/snapshots ./data/browser ./data/npm ./data/pnpm-cache ./workspace
chown -R 1001:1001 ./data ./workspace
```

Y habilítalo en `docker-compose.yml`:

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
> Si tras actualizar un archivo de configuración `0600` no puede ser leído por el usuario no-root debido a discrepancia de propietario, la puerta de enlace mostrará una **página de bloqueo seguro `503`** con la ruta exacta y el comando de reparación, sin volver al asistente `/setup`.

### Inicio de sesión en cuenta DeepSeek (acceso remoto / proxy inverso)

El flujo OAuth de DeepSeek solo acepta redirecciones a `localhost`. Esta suite incluye normalización de origen y el asistente «DSH Container Helper» con dos métodos de acceso remoto:

1. **Túnel local SSH (automático)**: Ejecuta `ssh -L 3080:127.0.0.1:3080 <usuario>@<IP_SERVIDOR>` e inicia sesión desde `http://localhost:3080/` para recibir el retorno OAuth automáticamente.
2. **Ventana integrada / página manual de callback**: Haz clic en «Sign in» en el menú inferior izquierdo (o abre `http://<IP_SERVIDOR>:3080/account/callback`), autoriza en el navegador y pega la URL completa `http://localhost:<puerto>/oauth/callback?code=...&state=...` sin modificar el host.

### Hosts ARM64

La variante `mini` (`:latest-mini` / `:1.0.4-mini`) ofrece manifiesto multi-arquitectura `linux/amd64` + `linux/arm64`, ideal para Apple Silicon, Raspberry Pi, RK3588 y servidores ARM64:

```bash
docker image inspect ghcr.io/misaka-link/deepseek-harness-docker:latest-mini -f '{{.Architecture}}'
docker run --rm ghcr.io/misaka-link/deepseek-harness-docker:latest-mini node -p process.arch
```

> Al compilar localmente la imagen en hardware ARM64 físico, se recomienda disponer de al menos 3 GB de memoria libre.

---

<a id="changelog"></a>

## Registro de cambios (últimas 3 versiones)

### v1.0.4

- **Núcleo DSH integrado actualizado a `@deepseek-ai/dsh@0.3.0-rc.1`**: Sincronizado el hash de integridad, añadida la matriz `compatibilityV2` (techo `<0.4.0-0`) congelando los bloques heredados para contenedores previos, y adaptado el parche `auth-bypass` para `TokenLoginPeers` / `Device Hub` sin conflictos multidispositivo.
- **Interruptores de un clic para paquetes oficiales opcionales y ocultos**: Nueva categoría **Oficiales** en 8 idiomas para activar o desactivar los 18 paquetes opcionales de Linux Web, incluidos los ocultos por defecto en DSH (**LiveShare**, **SSH Exec Host**, **Worktree Tool**, **Session Search** y **Ralph**).
- **Relé y paso directo OAuth para conectores MCP**: `/account/callback` ahora admite `/mcp/oauth/callback/<sha256>` (Notion / Linear) y se añade el interruptor en 8 idiomas `mcpOauthCallbackPublic` (`MCP_OAUTH_CALLBACK_PUBLIC`, desactivado por defecto).
- **Refuerzo de subidas masivas, migración de volúmenes e instantáneas**: Renovación dinámica del tiempo de espera durante subidas en streaming de hasta 5 GiB, renovación de cookie en WebSocket `401`, migración automática `dsh-client-ui-environment` -> `dsh-client-ui-exec-host`, limpieza de paquetes retirados en `0.3.0` y reubicación de marcadores SQLite al restaurar entre distintos `DSH_HOME`.

### v1.0.3

- **Núcleo DSH integrado actualizado a `@deepseek-ai/dsh@0.2.3-alpha.4`**: Se sincronizaron el hash de integridad, la matriz de compatibilidad (límite superior `<=0.2.3-alpha.4`, mínimo `0.2.3-alpha.2`) y la versión de respaldo del asistente integrado.
- **Corrección de desajuste de `Host` en el inicio de sesión y callback OAuth de DeepSeek (PR #25)**: Se añade el interruptor `oauthCallbackPublic` (`OAUTH_CALLBACK_PUBLIC`, desactivado por defecto para pegado manual) y se reenvía el `Host` loopback normalizado con validación estricta `302`, se preservan puertos explícitos en HTTP `:80` / HTTPS local y se desempaqueta el flujo de estado de cuenta `0.2.3+`.
- **Documentación README en 8 idiomas con puerta de sincronización**: Se añadieron guías completas en `i18n/` (`en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) con verificación automática de versiones, etiquetas y enlaces.

### v1.0.2

- **Núcleo DSH integrado actualizado a `@deepseek-ai/dsh@0.2.3-alpha.3`**: Sincronizado el hash de integridad y la matriz de compatibilidad (`<=0.2.3-alpha.3`, base mínima `0.2.3-alpha.2`); las variantes `standard` / `market` / `full` soportan de serie el motor nativo LibreOffice en Linux, voz/TTS y gestión de conectores.
- **Desactivado por defecto el aviso de restauración tras cierre inesperado en Chromium**: Inyecta `--hide-crash-restore-bubble`, limpia bloqueos `Singleton*` inactivos y restablece atómicamente las marcas de salida anormal del perfil persistente.
- **Recorte de binarios nativos de LibreOffice en `mini`**: Elimina automáticamente los binarios `libreoffice-kit-linux-{x64,arm64}-glibc` durante la compilación de `mini`, reduciendo el tamaño descomprimido a `~1.87 GB`.
- **Limpieza de paquetes retirados y refuerzo de metadatos de versión**: Añadida limpieza automática de paquetes retirados en `0.2.3-alpha.3` y corregida la falsa alerta de «no adaptado» ante respuestas `version.json` remotas desactualizadas.

El historial completo se mantiene en [CHANGELOG.md](../CHANGELOG.md) (en chino); las versiones `0.x` están archivadas en la rama `low`.

---

## Agradecimientos

El diseño arquitectónico y la contenerización tomaron como referencia los siguientes proyectos de código abierto:

- [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- [runzhliu/deepseek-harness-docker](https://github.com/runzhliu/deepseek-harness-docker)
- [smanx/deepseek-harness-docker](https://github.com/smanx/deepseek-harness-docker)
