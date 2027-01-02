#!/usr/bin/env node
/**
 * version-json-legacy-schema.test.mjs — Dual-schema compatibility contract for version.json.
 *
 * Verifies:
 *   1) Frozen legacy `compatibility` block in version.json still parses cleanly under the exact
 *      v0.2.16 `evaluateTargetVersion` algorithm (neither 0.2.3-alpha.2 nor 0.2.2-rc.5 becomes danger).
 *   2) v1.0.0 `version-service.js` reads `compatibilityV1` and enforces hard ENGINE_FLOOR >= 0.2.3-alpha.2
 *      (even if a remote meta tries to lower minDsh).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

const versionJson = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
const versionService = require(path.join(root, 'gateway/src/dsh/version-service.js'));
const { matchSemverPattern } = require(path.join(root, 'gateway/src/core/semver.js'));

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    console.log('   ✔ ' + name);
    pass++;
  } catch (err) {
    console.log('   ❌ ' + name + '  → ' + (err && err.message));
    fail++;
  }
}

/** Exact v0.2.16 evaluator reading legacy version.json#compatibility block. */
function evaluateLegacyV0216(targetVersion, meta) {
  const rules = (meta.compatibility && meta.compatibility.rules) || [];
  const adapted = (meta.compatibility && meta.compatibility.adaptedVersions) || [];
  const isAdapted = adapted.includes(targetVersion);
  const severityWeights = { danger: 3, warning: 2, info: 1 };
  const sortedRules = [...rules].sort((a, b) => (severityWeights[b.level] || 0) - (severityWeights[a.level] || 0));

  for (const rule of sortedRules) {
    if (matchSemverPattern(targetVersion, rule.pattern)) {
      return {
        level: rule.level || 'warning',
        title: rule.title || '版本兼容性提示',
        message: rule.message || '',
        action: rule.action || 'confirm',
        isAdapted
      };
    }
  }
  if (!isAdapted) {
    return { level: 'warning', action: 'confirm', isAdapted: false };
  }
  return { level: 'success', action: 'online-switch', isAdapted: true };
}

console.log('\n=== A. 存量 v0.2.16 与 v1.0.0~v1.0.6 容器拉取本仓 version.json 的前向兼容契约 ===');
check('version.json 同时包含 legacy compatibility、compatibilityV1、compatibilityV2 与 compatibilityV3 四代兼容块', () => {
  assert.ok(versionJson.compatibility && Array.isArray(versionJson.compatibility.adaptedVersions));
  assert.ok(versionJson.compatibilityV1 && versionJson.compatibilityV1.schema === 1);
  assert.ok(versionJson.compatibilityV2 && versionJson.compatibilityV2.schema === 2);
  assert.ok(versionJson.compatibilityV3 && versionJson.compatibilityV3.schema === 3);
});

check('v0.2.16 解析器将 0.2.3-alpha.4 / 0.2.3-alpha.3 / 0.2.3-alpha.2 均判定为 success（绝不误报 danger）', () => {
  for (const v of ['0.2.3-alpha.4', '0.2.3-alpha.3', '0.2.3-alpha.2']) {
    const res = evaluateLegacyV0216(v, versionJson);
    assert.equal(res.level, 'success', `${v} level`);
    assert.equal(res.isAdapted, true, `${v} isAdapted`);
  }
});

check('v0.2.16 解析器将 0.2.2-rc.5 判定为 success（绝不误报 danger）', () => {
  const res = evaluateLegacyV0216('0.2.2-rc.5', versionJson);
  assert.equal(res.level, 'success');
  assert.equal(res.isAdapted, true);
});

check('v0.2.16 解析器将 0.3.0-rc.1..4 与 0.3.0 均判定为 danger (force-docker-pull)', () => {
  for (const v of ['0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0']) {
    const res = evaluateLegacyV0216(v, versionJson);
    assert.equal(res.level, 'danger', `${v} level`);
    assert.equal(res.action, 'force-docker-pull', `${v} action`);
  }
});

check('v1.0.0~v1.0.3 解析器读取冻结的 compatibilityV1 时保留 0.2.3-alpha.* 为 success 并阻断 >=0.3.0-0', () => {
  const v1OnlyMeta = { compatibilityV1: versionJson.compatibilityV1 };
  for (const v of ['0.2.3-alpha.4', '0.2.3-alpha.3', '0.2.3-alpha.2']) {
    const res = versionService.evaluateTargetVersion(v, v1OnlyMeta);
    assert.equal(res.level, 'success', `${v} level`);
    assert.equal(res.isAdapted, true, `${v} isAdapted`);
  }
  for (const v of ['0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0']) {
    const res = versionService.evaluateTargetVersion(v, v1OnlyMeta);
    assert.equal(res.level, 'danger', `${v} level`);
    assert.equal(res.action, 'force-docker-pull', `${v} action`);
  }
});

check('v1.0.4~v1.0.6 解析器读取冻结的 compatibilityV2 时保留 0.3.0-rc.1..4 与 0.2.3-alpha.* 为 success 并阻断 >=0.4.0-0', () => {
  const v2OnlyMeta = { compatibilityV2: versionJson.compatibilityV2 };
  for (const v of ['0.3.0-rc.4', '0.3.0-rc.3', '0.3.0-rc.2', '0.3.0-rc.1', '0.2.3-alpha.4', '0.2.3-alpha.3', '0.2.3-alpha.2']) {
    const res = versionService.evaluateTargetVersion(v, v2OnlyMeta);
    assert.equal(res.level, 'success', `${v} level`);
    assert.equal(res.isAdapted, true, `${v} isAdapted`);
  }
  for (const v of ['0.4.0-alpha.1', '0.4.0-rc.1', '0.4.0']) {
    const res = versionService.evaluateTargetVersion(v, v2OnlyMeta);
    assert.equal(res.level, 'danger', `${v} level`);
    assert.equal(res.kind, 'breaking-major', `${v} kind`);
    assert.equal(res.action, 'force-docker-pull', `${v} action`);
  }
});

console.log('\n=== B. v1.0.7+ version-service (compatibilityV3) 引擎下限与 0.4.0 适配契约 ===');
check('ENGINE_FLOOR 固定为 0.2.3-alpha.2', () => {
  assert.equal(versionService.ENGINE_FLOOR, '0.2.3-alpha.2');
});

check('所有低于 0.2.3-alpha.2 的旧引擎均返回 danger + engine-unsupported + blocked-legacy', () => {
  for (const oldVer of ['0.2.3-alpha.1', '0.2.2-rc.5', '0.2.2-rc.1', '0.1.7-rc.2', '0.1.2-rc.1']) {
    const res = versionService.evaluateTargetVersion(oldVer, versionJson);
    assert.equal(res.level, 'danger', `${oldVer} level should be danger`);
    assert.equal(res.kind, 'engine-unsupported', `${oldVer} kind should be engine-unsupported`);
    assert.equal(res.action, 'blocked-legacy', `${oldVer} action should be blocked-legacy`);
  }
});

check('0.4.1-alpha.1..2、0.4.0-rc.1..2、0.4.0-alpha.1..3、0.3.0-rc.1..5 与 0.2.3-alpha.2..4 均判定为 success + adapted；0.3.0 / 0.4.0 / 0.4.1-rc.1 / 0.4.1 判定为 warning + unadapted（支持在线切换）', () => {
  for (const v of ['0.4.1-alpha.2', '0.4.1-alpha.1', '0.4.0-rc.2', '0.4.0-rc.1', '0.4.0-alpha.3', '0.4.0-alpha.2', '0.4.0-alpha.1', '0.3.0-rc.5', '0.3.0-rc.4', '0.3.0-rc.3', '0.3.0-rc.2', '0.3.0-rc.1', '0.2.3-alpha.4', '0.2.3-alpha.3', '0.2.3-alpha.2']) {
    const adapted = versionService.evaluateTargetVersion(v, versionJson);
    assert.equal(adapted.level, 'success', `${v} level`);
    assert.equal(adapted.kind, 'adapted', `${v} kind`);
    assert.equal(adapted.isAdapted, true, `${v} isAdapted`);
  }

  for (const v of ['0.2.4', '0.3.0', '0.3.1', '0.4.0', '0.4.1-rc.1', '0.4.1']) {
    const futurePatch = versionService.evaluateTargetVersion(v, versionJson);
    assert.equal(futurePatch.level, 'warning', `${v} level`);
    assert.equal(futurePatch.kind, 'unadapted', `${v} kind`);
    assert.equal(futurePatch.isAdapted, false, `${v} isAdapted`);
  }
});

check('>=0.5.0-0 (含 0.5.0-alpha.1 / 0.5.0-rc.1 / 0.5.0) 判定为 danger + breaking-major + force-docker-pull', () => {
  for (const v of ['0.5.0-alpha.1', '0.5.0-rc.1', '0.5.0']) {
    const res = versionService.evaluateTargetVersion(v, versionJson);
    assert.equal(res.level, 'danger', `${v} level`);
    assert.equal(res.kind, 'breaking-major', `${v} kind`);
    assert.equal(res.action, 'force-docker-pull', `${v} action`);
  }
});

check('远端元数据试图放宽 minDsh 至 0.1.2-rc.1 时，代码硬下限仍强制拦截 0.2.2-rc.5', () => {
  const tamperedMeta = {
    compatibilityV1: {
      schema: 1,
      minDsh: '0.1.2-rc.1',
      adaptedVersions: ['0.2.3-alpha.2', '0.2.2-rc.5'],
      rules: []
    }
  };
  const res = versionService.evaluateTargetVersion('0.2.2-rc.5', tamperedMeta);
  assert.equal(res.level, 'danger');
  assert.equal(res.kind, 'engine-unsupported');
});

check('远端元数据收紧 minDsh 至 0.2.4 时生效（只可收紧不可放松）', () => {
  const tightenedMeta = {
    compatibilityV1: {
      schema: 1,
      minDsh: '0.2.4',
      adaptedVersions: ['0.2.4'],
      rules: []
    }
  };
  const res = versionService.evaluateTargetVersion('0.2.3-alpha.2', tightenedMeta);
  assert.equal(res.level, 'danger');
  assert.equal(res.kind, 'engine-unsupported');
});

console.log('\n────────────────────────────────────────');
console.log(
  fail === 0
    ? `✅ version-json-legacy-schema 契约通过（${pass}/${pass + fail}）`
    : `❌ version-json-legacy-schema 契约失败：${fail} 项`
);
process.exit(fail === 0 ? 0 : 1);
