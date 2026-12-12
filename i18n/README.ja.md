<div align="center">

# DeepSeek Harness Docker

[简体中文](../README.md) · [English](README.en.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Português](README.pt.md) · **日本語**

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) をすぐ使えるオールインワン Docker スイート<br>
統合セキュアゲートウェイ · DSH 統一デザイン管理コンソール · コンテナ仮想デスクトップ · 設定スナップショットをワンコマンドで起動。

[![Suite](https://img.shields.io/badge/Suite-v1.0.4-111827?style=flat-square)](../CHANGELOG.md)
[![DSH Engine](https://img.shields.io/badge/DSH_Engine-%E2%89%A5_0.2.3--alpha.2-4D6BFE?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24.22.3-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Debian](https://img.shields.io/badge/Debian-13_Trixie-A81D33?style=flat-square&logo=debian&logoColor=white)](https://www.debian.org/)
[![Arch](https://img.shields.io/badge/Arch-amd64_%C2%B7_arm64_(mini)-6B7280?style=flat-square)](#variants)
[![GHCR](https://img.shields.io/badge/GHCR-deepseek--harness--docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/misaka-link/deepseek-harness-docker/pkgs/container/deepseek-harness-docker)

スイートバージョン `1.0.4` ｜ 公式 DSH コア `>= 0.2.3-alpha.2` 対応（同梱 `0.3.0-rc.1`）

**[イメージ比較](#variants)** · **[クイックスタート](#quick-start)** · **[画面プレビュー](#screenshots)** · **[環境変数](#env-vars)** · **[高度なデプロイ](#advanced)** · **[更新履歴](#changelog)**

<sub>[DSH 公式リポジトリ](https://github.com/deepseek-ai/deepseek-harness) · [公式 Releases](https://github.com/deepseek-ai/deepseek-harness/releases) · [npm `@deepseek-ai/dsh`](https://www.npmjs.com/package/@deepseek-ai/dsh) · [本スイート Releases](https://github.com/misaka-link/deepseek-harness-docker/releases)</sub>

</div>

<!-- legacy-archive-tags-start -->
> [!IMPORTANT]
> **旧エンジン（`<= 0.2.2`）に関する案内**：`1.0.0` 以降のメインラインは `@deepseek-ai/dsh >= 0.2.3-alpha.2` を対象としつつ、既存の `0.x` データボリュームおよび過去スナップショットとの互換性を維持しています。`<= 0.2.2` の旧エンジンを継続利用する場合は、`low` アーカイブブランチへ切り替えるか、`:v0.2.16` / `:v0.2.16-market` / `:v0.2.16-mini` イメージを明示的に指定してください。
<!-- legacy-archive-tags-end -->

## 主な機能

| | |
|---|---|
| **DSH 統一 Web 管理コンソール** | 公式 DSH と統一された UI デザイン。8 言語（`zh` / `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja`）とライト / ダーク / システム / DSH 設定連動テーマに対応し、初回描画のちらつきを防止 |
| **コアバージョンのライブ切替** | 公式 DSH コアをオンラインで切り替え可能。下限バージョン保護、切替前スナップショット、起動失敗時の自動ロールバックを搭載 |
| **スナップショットとバックアップ** | 非同期 `.dsh` スナップショット作成、外部インポート、「設定のみ復元 / 完全復元」の 2 モード復元に対応 |
| **コンテナ仮想デスクトップ** | Chromium + noVNC（`/vnc/`）を内蔵し、`dsh-browser-desktop` プラグインにより AI による Web 操作とスクリーンショット取得を実現 |
| **セキュアゲートウェイ** | 初期パスコード設定ウィザード、リバースプロキシ信頼ポリシー、WebSocket 同一オリジン検証、設定読み取り不能時の fail-closed `503` ロック機能 |
| **非 root 実行** | `PUID` / `PGID` による所有者自動修正＋`setpriv` 権限降格、または `user: "1001:1001"` での純粋な非 root 起動に対応 |
| **スムーズなアップグレード** | 既存の `0.1.x` / `0.2.x` ボリュームをそのままマウント可能。セッション、パスマッピング、過去スナップショットの復元互換性を維持 |

---

<a id="variants"></a>

## イメージ比較

4 つのバリアントはすべて同一の DSH コア、セキュアゲートウェイ、スナップショット機能、管理コンソールを共有しており、同梱ツールチェーンとデスクトップ環境の有無のみが異なります。

| | **Standard（標準版）** | **Market（ストア同梱版）** | **Full（フル装備版）** | **Mini（軽量版）** |
|---|:---:|:---:|:---:|:---:|
| **イメージタグ** | **`:latest`** | **`:latest-market`** | **`:latest-full`** | **`:latest-mini`** |
| **用途** | 日常利用 · 推奨 | すぐ使える · 推奨 | フルスタック開発 | 低スペック VPS / ARM |
| **ベースイメージ** | `trixie-slim` | `trixie-slim` | `trixie`（フル） | `trixie-slim`（軽量化） |
| **展開後サイズ** | **約 `3.85 GB`** | **約 `3.87 GB`** | **約 `5.41 GB`** | **約 `1.87 GB`** |
| **DSH コア · ゲートウェイ · スナップショット · 8 言語管理画面** | ✅ | ✅ | ✅ | ✅ |
| **Chromium + noVNC 仮想デスクトップ** | ✅ | ✅ | ✅ | — |
| **GitHub CLI (`gh`)** | ✅ | ✅ | ✅ | — |
| **プラグインマーケット同梱**（`dshmarket` + 思考強度） | — | ✅ | ✅ | — |
| **C/C++ ビルドツール**（`gcc` / `g++` / `make`） | — | — | ✅ | — |
| **公式 Golang SDK** | — | — | ✅ | — |
| **対応アーキテクチャ** | `amd64` | `amd64` | `amd64` | `amd64` + `arm64` |

> **選び方**：通常利用には `:latest`、コミュニティプラグインをすぐ使いたい場合は `:latest-market`、ネイティブモジュールのビルドや Go 開発には `:latest-full`、Raspberry Pi・Apple Silicon・低メモリ VPS には `:latest-mini` を選択してください。

- **Market / Full 同梱プラグイン**：`dshmarket` と `@hytime/dsh-thinking-effort` は標準 npm semver 範囲で登録されており、`dshmarket` または DSH 標準プラグイン管理からワンクリックでオンライン更新でき、再起動後も維持されます。
- **Mini の削減範囲**：Chromium / noVNC デスクトップ環境、Golang、`gh` を削除（`/vnc` は 404、デスクトップ API は 403 を返し、管理コンソールの該当メニューも自動非表示）。クライアントのサイドバーブラウザはそのまま利用できます。

<details>
<summary><b>タグ規則</b>：フローティングタグ、バージョン固定タグ、エイリアス</summary>

<br>

レジストリ：`ghcr.io/misaka-link/deepseek-harness-docker`。各ビルドでフローティングタグ、スイートバージョン固定タグ、同梱 DSH バージョン固定タグが公開されます。

| バリアント | フローティング | スイートバージョン固定 | 同梱 DSH バージョン固定 | エイリアス | アーキテクチャ |
|---|---|---|---|---|---|
| Standard | `:latest` | `:1.0.4` · `:v1.0.4` | `:0.3.0-rc.1` · `:dsh-0.3.0-rc.1` | `:standard` · `:latest-standard` | `linux/amd64` |
| Market | `:latest-market` | `:1.0.4-market` · `:v1.0.4-market` | `:0.3.0-rc.1-market` · `:dsh-0.3.0-rc.1-market` | `:market` | `linux/amd64` |
| Full | `:latest-full` | `:1.0.4-full` · `:v1.0.4-full` | `:0.3.0-rc.1-full` · `:dsh-0.3.0-rc.1-full` | `:full` | `linux/amd64` |
| Mini | `:latest-mini` | `:1.0.4-mini` · `:v1.0.4-mini` | `:0.3.0-rc.1-mini` · `:dsh-0.3.0-rc.1-mini` | `:mini` | `linux/amd64` · `linux/arm64` |

ベースイメージ：Standard / Market / Mini は `node:24.22.3-trixie-slim`、Full は `node:24.22.3-trixie`。

</details>

---

<a id="quick-start"></a>

## クイックスタート

> [!TIP]
> `AUTH_TOKEN` を空のまま起動すると、初回アクセス時に `/setup` パスコード初期化ウィザードが開きます（`0600` 権限で永続保存、`admin` や `123456` などの弱いパスコードを拒否）。`-e AUTH_TOKEN="<強固なパスコード>"` で直接指定することも可能です。

### 方法 1：`docker run`

**Standard（標準版）**（`:latest` / `:standard`）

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

<sub>バージョン固定：`:1.0.4` または `:0.3.0-rc.1`</sub>

<details>
<summary><b>Market（ストア同梱版）</b>（<code>:latest-market</code>）· <code>dshmarket</code> と思考強度プラグインをプリインストール</summary>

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

<sub>バージョン固定：`:1.0.4-market` または `:0.3.0-rc.1-market`</sub>

</details>

<details>
<summary><b>Full（フル装備版）</b>（<code>:latest-full</code>）· C/C++ ツールチェーン + Golang SDK + プラグイン同梱</summary>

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

<sub>バージョン固定：`:1.0.4-full` または `:0.3.0-rc.1-full`</sub>

</details>

<details>
<summary><b>Mini（軽量版）</b>（<code>:latest-mini</code>）· amd64 / arm64 マルチアーキテクチャ</summary>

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

<sub>Mini には Chromium が含まれないため、**`./data/browser` のマウントは不要**です。バージョン固定：`:1.0.4-mini` または `:0.3.0-rc.1-mini`</sub>

</details>

### 方法 2：`docker compose`

リポジトリ直下に 4 種類の Compose ファイルを用意しています：

| Compose ファイル | バリアント |
|---|---|
| [`docker-compose.yml`](../docker-compose.yml) | Standard `:latest` |
| [`docker-compose.market.yml`](../docker-compose.market.yml) | Market `:latest-market` |
| [`docker-compose.full.yml`](../docker-compose.full.yml) | Full `:latest-full` |
| [`docker-compose.mini.yml`](../docker-compose.mini.yml) | Mini `:latest-mini` |

```bash
# 1. 環境変数テンプレートをコピー（AUTH_TOKEN を空欄にして初回ウィザードを使うか、強固なパスコードを設定）
cp .env.example .env

# 2. 用途に合わせたバリアントを起動
docker compose up -d
# または: docker compose -f docker-compose.market.yml up -d
# または: docker compose -f docker-compose.full.yml up -d
# または: docker compose -f docker-compose.mini.yml up -d
```

### アクセス URL

| エントリ | URL | 説明 |
|---|---|---|
| DSH Web ワークスペース | `http://<ホストIP>:3080/` | 公式 DSH Web インターフェース |
| Web 管理コンソール | `http://<ホストIP>:3080/admin/` | コア管理、プラグイン、仮想デスクトップ、スナップショット、セキュリティ設定 |
| 初期パスコード設定 | `http://<ホストIP>:3080/setup` | `AUTH_TOKEN` 未設定時に自動リダイレクト |
| コンテナ Chromium デスクトップ | `http://<ホストIP>:3080/vnc/` | Standard / Market / Full のみ |

---

<a id="screenshots"></a>

## 画面プレビュー

### ワークスペースとアクセス認証

| アクセス認証・初期設定ウィザード | 公式 DSH Web ワークスペース（`0.3.0-rc.1`） |
| :---: | :---: |
| ![アクセス認証](../doc/01-login-auth.png) | ![DSH Web ワークスペース](../doc/02-dsh-web.png) |
| パスコード未設定時は `/setup` ウィザードを表示（8 言語・ダークモード対応） | ネイティブ圧縮ストリーミング透過、HTTPS 環境では自動で `wss://` へ昇格 |

### DSH 統一デザイン管理コンソール

| DSH コア管理 | バージョンと更新センター |
| :---: | :---: |
| ![DSH コア管理](../doc/06-admin-tab-dsh.png) | ![バージョンと更新センター](../doc/remote-test-version-hub.png) |
| 稼働状態、ポート / PID、コアバージョンのライブ切替、npm レジストリ設定 | スイート / コアのバージョン状態、互換マトリクス、更新ハイライト |

| 拡張機能とプラグイン | ブラウザと仮想デスクトップ |
| :---: | :---: |
| ![拡張機能とプラグイン](../doc/07-admin-tab-plugins.png) | ![ブラウザと仮想デスクトップ](../doc/08-admin-tab-desktop.png) |
| システム・内蔵・コミュニティ拡張の分類管理、ワンクリック有効化・削除・再導入 | 1080p / 2K 解像度切替、CDP 9222 リモートデバッグ、アイドルスリープ、マスタースイッチ |

| スナップショットとバックアップ | 復元範囲の確認ダイアログ |
| :---: | :---: |
| ![スナップショットとバックアップ](../doc/09-admin-tab-snapshots.png) | ![復元範囲の確認](../doc/remote-test-confirm-modal.png) |
| 非同期 `.dsh` スナップショット作成、外部インポートとダウンロードに対応 | 「設定のみ復元」は現行セッションを保持、「完全復元」は全データを上書き |

| ゲートウェイとセキュリティ（ライト） | ゲートウェイとセキュリティ（ダーク） |
| :---: | :---: |
| ![ゲートウェイ ライト](../doc/10-admin-tab-settings.png) | ![ゲートウェイ ダーク](../doc/12-admin-dark-mode.png) |
| ポート、管理パス、アクセスコード、リバースプロキシ信頼設定、クラッシュ自動復旧 | DSH 本体のテーマ設定と連動するダークモード |

### コンテナデスクトップとリモートログイン支援

| コンテナ Chromium noVNC デスクトップ（`/vnc/`） | DeepSeek リモートログイン支援 | ログイン状態検出とプライバシー保護 |
| :---: | :---: | :---: |
| ![noVNC デスクトップ](../doc/11-vnc-desktop.png) | ![リモートログイン支援](../doc/a3-remote-bottom-signin-popup.png) | ![プライバシーマスク](../doc/a3-remote-signed-in.png) |
| コンテナ内 Chromium、日中英フォントと絵文字描画に対応 | ログイン URL のコピーとコールバック URL 貼り付けでリモート認証完了 | 電話番号のダブルクリックでぼかし切替、カスタム表示名に対応 |

<sub>仮想デスクトップとコンテナブラウザは Standard / Market / Full のみ提供され、Mini では該当項目が自動的に非表示になります。</sub>

---

<a id="env-vars"></a>

## 環境変数

| 変数名 | デフォルト値 | 説明 |
|---|---|---|
| `AUTH_TOKEN` | *(空)* | アクセスコード。空の場合は初回アクセス時に `/setup` ウィザードを起動、明示指定時は永続化済みパスコードを上書き |
| `PROXY_PORT` | `3080` | 外部公開ポート（Web・管理画面・VNC・`HEALTHCHECK` が自動追従） |
| `ADMIN_PATH` | `/admin` | Web 管理コンソールのパス |
| `VNC_PATH` | `/vnc` | noVNC 仮想デスクトップのパス *(standard / market / full のみ有効、mini では 404)* |
| `DSH_HOME` | `/root` | 実行ホームディレクトリ（非 root 運用時は `/home/dsh` を推奨） |
| `PUID` / `PGID` | *(空)* | 任意：root 起動時にボリューム所有者を自動修正し、`setpriv` で指定 UID/GID に降格 |
| `DSH_WORKSPACE` | `/workspace` | DSH デフォルトのワークスペースディレクトリ |
| `NPM_REGISTRY` | `https://registry.npmmirror.com` | デフォルトの npm / pnpm レジストリ（管理画面からオンライン切替・永続化が可能） |
| `TRUST_PROXY` | `0` | 信頼できるリバースプロキシ配下では `1` に設定（環境変数が永続化設定より優先） |
| `PUBLIC_HOST` | *(空)* | 許可する公開ホスト名のホワイトリスト（カンマ区切り、WebSocket オリジン検証用） |
| `DSH_DESKTOP_ENABLED` | `1` | コンテナ仮想デスクトップの有効化 *(standard / market / full のみ)* |
| `DSH_DESKTOP_WIDTH` / `HEIGHT` | `1920` / `1080` | 仮想デスクトップ解像度（管理画面から動的に変更可能） |
| `DSH_SNAPSHOT_TIMEOUT_MS` | `1800000` | スナップショット作成・検証・復元のタイムアウト（ミリ秒、デフォルト 30 分） |
| `DSH_BACKUP_THREADS` | *(自動 ≤ 8)* | `pigz` 並列圧縮スレッド数（デフォルトは利用可能コア数かつ上限 8、`1~64` 指定可） |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | *(空)* | 外部通信プロキシ（有効時は `NO_PROXY` に `127.0.0.1,localhost,::1` を自動追加） |

完全なテンプレートは [`.env.example`](../.env.example) を参照してください。

---

<a id="advanced"></a>

## 高度なデプロイ

### 非 root デプロイ（`PUID`/`PGID` と `1001:1001`）

**方式 A：`PUID` / `PGID` による自動所有者修正と権限降格**（既存ボリュームからの移行に推奨）

手動での `chown` は不要です。エントリポイントがマウントボリュームの所有者を調整した後、`setpriv` で指定 UID/GID に降格して全プロセスを起動します：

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

**方式 B：純粋な非 root 直接起動**（`user: "1001:1001"`）

事前にホスト側でディレクトリの所有者を設定します：

```bash
mkdir -p ./data/dsh ./data/snapshots ./data/browser ./data/npm ./data/pnpm-cache ./workspace
chown -R 1001:1001 ./data ./workspace
```

続いて `docker-compose.yml` に設定します：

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
> アップグレード時に既存 `0600` 設定ファイルの所有者不一致で非 root ユーザーが読み取れない場合、初期化ウィザードには戻らず **`503` セキュリティロック画面**を表示し、対象ファイルと修復コマンドを案内します。

### DeepSeek アカウントログイン（リモート / リバースプロキシ経由）

DeepSeek プラットフォームの OAuth は `localhost` コールバックのみを受け付けます。本スイートはコールバック origin 正規化パッチと「DSH コンテナヘルパー」を内蔵しており、2 通りのリモートログインに対応しています：

1. **SSH ローカルトンネル（全自動）**：`ssh -L 3080:127.0.0.1:3080 <user>@<サーバーIP>` を実行し、`http://localhost:3080/` からログインを開始するとコールバックが自動で完了します。
2. **内蔵ポップアップ / 手動コールバックページ**：左下のアカウントメニュー「Sign in」（または `http://<サーバーIP>:3080/account/callback`）から認証リンクを開き、認可後にブラウザのアドレス欄に表示される `http://localhost:<ポート>/oauth/callback?code=...&state=...` をそのまま貼り付けて送信します。

### ARM64 ホスト

`mini` バリアント（`:latest-mini` / `:1.0.4-mini`）のみ `linux/amd64` + `linux/arm64` マルチアーキテクチャ Manifest を提供しており、Apple Silicon、Raspberry Pi、RK3588 などの ARM64 環境でそのまま動作します：

```bash
docker image inspect ghcr.io/misaka-link/deepseek-harness-docker:latest-mini -f '{{.Architecture}}'
docker run --rm ghcr.io/misaka-link/deepseek-harness-docker:latest-mini node -p process.arch
```

> ARM64 実機上でローカルビルドする場合は、ネイティブモジュールのコンパイル用に 3 GB 以上の空きメモリを確保してください。

---

<a id="changelog"></a>

## 更新履歴（直近 3 バージョン）

### v1.0.4

- **同梱 DSH コアを `@deepseek-ai/dsh@0.3.0-rc.1` に更新**：サプライチェーンハッシュを更新し、旧コンテナ保護のため旧互換ブロックを凍結したまま `compatibilityV2`（上限 `<0.4.0-0`）を導入。新設の `TokenLoginPeers` / `Device Hub` 向けに `auth-bypass` を対応させ、複数ブラウザ間のデバイス競合を防止しつつ `0.2.3+` とのオンライン切替互換を維持。
- **公式オプションおよび標準非表示拡張のワンクリックスイッチを追加**：「拡張とプラグイン」に 8 言語対応の **公式オプション** カテゴリを追加し、DSH 標準画面では非表示の **LiveShare**、**SSH 実行ホスト (`exec-host`)**、**Worktree ツール**、**履歴セッション検索**、**Ralph** を含む全 18 種の公式オプション拡張を直接切り替え可能に。
- **MCP コネクタ OAuth コールバック中継と未認証転送スイッチを追加**：`/account/callback` の手動貼り付け中継が `/mcp/oauth/callback/<sha256>`（Notion / Linear など）に対応し、ゲートウェイ設定に `mcpOauthCallbackPublic`（`MCP_OAUTH_CALLBACK_PUBLIC`、既定オフ）スイッチを 8 言語で追加。
- **大容量アップロード・既存ボリューム移行・スナップショットの強化**：最大 5 GiB のチャット履歴インポート等のストリーミング送信中はチャンク受信ごとにタイムアウトを延長して `504` を防止し、WebSocket `401` 時の上流 Cookie 再取得を追加。`dsh-client-ui-environment` -> `dsh-client-ui-exec-host` の自動移行、`0.3.0` 廃止パッケージ整理、スナップショットからの `cache/`・`*.sqlite-shm` 除外および別 `DSH_HOME` 復元時の SQLite パス再配置に対応。

### v1.0.3

- **同梱 DSH コアを `@deepseek-ai/dsh@0.2.3-alpha.4` に更新**：サプライチェーンハッシュと互換マトリクス（上限 `<=0.2.3-alpha.4`、下限 `0.2.3-alpha.2`）および内蔵ヘルパークライアントのフォールバックバージョンを同期。
- **DeepSeek アカウントの OAuth ログインおよびコールバックにおける `Host` 不一致を修正（PR #25）**：`oauthCallbackPublic`（`OAUTH_CALLBACK_PUBLIC`、既定オフで手動貼り付け優先）スイッチを追加し、正規化したループバック `Host` を転送・ `302` で厳密判定。HTTP `:80` / ローカル HTTPS でのポート欠落および `0.2.3+` アカウント状態ストリームの展開を修正。
- **8 言語 README ドキュメントと多言語バージョン同期ゲートを追加**：`i18n/` に `en` / `es` / `fr` / `de` / `ru` / `pt` / `ja` 版を整備し、バージョン・タグ・ナビゲーション・相対リンクを自動検証。

### v1.0.2

- **同梱 DSH コアを `@deepseek-ai/dsh@0.2.3-alpha.3` に更新**：サプライチェーンハッシュと互換マトリクス（上限 `<=0.2.3-alpha.3`、下限 `0.2.3-alpha.2`）を更新。`standard` / `market` / `full` で Linux ネイティブ LibreOffice ドキュメントエンジン、音声認識・読み上げ（TTS）、コネクタ管理画面に標準対応。
- **コンテナ Chromium のクラッシュ復元バブルをデフォルトで無効化**：`--hide-crash-restore-bubble` を既定注入し、ブラウザ起動・停止時に非アクティブな `Singleton*` ロックの削除と永続プロファイルの異常終了フラグのリセットを自動実行。
- **`mini` バリアントの LibreOffice ネイティブバイナリ削減**：ビルド時に `libreoffice-kit-linux-{x64,arm64}-glibc` のバイナリを削減しつつパッケージ殻を保持し、`mini` の展開サイズを約 `1.87 GB` まで縮小。
- **廃止パッケージの自動整理とバージョンメタデータ強化**：`0.2.3-alpha.3` で廃止されたパッケージを起動時クリーンアップ対象に追加し、同一スイートバージョンの古いリモート `version.json` による「未対応」誤検知を修正。

完全な変更履歴は [CHANGELOG.md](../CHANGELOG.md)（中国語）を参照してください。`0.x` 系の履歴は `low` ブランチにアーカイブされています。

---

## 謝辞

本プロジェクトの設計およびコンテナ化にあたり、以下のオープンソースプロジェクトを参考にさせていただきました：

- [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- [runzhliu/deepseek-harness-docker](https://github.com/runzhliu/deepseek-harness-docker)
- [smanx/deepseek-harness-docker](https://github.com/smanx/deepseek-harness-docker)
