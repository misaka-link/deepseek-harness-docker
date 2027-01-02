#!/usr/bin/env node
/**
 * DSH 0.4.1-alpha.2 / 0.4.1-alpha.1 / 0.4.0-rc.2 适配专项回归单测：
 *   1. stale-bundles.cjs 在 conservative (known) 模式下自动清理 0.4.0 退役/移除包
 *   2. plugin-manager.js 拦截 dsh-desktop-host 与退役 dsh-experimental-ralph-bundle
 *   3. prune-runtime-deps.mjs 显式保护 node-addon-system-linux-* (landlock-run/system.node) 与 libvips-cpp.so.<ver>
 *   4. dsh-container-helper 兼容 remote:account 新服务名、Cordis 4.3 ctx.get('locale') 与默认版本回退 (0.4.1-alpha.2)，dsh-browser-desktop 具 Cordis 0.4.1 fiber.isLive 守卫
 *   5. compat-policy.js 四代兼容块契约（V3 放行 0.4.1-alpha.2 / 0.4.1-alpha.1 / 0.4.0-rc.2 / 0.4.0-rc.1 / 0.4.0-alpha.* / 0.3.0-rc.5 且拦 >=0.5.0-0；冻结 V2 仍拦 >=0.4.0-0）
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-040-adapt-'));
let pass = 0;
let fail = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log('   ✔ ' + name);
    pass++;
  } catch (err) {
    console.log('   ❌ ' + name + '  → ' + ((err && err.stack) || err));
    fail++;
  }
}

try {
  console.log('\n=== 1. 0.4.0-alpha.1 退役/移除包自动清理 (stale-bundles.cjs) ===');
  await check('known 模式清理 dsh-experimental-ralph-bundle 及 4 个移除内部包，保留核心与已解析可选包', () => {
    const stale = require(path.join(root, 'scripts/lib/stale-bundles.cjs'));
    const fakeInstallDir = path.join(tmpRoot, 'fake-core');
    const anchor = path.join(fakeInstallDir, 'node_modules/@deepseek-ai/dsh/package.json');
    fs.mkdirSync(path.dirname(anchor), { recursive: true });
    fs.writeFileSync(anchor, JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.4.0-alpha.1' }));

    // Only dsh-timeline exists on disk; the 5 removed packages do not exist
    const keptDir = path.join(fakeInstallDir, 'node_modules/@deepseek-ai/dsh-timeline');
    fs.mkdirSync(keptDir, { recursive: true });
    fs.writeFileSync(path.join(keptDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-timeline', version: '0.4.0-alpha.1' }));

    const profileDir = path.join(tmpRoot, 'profile-a');
    fs.mkdirSync(profileDir, { recursive: true });
    const pkg = {
      name: 'dsh-profile-web',
      dsh: {
        profile: {
          bundles: [
            '@deepseek-ai/dsh-base',
            '@deepseek-ai/dsh-web-app',
            '@deepseek-ai/dsh-timeline',
            '@deepseek-ai/dsh-experimental-ralph-bundle',
            '@deepseek-ai/dsh-agent-tool-presentation',
            '@deepseek-ai/dsh-tool-workflow',
            '@deepseek-ai/dsh-workflow-ptc',
            '@deepseek-ai/dsh-client-ui-workflow-run'
          ]
        }
      }
    };

    const res = stale.pruneStaleBundles(pkg, {
      profileDir,
      mode: 'known',
      installAnchors: [anchor]
    });

    assert.deepEqual(res.pruned, [
      '@deepseek-ai/dsh-experimental-ralph-bundle',
      '@deepseek-ai/dsh-agent-tool-presentation',
      '@deepseek-ai/dsh-tool-workflow',
      '@deepseek-ai/dsh-workflow-ptc',
      '@deepseek-ai/dsh-client-ui-workflow-run'
    ]);
    assert.deepEqual(pkg.dsh.profile.bundles, [
      '@deepseek-ai/dsh-base',
      '@deepseek-ai/dsh-web-app',
      '@deepseek-ai/dsh-timeline'
    ]);
  });

  console.log('\n=== 2. plugin-manager.js 拦截 dsh-desktop-host 与退役 ralph bundle ===');
  await check('NON_WEB_OFFICIAL_BUNDLES 与 RETIRED_BUNDLES 在 Web 容器中返回 CAPABILITY_UNAVAILABLE', async () => {
    const coreParent = path.join(tmpRoot, 'pm-core');
    const scopeDir = path.join(coreParent, 'dsh/node_modules/@deepseek-ai');
    const officialLib = path.join(scopeDir, 'dsh-official-bundles/lib');
    fs.mkdirSync(officialLib, { recursive: true });
    fs.writeFileSync(
      path.join(officialLib, 'index.js'),
      [
        'const OPTIONAL_BUNDLES = ["@deepseek-ai/dsh-timeline"];',
        'const HIDDEN_BUNDLES = new Set(["@deepseek-ai/dsh-desktop-host"]);',
        'const DESKTOP_ONLY_BUNDLES = new Set(["@deepseek-ai/dsh-office-frame-forwarding-bundle"]);',
        'const RETIRED_BUNDLES = new Set(["@deepseek-ai/dsh-experimental-ralph-bundle"]);',
        'export { OPTIONAL_BUNDLES, HIDDEN_BUNDLES, DESKTOP_ONLY_BUNDLES, RETIRED_BUNDLES };'
      ].join('\n')
    );

    const dshHome = path.join(tmpRoot, 'pm-home');
    const profDir = path.join(dshHome, '.dsh/profiles/web');
    fs.mkdirSync(profDir, { recursive: true });
    fs.writeFileSync(
      path.join(profDir, 'package.json'),
      JSON.stringify({ name: 'dsh-profile-web', dependencies: {}, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } } })
    );

    const prevHome = process.env.DSH_HOME;
    const prevDir = process.env.DSH_DIR;
    const prevCore = process.env.DSH_TEST_CORE_PARENT;
    process.env.DSH_HOME = dshHome;
    process.env.DSH_DIR = path.join(dshHome, '.dsh');
    process.env.DSH_TEST_CORE_PARENT = coreParent;
    try {
      const pm = require(path.join(root, 'gateway/src/plugins/plugin-manager.js'));
      await assert.rejects(
        () => pm.togglePlugin('@deepseek-ai/dsh-desktop-host', true),
        (err) => err && (err.errorCode === 'CAPABILITY_UNAVAILABLE' || err.code === 'CAPABILITY_UNAVAILABLE')
      );
      await assert.rejects(
        () => pm.togglePlugin('@deepseek-ai/dsh-experimental-ralph-bundle', true),
        (err) => err && (err.errorCode === 'CAPABILITY_UNAVAILABLE' || err.code === 'CAPABILITY_UNAVAILABLE')
      );
    } finally {
      if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome;
      if (prevDir === undefined) delete process.env.DSH_DIR; else process.env.DSH_DIR = prevDir;
      if (prevCore === undefined) delete process.env.DSH_TEST_CORE_PARENT; else process.env.DSH_TEST_CORE_PARENT = prevCore;
    }
  });

  console.log('\n=== 3. prune-runtime-deps.mjs 原生白名单保护 ===');
  await check('保护 node-addon-system-linux-* (landlock-run/system.node) 与 libvips-cpp.so.8.18.7，同时裁剪 sherpa-onnx *.so', () => {
    const pruneRoot = path.join(tmpRoot, 'prune-fixture', 'node_modules');
    const writeFixture = (rel, content = 'bin') => {
      const fp = path.join(pruneRoot, rel);
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      fs.writeFileSync(fp, content);
      return fp;
    };

    const landlock = writeFixture('@deepseek-ai/node-addon-system-linux-x64/bin/landlock-run');
    const sysNode = writeFixture('@deepseek-ai/node-addon-system-linux-x64/bin/glibc/system.node');
    const libvips = writeFixture('@img/sharp-libvips-linux-x64/lib/libvips-cpp.so.8.18.7');
    const sherpaSo = writeFixture('sherpa-onnx-linux-x64/libonnxruntime.so');
    const dtsFile = writeFixture('@deepseek-ai/dsh-progress-updates/lib/index.d.ts');

    const r = spawnSync(
      process.execPath,
      [path.join(root, 'scripts/prune-runtime-deps.mjs'), '--root', pruneRoot, '--level', 'mini', '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.equal(fs.existsSync(landlock), true, 'landlock-run must be preserved');
    assert.equal(fs.existsSync(sysNode), true, 'system.node must be preserved');
    assert.equal(fs.existsSync(libvips), true, 'libvips-cpp.so.8.18.7 must be preserved');
    assert.equal(fs.existsSync(sherpaSo), false, 'sherpa-onnx .so should be pruned in mini');
    assert.equal(fs.existsSync(dtsFile), false, '.d.ts should be pruned in mini');
  });

  console.log('\n=== 4. dsh-container-helper 与 dsh-browser-desktop 0.4.1-alpha.2 适配 ===');
  await check('client.js 优先读取 remote:account 并兼容回落 remote.account、通过 ctx.get(\'locale\') 读取界面语言、默认兜底版本同步为 0.4.1-alpha.2；dsh-browser-desktop 具备 Cordis fiber.isLive 守卫', () => {
    const src = fs.readFileSync(path.join(root, 'plugins/dsh-container-helper/client.js'), 'utf8');
    assert.ok(src.includes("ctx.get('remote:account')"), 'Expected remote:account lookup');
    assert.ok(src.includes("ctx.get('remote.account')"), 'Expected backward-compatible remote.account fallback');
    assert.ok(src.includes("cachedVersion = '0.4.1-alpha.2'"), 'Expected updated fallback version 0.4.1-alpha.2');
    const activeLocaleMatch = src.match(/function activeLocale\(ctx\)\s*\{[\s\S]*?\n\s*\}/);
    assert.ok(activeLocaleMatch && activeLocaleMatch[0].includes("ctx.get('locale')"), 'activeLocale must read locale via ctx.get(\'locale\') under Cordis 4.3');

    const bdServer = fs.readFileSync(path.join(root, 'plugins/dsh-browser-desktop/index.js'), 'utf8');
    const bdClient = fs.readFileSync(path.join(root, 'plugins/dsh-browser-desktop/client.js'), 'utf8');
    assert.ok(bdServer.includes('isLive'), 'dsh-browser-desktop/index.js must guard async retries with fiber.isLive');
    assert.ok(bdClient.includes('isLive'), 'dsh-browser-desktop/client.js must guard async registration with fiber.isLive');
  });

  await check('dsh-container-helper activeLocale 行为单测：覆盖 Cordis 4.3 ctx.get(\'locale\')、无 ctx.get、ctx.get 返回 undefined 与 ctx.get 抛错时的旧版 ctx.locale 回退', async () => {
    const src = fs.readFileSync(path.join(root, 'plugins/dsh-container-helper/client.js'), 'utf8');
    async function runLocaleCase(ctxFactory) {
      let loadedMod = null;
      let capturedMeta = null;
      const listeners = new Map();
      const api = {
        startSignIn: async (meta) => {
          capturedMeta = meta;
          return { ok: true, value: { attempt: { authorizeUrl: 'https://example.test/auth' } } };
        }
      };
      const fakeWindow = {
        navigator: { language: 'en-US' },
        location: { origin: 'http://127.0.0.1:3080' },
        addEventListener: (evt, fn) => { listeners.set(evt, fn); },
        removeEventListener: () => {},
        __ModuleLoader__: {
          load(def) {
            loadedMod = def.factory((id) => {
              if (id === 'react') return { useState: (v) => [v, () => {}], useEffect: () => {}, createElement: () => null, Fragment: Symbol('Fragment') };
              if (id === 'react-dom') return { createPortal: () => null };
              return {};
            });
          }
        }
      };
      const sandbox = {
        window: fakeWindow,
        fetch: async () => ({ ok: true, json: async () => ({ version: '0.4.1-alpha.2' }) }),
        AbortSignal: { timeout: () => undefined },
        CustomEvent: class CustomEvent {},
        setTimeout,
        clearTimeout,
        URL,
        Date
      };
      vm.runInNewContext(src, sandbox);
      assert.equal(typeof loadedMod?.apply, 'function');
      const ctx = ctxFactory(api);
      loadedMod.apply(ctx);
      const openHandler = listeners.get('dsh-container-helper:open');
      assert.equal(typeof openHandler, 'function', 'Expected dsh-container-helper:open listener');
      openHandler();
      for (let i = 0; i < 20 && !capturedMeta; i++) {
        await new Promise((r) => setTimeout(r, 10));
      }
      assert.ok(capturedMeta, 'Expected startSignIn to be called with clientMeta');
      return capturedMeta.locale;
    }

    const jaService = { getSnapshot: () => ({ active: 'ja-JP' }) };

    // Case 1: Cordis 4.3 — ctx.get('locale') returns service, direct ctx.locale getter throws
    const c1 = await runLocaleCase((api) => ({
      get(name) {
        if (name === 'locale') return jaService;
        if (name === 'remote:account') return api;
        return undefined;
      },
      get locale() { throw new Error('cannot get property without inject'); }
    }));
    assert.equal(c1, 'ja-JP', 'Cordis 4.3 ctx.get(\'locale\') must resolve ja-JP');

    // Case 2: Legacy Cordis — no ctx.get, direct ctx.locale
    const c2 = await runLocaleCase((api) => ({
      locale: jaService,
      remote: { account: api }
    }));
    assert.equal(c2, 'ja-JP', 'Legacy missing ctx.get must fall back to ctx.locale');

    // Case 3: Legacy Cordis — ctx.get('locale') returns undefined, direct ctx.locale present
    const c3 = await runLocaleCase((api) => ({
      get(name) {
        if (name === 'remote:account') return api;
        return undefined;
      },
      locale: jaService
    }));
    assert.equal(c3, 'ja-JP', 'Undefined ctx.get(\'locale\') must fall back to ctx.locale');

    // Case 4: Legacy Cordis — ctx.get('locale') throws, direct ctx.locale present
    const c4 = await runLocaleCase((api) => ({
      get(name) {
        if (name === 'locale') throw new Error('legacy get error');
        if (name === 'remote:account') return api;
        return undefined;
      },
      locale: jaService
    }));
    assert.equal(c4, 'ja-JP', 'Throwing ctx.get(\'locale\') must fall back to ctx.locale');

    // Case 5: Neither available — falls back cleanly to browser language en-US
    const c5 = await runLocaleCase((api) => ({
      get(name) {
        if (name === 'remote:account') return api;
        return undefined;
      },
      get locale() { throw new Error('cannot get property without inject'); }
    }));
    assert.equal(c5, 'en-US', 'Unavailable locale must fall back to navigator language');
  });

  console.log('\n=== 5. compat-policy.js、version.json 与 Dockerfile 0.4.1-alpha.2 / 0.4.1-alpha.1 / 0.4.0-rc.2 契约 ===');
  await check('BREAKING_CEILING 抬升至 0.5.0-0，Dockerfile 同步 0.4.1-alpha.2 哈希与 node-addon-system 自检，compatibilityV3 适配 0.4.1-alpha.2 / 0.4.1-alpha.1 / 0.4.0-rc.2 / 0.4.0-rc.1 / 0.4.0-alpha.* / 0.3.0-rc.5', () => {
    const compatPolicy = require(path.join(root, 'gateway/src/dsh/compat-policy.js'));
    assert.equal(compatPolicy.BREAKING_CEILING, '0.5.0-0');
    assert.equal(compatPolicy.BREAKING_CEILING_LABEL, '0.5.0');

    const df = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
    assert.ok(df.includes('ARG DSH_VERSION="0.4.1-alpha.2"'));
    assert.ok(df.includes('sha512-ho4yIgprByZQ8WphFfnkErdYuWQ5NVXTEVyJGSuOzAIkzuuMFdohXhTpX6TUgR5OzTQE7SUDMHP3ayDu6wV/VQ=='));
    assert.ok(df.includes('landlock-run'));
    assert.ok(df.includes('node-addon-system-linux-${ARCH_TAG}'));

    const versionJson = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
    const versionService = require(path.join(root, 'gateway/src/dsh/version-service.js'));
    assert.equal(versionJson.supply.dshVersion, '0.4.1-alpha.2');
    assert.equal(
      versionJson.supply.dshIntegrity,
      'sha512-ho4yIgprByZQ8WphFfnkErdYuWQ5NVXTEVyJGSuOzAIkzuuMFdohXhTpX6TUgR5OzTQE7SUDMHP3ayDu6wV/VQ=='
    );
    assert.equal(versionJson.compatibilityV3.recommendedDsh, '0.4.1-alpha.2');
    assert.equal(versionJson.compatibilityV3.supportedDshRange, '>=0.2.3-alpha.2 <=0.4.1-alpha.2');
    for (const v of ['0.4.1-alpha.2', '0.4.1-alpha.1', '0.4.0-rc.2', '0.4.0-rc.1', '0.4.0-alpha.3', '0.4.0-alpha.2', '0.3.0-rc.5']) {
      assert.ok(versionJson.compatibilityV3.adaptedVersions.includes(v), `compatibilityV3.adaptedVersions must include ${v}`);
      const ev = versionService.evaluateTargetVersion(v, versionJson);
      assert.equal(ev.level, 'success', `${v} should evaluate as success`);
      assert.equal(ev.kind, 'adapted', `${v} should evaluate as adapted`);
      assert.equal(ev.isAdapted, true, `${v} should have isAdapted=true`);
    }
  });
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log('\n────────────────────────────────────────');
console.log(fail === 0 ? `✅ dsh-040-adaptations 全部通过（${pass}/${pass + fail}）` : `❌ dsh-040-adaptations 失败：${fail} 项`);
process.exit(fail === 0 ? 0 : 1);
