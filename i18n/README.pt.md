<div align="center">

# DeepSeek Harness Docker

[简体中文](../README.md) · [English](README.en.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · **Português** · [日本語](README.ja.md)

Suíte em contêiner pronta para uso do [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)<br>
Gateway seguro unificado · Painel Administrativo nativo · Área de trabalho virtual em contêiner · Snapshots de configuração — tudo com um único comando.

[![Suite](https://img.shields.io/badge/Suite-v1.0.4-111827?style=flat-square)](../CHANGELOG.md)
[![DSH Engine](https://img.shields.io/badge/DSH_Engine-%E2%89%A5_0.2.3--alpha.2-4D6BFE?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Debian](https://img.shields.io/badge/Debian-13_Trixie-A81D33?style=flat-square&logo=debian&logoColor=white)](https://www.debian.org/)
[![Arch](https://img.shields.io/badge/Arch-amd64_%C2%B7_arm64_(mini)-6B7280?style=flat-square)](#variants)
[![GHCR](https://img.shields.io/badge/GHCR-deepseek--harness--docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/misaka-link/deepseek-harness-docker/pkgs/container/deepseek-harness-docker)

Versão da suíte `1.0.4` ｜ Compatível com o núcleo oficial DSH `>= 0.2.3-alpha.2` (`0.3.0-rc.1` integrado)

**[Variantes de imagem](#variants)** · **[Início rápido](#quick-start)** · **[Capturas de tela](#screenshots)** · **[Variáveis de ambiente](#env-vars)** · **[Implantação avançada](#advanced)** · **[Histórico de alterações](#changelog)**

<sub>[Repo Oficial DSH](https://github.com/deepseek-ai/deepseek-harness) · [Releases Oficiais](https://github.com/deepseek-ai/deepseek-harness/releases) · [npm `@deepseek-ai/dsh`](https://www.npmjs.com/package/@deepseek-ai/dsh) · [Releases da Suíte](https://github.com/misaka-link/deepseek-harness-docker/releases)</sub>

</div>

<!-- legacy-archive-tags-start -->
> [!IMPORTANT]
> **Suporte a motores antigos (`<= 0.2.2`)**: A linha principal `1.0.0+` foca em `@deepseek-ai/dsh >= 0.2.3-alpha.2`, mantendo atualização transparente para volumes `0.x` existentes e snapshots históricos. Para continuar executando o DSH `<= 0.2.2`, alterne para a branch arquivada `low` ou baixe explicitamente `:v0.2.16` / `:v0.2.16-market` / `:v0.2.16-mini`.
<!-- legacy-archive-tags-end -->

## Recursos principais

| | |
|---|---|
| **Painel Web Admin alinhado ao DSH** | Padrão visual idêntico ao DSH oficial; 8 idiomas (`zh` / `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) e temas Claro / Escuro / Sistema / Seguir DSH sem piscar na carga inicial |
| **Troca de versão do núcleo a quente** | Alterne versões oficiais do núcleo DSH online com trava de versão mínima, snapshot prévio e rollback automático em caso de falha na inicialização |
| **Snapshots e backups** | Empacotamento assíncrono de snapshots `.dsh`, importação externa e restauração em dois modos (“Apenas configuração” ou “Restauração completa”) |
| **Área de trabalho virtual em contêiner** | Chromium + noVNC (`/vnc/`) integrados com o plugin `dsh-browser-desktop` para automação web e capturas de tela conduzidas por IA |
| **Gateway seguro** | Assistente inicial de senha forte, política de confiança de proxy reverso, validação de mesma origem WebSocket e bloqueio fail-closed `503` se a configuração estiver ilegível |
| **Execução sem root** | Ajuste automático de permissões via `PUID` / `PGID` com redução de privilégios `setpriv`, ou inicialização não-root pura com `user: "1001:1001"` |
| **Atualização suave** | Volumes `0.1.x` / `0.2.x` existentes são montados diretamente preservando sessões, mapeamentos de caminhos e restauração de snapshots antigos |

---

<a id="variants"></a>

## Variantes de imagem

As quatro variantes compartilham exatamente o mesmo núcleo DSH, gateway seguro, mecanismo de snapshots e painel administrativo — mudando apenas as ferramentas adicionais e o ambiente gráfico.

| | **Standard** | **Market** | **Full** | **Mini** |
|---|:---:|:---:|:---:|:---:|
| **Tag da imagem** | **`:latest`** | **`:latest-market`** | **`:latest-full`** | **`:latest-mini`** |
| **Perfil** | Uso diário · Recomendada | Pronta para uso · Recomendada | Dev full-stack nativo | VPS leves / hosts ARM |
| **Imagem base** | `trixie-slim` | `trixie-slim` | `trixie` (completa) | `trixie-slim` (enxuta) |
| **Tamanho descompactado** | **`~3.85 GB`** | **`~3.87 GB`** | **`~5.41 GB`** | **`~1.87 GB`** |
| **Núcleo DSH · Gateway · Snapshots · Painel 8 idiomas** | ✅ | ✅ | ✅ | ✅ |
| **Área de trabalho Chromium + noVNC** | ✅ | ✅ | ✅ | — |
| **GitHub CLI (`gh`)** | ✅ | ✅ | ✅ | — |
| **Loja de plugins pré-instalada** (`dshmarket` + Thinking Effort) | — | ✅ | ✅ | — |
| **Compiladores C/C++** (`gcc` / `g++` / `make`) | — | — | ✅ | — |
| **SDK oficial Golang** | — | — | ✅ | — |
| **Arquiteturas** | `amd64` | `amd64` | `amd64` | `amd64` + `arm64` |

> **Como escolher**: Use `:latest` no dia a dia; `:latest-market` para ter a loja de plugins pronta de fábrica; `:latest-full` para compilar módulos nativos C/C++ ou desenvolver em Go; `:latest-mini` para Raspberry Pi, Apple Silicon ou VPS com pouca memória.

- **Plugins pré-instalados (Market / Full)**: `dshmarket` e `@hytime/dsh-thinking-effort` são registrados com faixas semver padrão do npm, permitindo atualização online em um clique pelo `dshmarket` ou pelo gerenciador nativo do DSH e mantendo a versão após reiniciar.
- **Escopo enxuto da Mini**: Remove fisicamente Chromium / noVNC, Golang e `gh` (`/vnc` retorna 404, APIs de área de trabalho retornam 403 e o painel oculta automaticamente os atalhos correspondentes); o navegador lateral do cliente permanece intacto.

<details>
<summary><b>Convenção de tags</b>: Tags flutuantes, versões fixadas e apelidos</summary>

<br>

Registro: `ghcr.io/misaka-link/deepseek-harness-docker`. Cada build publica tags flutuantes, tags fixadas na versão da suíte e tags fixadas na versão do núcleo DSH embutido.

| Variante | Tag flutuante | Versão da suíte fixada | Versão DSH fixada | Apelidos | Arquiteturas |
|---|---|---|---|---|---|
| Standard | `:latest` | `:1.0.4` · `:v1.0.4` | `:0.3.0-rc.1` · `:dsh-0.3.0-rc.1` | `:standard` · `:latest-standard` | `linux/amd64` |
| Market | `:latest-market` | `:1.0.4-market` · `:v1.0.4-market` | `:0.3.0-rc.1-market` · `:dsh-0.3.0-rc.1-market` | `:market` | `linux/amd64` |
| Full | `:latest-full` | `:1.0.4-full` · `:v1.0.4-full` | `:0.3.0-rc.1-full` · `:dsh-0.3.0-rc.1-full` | `:full` | `linux/amd64` |
| Mini | `:latest-mini` | `:1.0.4-mini` · `:v1.0.4-mini` | `:0.3.0-rc.1-mini` · `:dsh-0.3.0-rc.1-mini` | `:mini` | `linux/amd64` · `linux/arm64` |

Imagens base: Standard / Market / Mini usam `node:24.22.3-trixie-slim`; Full usa `node:24.22.3-trixie`.

</details>

---

<a id="quick-start"></a>

## Início rápido

> [!TIP]
> Deixe `AUTH_TOKEN` em branco para abrir automaticamente o assistente `/setup` no primeiro acesso e criar uma senha forte (persistida com permissão `0600`, rejeitando senhas fracas como `admin` ou `123456`), ou defina diretamente via `-e AUTH_TOKEN="<senha-forte>"`.

### Opção 1: `docker run`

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

<sub>Fixar versão: `:1.0.4` ou `:0.3.0-rc.1`</sub>

<details>
<summary><b>Market</b> (<code>:latest-market</code>) · Pré-instalada com <code>dshmarket</code> e plugin de esforço de raciocínio</summary>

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

<sub>Fixar versão: `:1.0.4-market` ou `:0.3.0-rc.1-market`</sub>

</details>

<details>
<summary><b>Full</b> (<code>:latest-full</code>) · Compiladores C/C++ + SDK Golang + plugins pré-instalados</summary>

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

<sub>Fixar versão: `:1.0.4-full` ou `:0.3.0-rc.1-full`</sub>

</details>

<details>
<summary><b>Mini</b> (<code>:latest-mini</code>) · Multi-arquitetura amd64 / arm64</summary>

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

<sub>A imagem Mini não inclui Chromium — **não é necessário montar `./data/browser`**. Fixar versão: `:1.0.4-mini` ou `:0.3.0-rc.1-mini`</sub>

</details>

### Opção 2: `docker compose`

Quatro arquivos Compose estão disponíveis na raiz do repositório:

| Arquivo Compose | Variante |
|---|---|
| [`docker-compose.yml`](../docker-compose.yml) | Standard `:latest` |
| [`docker-compose.market.yml`](../docker-compose.market.yml) | Market `:latest-market` |
| [`docker-compose.full.yml`](../docker-compose.full.yml) | Full `:latest-full` |
| [`docker-compose.mini.yml`](../docker-compose.mini.yml) | Mini `:latest-mini` |

```bash
# 1. Copie o modelo de variáveis (opcional: deixe AUTH_TOKEN vazio para usar o assistente inicial ou defina uma senha forte)
cp .env.example .env

# 2. Suba a variante desejada
docker compose up -d
# Ou: docker compose -f docker-compose.market.yml up -d
# Ou: docker compose -f docker-compose.full.yml up -d
# Ou: docker compose -f docker-compose.mini.yml up -d
```

### Endereços de acesso

| Entrada | Endereço | Descrição |
|---|---|---|
| Espaço de trabalho DSH Web | `http://<IP_DO_HOST>:3080/` | Interface web oficial do DSH |
| Painel Administrativo | `http://<IP_DO_HOST>:3080/admin/` | Núcleo, plugins, área de trabalho, snapshots e segurança do gateway |
| Configuração inicial de senha | `http://<IP_DO_HOST>:3080/setup` | Redirecionamento automático quando `AUTH_TOKEN` não está definido |
| Área de trabalho Chromium (noVNC) | `http://<IP_DO_HOST>:3080/vnc/` | Apenas Standard / Market / Full |

---

<a id="screenshots"></a>

## Capturas de tela

### Espaço de trabalho e verificação de acesso

| Verificação de acesso e assistente inicial | Espaço de trabalho oficial DSH Web (`0.3.0-rc.1`) |
| :---: | :---: |
| ![Verificação de acesso](../doc/01-login-auth.png) | ![Espaço DSH Web](../doc/02-dsh-web.png) |
| Abre o assistente `/setup` quando nenhuma senha está configurada (8 idiomas e modo escuro) | Compressão nativa em streaming e atualização automática para `wss://` em HTTPS |

### Painel Administrativo alinhado ao DSH

| Núcleo DSH | Central de versões e atualizações |
| :---: | :---: |
| ![Núcleo DSH](../doc/06-admin-tab-dsh.png) | ![Central de versões](../doc/remote-test-version-hub.png) |
| Status de execução, porta / PID, troca de versão do núcleo e registro npm | Status duplo suíte/núcleo, matriz de compatibilidade e destaques |

| Extensões e Plugins | Navegador e Área de Trabalho |
| :---: | :---: |
| ![Extensões e Plugins](../doc/07-admin-tab-plugins.png) | ![Navegador e Área de Trabalho](../doc/08-admin-tab-desktop.png) |
| Gestão categorizada de plugins do sistema, integrados e da comunidade | Resolução 1080p / 2K, depuração remota CDP 9222, suspensão por inatividade e chave geral |

| Snapshots e Backups | Confirmação do escopo de restauração |
| :---: | :---: |
| ![Snapshots e Backups](../doc/09-admin-tab-snapshots.png) | ![Confirmação de restauração](../doc/remote-test-confirm-modal.png) |
| Empacotamento assíncrono de arquivos `.dsh` com importação externa e download | “Apenas configuração” mantém sessões ativas; “Restauração completa” substitui os dados |

| Gateway e Segurança (Claro) | Gateway e Segurança (Escuro) |
| :---: | :---: |
| ![Gateway Claro](../doc/10-admin-tab-settings.png) | ![Gateway Escuro](../doc/12-admin-dark-mode.png) |
| Porta, caminho admin, senha de acesso, confiança de proxy reverso e autorrecuperação | Tema escuro sincronizado com a preferência do DSH |

### Área de trabalho em contêiner e assistente de login remoto

| Área de trabalho Chromium noVNC (`/vnc/`) | Assistente remoto de login DeepSeek | Detecção de sessão e máscara de privacidade |
| :---: | :---: | :---: |
| ![Área de trabalho noVNC](../doc/11-vnc-desktop.png) | ![Assistente de login](../doc/a3-remote-bottom-signin-popup.png) | ![Privacidade](../doc/a3-remote-signed-in.png) |
| Chromium real dentro do contêiner com renderização CJK e Emoji | Copie o link OAuth e cole a URL de callback para concluir o login remoto | Clique duplo no telefone para ocultar/exibir e suporte a apelido personalizado |

<sub>A área de trabalho virtual e o navegador em contêiner estão disponíveis apenas nas imagens Standard / Market / Full; a Mini oculta essas opções automaticamente.</sub>

---

<a id="env-vars"></a>

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `AUTH_TOKEN` | *(vazio)* | Senha de acesso; vazia abre `/setup` no primeiro acesso, preenchida sobrescreve a senha persistida |
| `PROXY_PORT` | `3080` | Porta única de escuta externa (Web, Admin, VNC e `HEALTHCHECK` acompanham automaticamente) |
| `ADMIN_PATH` | `/admin` | Caminho URL do Painel Administrativo |
| `VNC_PATH` | `/vnc` | Caminho da área de trabalho virtual noVNC *(apenas standard / market / full; retorna 404 na mini)* |
| `DSH_HOME` | `/root` | Diretório raiz de execução (em modo não-root recomenda-se `/home/dsh`) |
| `PUID` / `PGID` | *(vazio)* | Opcional: ao iniciar como root corrige permissões dos volumes e reduz privilégios via `setpriv` |
| `DSH_WORKSPACE` | `/workspace` | Diretório padrão de projetos do DSH |
| `NPM_REGISTRY` | `https://registry.npmmirror.com` | Registro npm / pnpm padrão (alterável online pelo painel com persistência) |
| `TRUST_PROXY` | `0` | Defina como `1` atrás de um proxy reverso confiável (variável explícita tem precedência sobre config salva) |
| `PUBLIC_HOST` | *(vazio)* | Lista branca de domínios públicos separados por vírgula para validação de origem WebSocket |
| `DSH_DESKTOP_ENABLED` | `1` | Ativar área de trabalho virtual em contêiner *(apenas standard / market / full)* |
| `DSH_DESKTOP_WIDTH` / `HEIGHT` | `1920` / `1080` | Resolução da área de trabalho virtual (ajustável em tempo real pelo painel) |
| `DSH_SNAPSHOT_TIMEOUT_MS` | `1800000` | Tempo limite para criar/verificar/restaurar snapshots em ms (padrão 30 min) |
| `DSH_BACKUP_THREADS` | *(auto ≤ 8)* | Threads de compressão paralela `pigz` (padrão núcleos disponíveis até 8; aceita `1~64`) |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | *(vazio)* | Proxy de rede de saída (adiciona automaticamente `127.0.0.1,localhost,::1` a `NO_PROXY`) |

Consulte o modelo completo em [`.env.example`](../.env.example).

---

<a id="advanced"></a>

## Implantação avançada

### Implantação sem root (`PUID`/`PGID` e `1001:1001`)

**Modo A: Ajuste automático via `PUID` / `PGID` e redução de privilégios** (recomendado ao migrar volumes existentes)

Dispensa `chown` manual: o script de entrada ajusta os proprietários dos volumes montados e inicia todos os processos sob o UID/GID informado via `setpriv`:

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

**Modo B: Inicialização não-root pura** (`user: "1001:1001"`)

Ajuste antes as permissões no host:

```bash
mkdir -p ./data/dsh ./data/snapshots ./data/browser ./data/npm ./data/pnpm-cache ./workspace
chown -R 1001:1001 ./data ./workspace
```

E habilite no `docker-compose.yml`:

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
> Se após uma atualização um arquivo `0600` existente não puder ser lido pelo usuário não-root devido a divergência de proprietário, o gateway exibirá uma **página de bloqueio seguro `503`** indicando o arquivo exato e o comando de correção, sem voltar ao assistente `/setup`.

### Login na conta DeepSeek (acesso remoto / proxy reverso)

O OAuth da plataforma DeepSeek aceita apenas URLs de retorno `localhost`. A normalização integrada de origem e o popup “DSH Container Helper” oferecem duas formas de login remoto:

1. **Túnel local SSH (totalmente automático)**: Execute `ssh -L 3080:127.0.0.1:3080 <usuario>@<IP_SERVIDOR>` e inicie o login por `http://localhost:3080/` para receber o callback automaticamente na máquina local.
2. **Popup integrado / página manual de callback**: Clique em “Sign in” no menu inferior esquerdo (ou acesse `http://<IP_SERVIDOR>:3080/account/callback`), conclua a autorização pelo link e cole a URL completa `http://localhost:<porta>/oauth/callback?code=...&state=...` exibida na barra de endereços sem editar o host.

### Hosts ARM64

Apenas a variante `mini` (`:latest-mini` / `:1.0.4-mini`) fornece manifesto multi-arquitetura `linux/amd64` + `linux/arm64`, ideal para Apple Silicon, Raspberry Pi, RK3588 e servidores ARM64:

```bash
docker image inspect ghcr.io/misaka-link/deepseek-harness-docker:latest-mini -f '{{.Architecture}}'
docker run --rm ghcr.io/misaka-link/deepseek-harness-docker:latest-mini node -p process.arch
```

> Ao compilar a imagem localmente em hardware ARM64 físico, reserve pelo menos 3 GB de memória livre para a compilação de módulos nativos.

---

<a id="changelog"></a>

## Histórico de alterações (últimas 3 versões)

### v1.0.4

- **Núcleo DSH integrado atualizado para `@deepseek-ai/dsh@0.3.0-rc.1`**: Hash de integridade sincronizado, matriz `compatibilityV2` (`<0.4.0-0`) introduzida mantendo os blocos legados congelados, e patch `auth-bypass` adaptado para `TokenLoginPeers` / `Device Hub` sem conflitos entre múltiplos navegadores.
- **Interruptores de um clique para pacotes oficiais opcionais e ocultos**: Nova categoria **Oficiais** em 8 idiomas para ativar/desativar os 18 pacotes opcionais compatíveis com Linux Web, incluindo recursos ocultos por padrão no DSH (**LiveShare**, **SSH Exec Host**, **Worktree Tool**, **Session Search** e **Ralph**).
- **Relay e passagem direta OAuth para conectores MCP**: `/account/callback` agora aceita `/mcp/oauth/callback/<sha256>` (Notion / Linear), com nova chave em 8 idiomas `mcpOauthCallbackPublic` (`MCP_OAUTH_CALLBACK_PUBLIC`, desativada por padrão).
- **Reforço de uploads grandes, migração de volumes e snapshots**: Renovação dinâmica de timeout durante uploads em streaming de até 5 GiB, renovação de cookie em WebSocket `401`, migração automática `dsh-client-ui-environment` -> `dsh-client-ui-exec-host`, limpeza de pacotes descontinuados na `0.3.0` e realocação de marcadores SQLite ao restaurar entre diferentes `DSH_HOME`.

### v1.0.3

- **Núcleo DSH integrado atualizado para `@deepseek-ai/dsh@0.2.3-alpha.4`**: Sincronizados o hash de integridade, a matriz de compatibilidade (limite superior `<=0.2.3-alpha.4`, mínimo `0.2.3-alpha.2`) e a versão de fallback do assistente integrado.
- **Corrigido o alinhamento de `Host` no login e callback OAuth da conta DeepSeek (PR #25)**: Adicionada chave `oauthCallbackPublic` (`OAUTH_CALLBACK_PUBLIC`, desativada por padrão para colagem manual) e encaminhamento do `Host` loopback normalizado com validação estrita `302`, preservação de portas explícitas em HTTP `:80` / HTTPS local e desempacotamento do stream de status `0.2.3+`.
- **Documentação README em 8 idiomas com verificação de sincronização**: Guias completos adicionados em `i18n/` (`en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`) com validação automática de versões, tags e links.

### v1.0.2

- **Núcleo DSH integrado atualizado para `@deepseek-ai/dsh@0.2.3-alpha.3`**: Sincronizados o hash de integridade e a matriz de compatibilidade (`<=0.2.3-alpha.3`, base mínima `0.2.3-alpha.2`); as variantes `standard` / `market` / `full` trazem suporte nativo ao motor de documentos LibreOffice no Linux, reconhecimento/síntese de voz (TTS) e página de conectores.
- **Balão de restauração pós-travamento do Chromium desativado por padrão**: Injeta `--hide-crash-restore-bubble`, remove travas `Singleton*` inativas ao iniciar/parar o navegador e redefine atomicamente sinalizadores de saída anormal do perfil persistente.
- **Corte dos binários nativos do LibreOffice na variante `mini`**: Remove automaticamente os binários `libreoffice-kit-linux-{x64,arm64}-glibc` durante o build da `mini`, reduzindo o tamanho descompactado para `~1.87 GB`.
- **Limpeza de pacotes descontinuados e reforço de metadados de versão**: Adicionada remoção automática dos pacotes aposentados na `0.2.3-alpha.3` e corrigido o falso alerta de “não adaptado” causado por `version.json` remoto antigo da mesma versão da suíte.

O histórico completo é mantido em [CHANGELOG.md](../CHANGELOG.md) (em chinês); versões `0.x` históricas estão arquivadas na branch `low`.

---

## Agradecimentos

A arquitetura e a conteinerização deste projeto tiveram como referência os seguintes projetos de código aberto:

- [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- [runzhliu/deepseek-harness-docker](https://github.com/runzhliu/deepseek-harness-docker)
- [smanx/deepseek-harness-docker](https://github.com/smanx/deepseek-harness-docker)
