#!/usr/bin/env node
/**
 * ViaLingo build script
 * 把 src/ 下的源码片段按文件名顺序拼接成一个单文件 UserScript：dist/vialingo.user.js
 * 无任何第三方依赖，Node 18+ 即可运行。
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const srcDir = join(root, 'src');
const distDir = join(root, 'dist');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const files = readdirSync(srcDir).filter((f) => /\.(js|txt)$/.test(f)).sort();
let out = '';
for (const f of files) {
  out += readFileSync(join(srcDir, f), 'utf8').replace(/\r\n/g, '\n');
  if (!out.endsWith('\n')) out += '\n';
  out += '\n';
}
out = out.replaceAll('@@VERSION@@', pkg.version).replaceAll('@@BUILD_DATE@@', new Date().toISOString().slice(0, 10));

mkdirSync(distDir, { recursive: true });
const target = join(distDir, 'vialingo.user.js');
writeFileSync(target, out, 'utf8');
const bytes = Buffer.byteLength(out, 'utf8');
console.log(`[build] ${files.length} source files -> ${target}`);
console.log(`[build] v${pkg.version}, ${bytes} bytes (${(bytes / 1024).toFixed(1)} KB)`);