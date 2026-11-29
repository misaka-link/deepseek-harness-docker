#!/usr/bin/env node
/**
 * version-remote-meta-guard.test.mjs — 验证 fetchRemoteMeta 同工程版本陈旧 DSH 基线跳过、
 * 远端新版采纳、本地已适配版本安全合并与远端紧急拦截规则优先。
 *
 * 用法: node tests/unit/version-remote-meta-guard.test.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

const { VersionService } = require(path.join(root, 'gateway/src/dsh/version-service.js'));

let pass = 0;
let fail = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log('   ✔ ' + name);
    pass++;
  } catch (err) {
    console.log('   ❌ ' + name + '  → ' + (err && err.stack ? err.message : String(err)));
    fail++;
  }
}

function makeLocalMeta(overrides = {}) {
  return {
    project: 'deepseek-harness-docker',
    supply: { dshVersion: '0.2.3-alpha.3' },
    latest: {
      version: '1.0.1',
      releaseDate: '2026-11-28',
      changelog: 'local',
      changelogList: ['local item'],
      dshChangelogList: ['dsh item']
    },
    history: {},
    compatibilityV1: {
      schema: 1,
      minDsh: '0.2.3-alpha.2',
      recommendedDsh: '0.2.3-alpha.3',
      supportedDshRange: '>=0.2.3-alpha.2 <=0.2.3-alpha.3',
      adaptedVersions: ['0.2.3-alpha.3', '0.2.3-alpha.2'],
      rules: [
        { pattern: '<0.2.3-alpha.2', level: 'danger', kind: 'engine-unsupported', action: 'blocked-legacy' },
        { pattern: '>=0.3.0', level: 'danger', kind: 'breaking-major', action: 'force-docker-pull' }
      ]
    },
    ...overrides
  };
}

function withMockFetch(handler, fn) {
  const origFetch = globalThis.fetch;
  const origWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('purge.jsdelivr.net')) {
      return { ok: true, json: async () => ({}) };
    }
    return handler(String(url), opts);
  };
  return Promise.resolve()
    .then(() => fn(warnings))
    .finally(() => {
      globalThis.fetch = origFetch;
      console.warn = origWarn;
    });
}

function jsonResp(payload, ok = true) {
  return {
    ok,
    json: async () => structuredClone(payload)
  };
}

console.log('\n=== A. 同 latest.version 下远端陈旧 DSH 基线防护 ===');

await test('远端同为 1.0.1 但 supply.dshVersion=0.2.3-alpha.2 陈旧时，全部跳过并回退本地元数据', async () => {
  const local = makeLocalMeta();
  const staleRemote = makeLocalMeta({
    supply: { dshVersion: '0.2.3-alpha.2' },
    compatibilityV1: {
      schema: 1,
      minDsh: '0.2.3-alpha.2',
      recommendedDsh: '0.2.3-alpha.2',
      supportedDshRange: '>=0.2.3-alpha.2 <=0.2.3-alpha.2',
      adaptedVersions: ['0.2.3-alpha.2'],
      rules: local.compatibilityV1.rules
    }
  });

  await withMockFetch(() => jsonResp(staleRemote), async (warnings) => {
    const svc = new VersionService();
    svc.getLocalMeta = () => structuredClone(local);

    const meta = await svc.fetchRemoteMeta(true);
    assert.equal(svc.isUsingRemoteMeta(), false, '全部远端通道落后时应回退本地');
    assert.equal(meta.supply.dshVersion, '0.2.3-alpha.3');
    assert.ok(meta.compatibilityV1.adaptedVersions.includes('0.2.3-alpha.3'));
    assert.ok(warnings.some((w) => w.includes('陈旧内置 DSH 基线')), '应记录 console.warn');

    const mockDshManager = {
      getCurrentVersion: () => '0.2.3-alpha.3',
      fetchAvailableVersions: async () => ({ latest: '0.2.3-alpha.3', versions: ['0.2.3-alpha.3'] })
    };
    svc.describeProjectVersion = () => ({ version: '1.0.1', versionMismatch: false, envConflict: false, sources: [] });
    const res = await svc.check(false, mockDshManager);
    assert.equal(res.overallLevel, 'success');
    assert.equal(res.dsh.level, 'success');
    assert.equal(res.dsh.isAdapted, true);
  });
});

await test('远端同为 1.0.1 但缺失 supply.dshVersion 与 recommendedDsh 时同样跳过回退本地', async () => {
  const local = makeLocalMeta();
  const missingBaseRemote = makeLocalMeta({
    supply: {},
    compatibilityV1: {
      schema: 1,
      minDsh: '0.2.3-alpha.2',
      adaptedVersions: ['0.2.3-alpha.2'],
      rules: []
    }
  });

  await withMockFetch(() => jsonResp(missingBaseRemote), async (warnings) => {
    const svc = new VersionService();
    svc.getLocalMeta = () => structuredClone(local);

    const meta = await svc.fetchRemoteMeta(true);
    assert.equal(svc.isUsingRemoteMeta(), false);
    assert.equal(meta.compatibilityV1.recommendedDsh, '0.2.3-alpha.3');
    assert.ok(warnings.some((w) => w.includes('missing')));
  });
});

await test('首个通道陈旧、后续通道同版本且基线一致(0.2.3-alpha.3)时，跳过首个并采纳后续通道', async () => {
  const local = makeLocalMeta();
  const staleRemote = makeLocalMeta({
    supply: { dshVersion: '0.2.3-alpha.2' },
    compatibilityV1: { ...local.compatibilityV1, recommendedDsh: '0.2.3-alpha.2', adaptedVersions: ['0.2.3-alpha.2'] }
  });
  const freshRemote = makeLocalMeta({
    latest: { ...local.latest, changelog: 'remote-fresh' }
  });

  let callCount = 0;
  await withMockFetch(() => {
    callCount += 1;
    return callCount === 1 ? jsonResp(staleRemote) : jsonResp(freshRemote);
  }, async () => {
    const svc = new VersionService();
    svc.getLocalMeta = () => structuredClone(local);

    const meta = await svc.fetchRemoteMeta(true);
    assert.equal(svc.isUsingRemoteMeta(), true);
    assert.equal(meta.latest.changelog, 'remote-fresh');
    assert.equal(callCount, 2);
  });
});

console.log('\n=== B. 远端升级 latest.version 采纳、已适配版本安全合并与远端紧急规则优先 ===');

await test('远端升级到 1.0.2 且 adaptedVersions 遗漏本镜像 0.2.3-alpha.3 时，正常采纳并安全合并本地已适配版本', async () => {
  const local = makeLocalMeta();
  const newerRemote = makeLocalMeta({
    supply: { dshVersion: '0.2.3-alpha.4' },
    latest: { ...local.latest, version: '1.0.2', changelog: 'v1.0.2 release' },
    compatibilityV1: {
      schema: 1,
      minDsh: '0.2.3-alpha.2',
      recommendedDsh: '0.2.3-alpha.4',
      supportedDshRange: '>=0.2.3-alpha.2 <=0.2.3-alpha.4',
      adaptedVersions: ['0.2.3-alpha.4'],
      rules: local.compatibilityV1.rules
    }
  });

  await withMockFetch(() => jsonResp(newerRemote), async () => {
    const svc = new VersionService();
    svc.getLocalMeta = () => structuredClone(local);

    const meta = await svc.fetchRemoteMeta(true);
    assert.equal(svc.isUsingRemoteMeta(), true);
    assert.equal(meta.latest.version, '1.0.2');
    assert.deepEqual(meta.compatibilityV1.adaptedVersions, ['0.2.3-alpha.4', '0.2.3-alpha.3', '0.2.3-alpha.2']);

    const ev = svc.evaluateTargetVersion('0.2.3-alpha.3', meta);
    assert.equal(ev.level, 'success');
    assert.equal(ev.isAdapted, true);
  });
});

await test('远端紧急 danger/warning 规则针对 0.2.3-alpha.3 拦截时，优先拦截且不被本地 adaptedVersions 覆盖', async () => {
  const local = makeLocalMeta();
  const emergencyDangerRemote = makeLocalMeta({
    supply: { dshVersion: '0.2.3-alpha.4' },
    latest: { ...local.latest, version: '1.0.2' },
    compatibilityV1: {
      schema: 1,
      minDsh: '0.2.3-alpha.2',
      recommendedDsh: '0.2.3-alpha.4',
      supportedDshRange: '>=0.2.3-alpha.2 <=0.2.3-alpha.4',
      adaptedVersions: ['0.2.3-alpha.4'],
      rules: [
        ...local.compatibilityV1.rules,
        {
          pattern: '=0.2.3-alpha.3',
          level: 'danger',
          kind: 'rule-match',
          action: 'force-docker-pull',
          title: '紧急安全拦截',
          message: '0.2.3-alpha.3 存在已知严重缺陷'
        }
      ]
    }
  });

  await withMockFetch(() => jsonResp(emergencyDangerRemote), async () => {
    const svc = new VersionService();
    svc.getLocalMeta = () => structuredClone(local);

    const meta = await svc.fetchRemoteMeta(true);
    assert.equal(svc.isUsingRemoteMeta(), true);
    assert.equal(meta.compatibilityV1.adaptedVersions.includes('0.2.3-alpha.3'), false, '被远端 danger 规则命中的版本不并入 adaptedVersions');

    const ev = svc.evaluateTargetVersion('0.2.3-alpha.3', meta);
    assert.equal(ev.level, 'danger');
    assert.equal(ev.action, 'force-docker-pull');
    assert.equal(ev.isAdapted, false);
  });

  const emergencyWarnRemote = makeLocalMeta({
    supply: { dshVersion: '0.2.3-alpha.3' },
    latest: { ...local.latest, version: '1.0.1' },
    compatibilityV1: {
      schema: 1,
      minDsh: '0.2.3-alpha.2',
      recommendedDsh: '0.2.3-alpha.3',
      adaptedVersions: ['0.2.3-alpha.3'],
      rules: [
        ...local.compatibilityV1.rules,
        {
          pattern: '=0.2.3-alpha.3',
          level: 'warning',
          title: '已知兼容性告警',
          message: '请尽快升级'
        }
      ]
    }
  });

  await withMockFetch(() => jsonResp(emergencyWarnRemote), async () => {
    const svc = new VersionService();
    svc.getLocalMeta = () => structuredClone(local);

    const meta = await svc.fetchRemoteMeta(true);
    assert.equal(svc.isUsingRemoteMeta(), true);
    const ev = svc.evaluateTargetVersion('0.2.3-alpha.3', meta);
    assert.equal(ev.level, 'warning');
  });
});

await test('远端收紧 minDsh 至 0.2.3-alpha.4 时，本地较低已适配版本不会被并入且返回 danger', async () => {
  const local = makeLocalMeta();
  const tightenedRemote = makeLocalMeta({
    supply: { dshVersion: '0.2.3-alpha.4' },
    latest: { ...local.latest, version: '1.0.2' },
    compatibilityV1: {
      schema: 1,
      minDsh: '0.2.3-alpha.4',
      recommendedDsh: '0.2.3-alpha.4',
      adaptedVersions: ['0.2.3-alpha.4'],
      rules: []
    }
  });

  await withMockFetch(() => jsonResp(tightenedRemote), async () => {
    const svc = new VersionService();
    svc.getLocalMeta = () => structuredClone(local);

    const meta = await svc.fetchRemoteMeta(true);
    assert.equal(svc.isUsingRemoteMeta(), true);
    assert.deepEqual(meta.compatibilityV1.adaptedVersions, ['0.2.3-alpha.4']);
    const ev = svc.evaluateTargetVersion('0.2.3-alpha.3', meta);
    assert.equal(ev.level, 'danger');
    assert.equal(ev.kind, 'engine-unsupported');
  });
});

console.log(`\n[version-remote-meta-guard] pass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
