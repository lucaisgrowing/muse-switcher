#!/usr/bin/env node
/**
 * Generates src/renderer/i18n-dom-ko.ts from EN→KO map + ZH-specific overrides.
 * Run: node scripts/build-i18n-dom-ko.mjs
 */
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const enKo = JSON.parse(
  fs.readFileSync(path.join(__dirname, "en-ko-map.json"), "utf8")
);
const zhOverride = JSON.parse(
  fs.readFileSync(path.join(__dirname, "zh-ko-overrides.json"), "utf8")
);

const domSrc = fs.readFileSync(path.join(root, "src/renderer/i18n-dom.ts"), "utf8");
const start = domSrc.indexOf("const EXACT_PHRASES");
const end = domSrc.indexOf("const REGEX_RULES");
let chunk = domSrc.slice(start, end);
chunk = chunk.replace(/const EXACT_PHRASES:\s*Record<string,\s*string>\s*=/, "var EXACT_PHRASES =");
const sandbox = {};
vm.runInNewContext(chunk, sandbox);
const exactKeys = Object.keys(sandbox.EXACT_PHRASES);

const biPairs = JSON.parse(fs.readFileSync("/tmp/bi-pairs.json", "utf8"));
const pairs = { ...biPairs, ...sandbox.EXACT_PHRASES };

function koFor(zh, en) {
  if (zhOverride[zh]) return zhOverride[zh];
  const ko = enKo[en];
  if (ko) return ko;
  throw new Error(`Missing KO for en=${JSON.stringify(en)} zh=${JSON.stringify(zh)}`);
}

const EXACT_PHRASES_KO = {};
for (const zh of exactKeys) {
  EXACT_PHRASES_KO[zh] = koFor(zh, pairs[zh] ?? sandbox.EXACT_PHRASES[zh]);
}
for (const [zh, en] of Object.entries(biPairs)) {
  if (!(zh in EXACT_PHRASES_KO)) EXACT_PHRASES_KO[zh] = koFor(zh, en);
}

const regexStart = domSrc.indexOf("const REGEX_RULES");
const regexEnd = domSrc.indexOf("function localizeEmbeddedUnits");
let regexChunk = domSrc.slice(regexStart, regexEnd);
regexChunk = regexChunk.replace(
  /const REGEX_RULES:\s*Array<\[RegExp,\s*string\]>\s*=/,
  "var REGEX_RULES ="
);
const rs = {};
vm.runInNewContext(regexChunk, rs);
const REGEX_RULES = rs.REGEX_RULES;

const regexKoMap = JSON.parse(
  fs.readFileSync(path.join(__dirname, "regex-ko-map.json"), "utf8")
);
const REGEX_RULES_KO = REGEX_RULES.map(([re, enRepl]) => {
  const key = re.source + "\0" + enRepl;
  const ko = regexKoMap[key];
  if (!ko) throw new Error(`Missing regex KO for ${re.source} => ${enRepl}`);
  return [re, ko];
});

function escapeForTs(s) {
  return JSON.stringify(s);
}

function formatRecord(obj) {
  const lines = Object.entries(obj).map(([k, v]) => `  ${escapeForTs(k)}: ${escapeForTs(v)},`);
  return `export const EXACT_PHRASES_KO: Record<string, string> = {\n${lines.join("\n")}\n};\n`;
}

function formatRegexRules(rules) {
  const lines = rules.map(([re, repl]) => `  [${re.toString()}, ${escapeForTs(repl)}],`);
  return `export const REGEX_RULES_KO: Array<[RegExp, string]> = [\n${lines.join("\n")}\n];\n`;
}

const localizeFn = `const KO_MONTHS = [
  "1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월",
];

export function localizeEmbeddedUnitsKo(text: string): string {
  if (!/[\\u4e00-\\u9fff]/.test(text)) return text;
  let out = text;
  out = out.replace(/(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日/g, (_m, mo, day) => {
    const idx = Number(mo) - 1;
    const mon = idx >= 0 && idx < 12 ? KO_MONTHS[idx] : \`\${mo}월\`;
    return \`\${mon} \${day}일\`;
  });
  out = out.replace(/([\\d.]+)\\s*亿\\s*个?\\s*词元/g, (_m, num) => {
    const b = Number(num) / 10;
    const fmt = Number.isFinite(b) ? (Number.isInteger(b) ? String(b) : b.toFixed(1).replace(/\\.0$/, "")) : num;
    return \`\${fmt}B 토큰\`;
  });
  out = out.replace(/([\\d.]+)\\s*万\\s*个?\\s*词元/g, (_m, num) => {
    const n = Number(num);
    if (!Number.isFinite(n)) return \`\${num}0K 토큰\`;
    if (n >= 100) return \`\${(n / 100).toFixed(1).replace(/\\.0$/, "")}M 토큰\`;
    return \`\${(n * 10).toFixed(0)}K 토큰\`;
  });
  out = out.replace(/([\\d.,]+)\\s*个?\\s*词元/g, "$1 토큰");
  out = out.replace(/明天/g, "내일").replace(/今天/g, "오늘");
  return out;
}
`;

const outPath = path.join(root, "src/renderer/i18n-dom-ko.ts");
const banner = `/**
 * Korean UI localization for Muse Switcher desktop shell (DOM pass).
 * Keys are Chinese source strings; values are Korean UI text.
 */

`;
const body =
  banner +
  formatRecord(EXACT_PHRASES_KO) +
  "\n" +
  formatRegexRules(REGEX_RULES_KO) +
  "\n" +
  localizeFn;

fs.writeFileSync(outPath, body, "utf8");
console.log(
  `Wrote ${outPath}: EXACT_PHRASES_KO=${Object.keys(EXACT_PHRASES_KO).length}, REGEX=${REGEX_RULES_KO.length}`
);