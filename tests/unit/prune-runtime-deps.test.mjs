#!/usr/bin/env node
/**
 * scripts/prune-runtime-deps.mjs 回归测试（含 0.2.3-alpha.3 Linux 原生 libreoffice-kit 裁剪与保护边界）。
 * 用法: node tests/unit/prune-runtime-deps.test.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const SCRIPT = path.join(root, 'scripts/prune-runtime-deps.mjs');

let pass = 0;
let fail = 0;
const ok = (cond, msg, detail) => {
  if (cond) {
    console.log('   ✔ ' + msg);
    pass++;
  } else {
    console.log('   ❌ ' + msg + (detail ? '  → ' + detail : ''));
    fail++;
  }
};

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-prune-test-'));
const nm = path.join(tmpBase, 'node_modules');

function writeFile(rel, content = 'x') {
  const full = path.join(nm, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}

function runPrune(args) {
  return spawnSync(process.execPath, [SCRIPT, '--root', nm, ...args], { encoding: 'utf8' });
}

try {
  // 构造模拟依赖树
  const loNativePkg = writeFile('@deepseek-ai/libreoffice-kit-linux-x64-glibc/package.json', '{"name":"@deepseek-ai/libreoffice-kit-linux-x64-glibc"}');
  const loNativeBin = writeFile('@deepseek-ai/libreoffice-kit-linux-x64-glibc/bin/dsoffice', 'A'.repeat(2048));
  const loNativeProg = writeFile('@deepseek-ai/libreoffice-kit-linux-x64-glibc/program/types.rdb', 'B'.repeat(1024));
  const loWasmPkg = writeFile('@deepseek-ai/libreoffice-kit-wasm/package.json', '{"name":"@deepseek-ai/libreoffice-kit-wasm"}');
  const loWasmAsset = writeFile('@deepseek-ai/libreoffice-kit-wasm/assets/soffice.wasm', 'C'.repeat(1024));
  const koffiNode = writeFile('@koromix/koffi-linux-arm64/linux_arm64/koffi.node', 'K');
  const mapFile = writeFile('@deepseek-ai/dsh/lib/index.js.map', '{}');
  const libJs = writeFile('@deepseek-ai/dsh/lib/index.js', 'export {};');
  const sherpaSo = writeFile('sherpa-onnx-linux-x64/libonnxruntime.so', 'S'.repeat(512));

  console.log('\n=== A. full 模式零删除 ===');
  const rFull = runPrune(['--level', 'full', '--json']);
  ok(rFull.status === 0, 'full 模式退出码为 0');
  ok(fs.existsSync(loNativeBin) && fs.existsSync(loNativeProg) && fs.existsSync(mapFile), 'full 模式完整保留原生 LibreOffice 与全部文件');

  console.log('\n=== B. mini --dry-run 仅统计不删除 ===');
  const rDry = runPrune(['--level', 'mini', '--dry-run', '--json']);
  const dryData = JSON.parse(rDry.stdout || '{}');
  ok(rDry.status === 0 && dryData.dryRun === true && dryData.freedBytes >= 4096, 'dry-run 统计可释放字节数 >= 4096', `freedBytes=${dryData.freedBytes}`);
  ok(fs.existsSync(loNativeBin) && fs.existsSync(loNativeProg), 'dry-run 未删除物理文件');

  console.log('\n=== C. mini 实际裁剪与保护白名单 ===');
  const rMini = runPrune(['--level', 'mini', '--json']);
  ok(rMini.status === 0, 'mini 模式退出码为 0');
  ok(!fs.existsSync(loNativeBin) && !fs.existsSync(loNativeProg), '裁剪 libreoffice-kit-linux-*/bin 与 program');
  ok(fs.existsSync(loNativePkg), '保留 libreoffice-kit-linux-*/package.json 外壳');
  ok(!fs.existsSync(loWasmAsset) && fs.existsSync(loWasmPkg), '裁剪 libreoffice-kit-wasm/assets/* 并保留 package.json 外壳');
  ok(!fs.existsSync(mapFile) && !fs.existsSync(sherpaSo), '裁剪 .map 与 sherpa-onnx-*.so');
  ok(fs.existsSync(koffiNode) && fs.existsSync(libJs), '严格保护 @koromix/koffi 与 lib/*.js');

  console.log('\n=== D. 幂等性校验 ===');
  const rAgain = runPrune(['--level', 'mini', '--json']);
  const againData = JSON.parse(rAgain.stdout || '{}');
  ok(rAgain.status === 0 && againData.freedBytes === 0, '二次执行幂等退出 0 且释放 0 字节');
} finally {
  fs.rmSync(tmpBase, { recursive: true, force: true });
}

console.log(`\n===== 汇总: 通过 ${pass} / 失败 ${fail} =====`);
process.exit(fail === 0 ? 0 : 1);
