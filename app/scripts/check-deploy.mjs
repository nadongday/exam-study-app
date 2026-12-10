#!/usr/bin/env node
// 배포 전 검사: app/public, app/dist(빌드 결과물), app/src 에
// 교재·문제 팩·학습 기록·백업·비밀정보가 섞여 들어가지 않았는지 확인한다.
//
// .gitignore 는 "저장소에 올라가는 것"만 막는다. Vite 는 public/ 안의 파일을
// dist 로 그대로 복사하고, src 에서 import 한 데이터는 JS 번들에 들어가므로
// 그 경로는 이 스크립트가 따로 검사한다.
//
// 사용법 (app 폴더에서):  npm run build && npm run check:deploy
// 문제가 하나라도 있으면 종료 코드 1 → GitHub Actions 배포가 중단된다.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(fileURLToPath(import.meta.url), '../..');
const PUBLIC = join(APP, 'public');
const DIST = join(APP, 'dist');
const SRC = join(APP, 'src');
const PRIVATE_PACKS = join(APP, '..', 'private', 'packs'); // 로컬 PC 에만 있음 (CI 에는 없음)

const problems = [];
const fail = (where, why) => problems.push(`${where}: ${why}`);
const rel = (p) => relative(APP, p).split('\\').join('/');

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

// 1) 허용된 확장자만 배포 (JSON·PDF·이미지 원본·문서 등은 차단)
const PUBLIC_EXT = new Set(['.svg', '.png', '.ico', '.webmanifest', '.txt']);
const DIST_EXT = new Set([
  '.html', '.js', '.css', '.svg', '.png', '.ico', '.webmanifest', '.txt',
  '.woff', '.woff2', '.ttf',
]);
// 파일 이름으로 의심되는 것
const SUSPICIOUS_NAME = /(pdf|pack|backup|백업|기출|교재|해설|private|secret|\.env)/i;

// 2) 내용 검사 패턴
const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, '개인 키'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS 액세스 키'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'GitHub 토큰'],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/, 'GitHub 토큰'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'API 키(sk-)'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API 키'],
  [/\bxox[abpr]-[A-Za-z0-9-]{10,}/, 'Slack 토큰'],
];
const PATH_PATTERNS = [
  [/[A-Za-z]:\\\\?Users\\\\?[^\\"'\s]+/, 'Windows 사용자 폴더 경로'],
  [/\/Users\/[^/"'\s]+\/(Desktop|Documents|Downloads)/, 'macOS 사용자 폴더 경로'],
  [/\/home\/[a-z_][\w-]*\//, '리눅스 홈 경로'],
  [/\/mnt\/user-data\//, '작업 공간 경로'],
  [/(^|[^\w])private\/(packs|work)/, '비공개 폴더 참조'],
];
// 데이터가 통째로 번들에 들어갔을 때 나타나는 흔적 (현재 정상값: 0 / 5 / 약 2천)
const DATA_LIMITS = [
  [/\bstem["']?\s*:/g, 10, '문제 본문(stem) 데이터'],
  [/\bquestionId["']?\s*:/g, 30, '학습 기록(questionId) 데이터'],
  [/[가-힣]/g, 15000, '한글 글자 수(교재 내용 대량 포함 의심)'],
];
const MAX_FILE_BYTES = 3 * 1024 * 1024;
const TEXT_EXT = new Set(['.html', '.js', '.css', '.svg', '.webmanifest', '.txt', '.ts', '.tsx', '.mjs', '.json']);

function scanText(file, { dataLimits }) {
  const s = readFileSync(file, 'utf8');
  if (s.startsWith('%PDF-')) fail(rel(file), 'PDF 파일');
  for (const [re, label] of SECRET_PATTERNS) if (re.test(s)) fail(rel(file), `${label} 의심 문자열`);
  for (const [re, label] of PATH_PATTERNS) if (re.test(s)) fail(rel(file), label);
  if (/"format"\s*:\s*"exam-(question-pack|study-backup)"/.test(s)) fail(rel(file), '문제 팩/백업 JSON 내용');
  if (dataLimits) {
    for (const [re, max, label] of DATA_LIMITS) {
      const n = (s.match(re) || []).length;
      if (n > max) fail(rel(file), `${label} ${n}건 (허용 ${max})`);
    }
  }
  return s;
}

function checkFolder(dir, allowedExt, dataLimits) {
  const files = walk(dir);
  for (const f of files) {
    const ext = extname(f).toLowerCase();
    const name = rel(f);
    if (!allowedExt.has(ext)) fail(name, `허용되지 않은 파일 형식(${ext || '확장자 없음'})`);
    if (SUSPICIOUS_NAME.test(name.replace(/^(public|dist)\//, ''))) fail(name, '의심되는 파일 이름');
    if (statSync(f).size > MAX_FILE_BYTES) fail(name, `파일이 너무 큼(${statSync(f).size} bytes)`);
    if (TEXT_EXT.has(ext)) scanText(f, { dataLimits });
    else {
      const head = readFileSync(f).subarray(0, 5).toString('latin1');
      if (head === '%PDF-') fail(name, 'PDF 파일');
    }
  }
  return files;
}

// --- public ---
const publicFiles = checkFolder(PUBLIC, PUBLIC_EXT, true);

// --- dist ---
if (!existsSync(join(DIST, 'index.html'))) {
  fail('dist', '빌드 결과물이 없습니다. 먼저 npm run build 를 실행하세요.');
}
const distFiles = checkFolder(DIST, DIST_EXT, true);

// --- src: 비공개 데이터 import 금지 ---
const srcFiles = walk(SRC);
for (const f of srcFiles) {
  const ext = extname(f).toLowerCase();
  if (ext === '.json') fail(rel(f), 'src 안에 JSON 데이터 파일');
  if (!TEXT_EXT.has(ext)) continue;
  const s = scanText(f, { dataLimits: false });
  if (/from\s+['"][^'"]*\.(json|pdf)['"]/.test(s) || /import\(\s*['"][^'"]*\.(json|pdf)['"]/.test(s)) {
    fail(rel(f), 'JSON/PDF 파일 import');
  }
}

// --- 로컬 전용: 실제 문제 팩 문장이 결과물에 들어갔는지 대조 ---
let fingerprintNote = '건너뜀 (private/packs 없음 — CI 환경에서는 정상)';
if (existsSync(PRIVATE_PACKS)) {
  const segs = new Set();
  for (const f of walk(PRIVATE_PACKS).filter((p) => p.endsWith('.json'))) {
    let pack;
    try { pack = JSON.parse(readFileSync(f, 'utf8')); } catch { continue; }
    for (const q of pack.questions ?? []) {
      const texts = [q.stem, q.explanation, ...(q.choices ?? []).map((c) => (typeof c === 'string' ? c : c?.text))];
      for (const t of texts) {
        const clean = String(t ?? '').replace(/\s+/g, ' ').trim();
        for (let i = 0; i + 20 <= clean.length; i += 20) segs.add(clean.slice(i, i + 20));
      }
    }
  }
  let hits = 0;
  for (const f of [...publicFiles, ...distFiles, ...srcFiles]) {
    if (!TEXT_EXT.has(extname(f).toLowerCase())) continue;
    const s = readFileSync(f, 'utf8');
    for (const seg of segs) if (s.includes(seg)) { hits++; fail(rel(f), '실제 문제 팩 문장과 일치하는 내용'); break; }
  }
  fingerprintNote = `문제 팩 문장 ${segs.size}개 조각 대조, 일치 파일 ${hits}개`;
}

console.log(`[check:deploy] public ${publicFiles.length}개, dist ${distFiles.length}개, src ${srcFiles.length}개 파일 검사`);
console.log(`[check:deploy] ${fingerprintNote}`);
if (problems.length) {
  console.error(`[check:deploy] 실패 — ${problems.length}건`);
  for (const p of problems) console.error('  ✗ ' + p);
  process.exit(1);
}
console.log('[check:deploy] 통과 — 비공개 데이터·비밀정보 흔적 없음');
