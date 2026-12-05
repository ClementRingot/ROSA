#!/usr/bin/env node
// Check sap_abbreviation_dictionary.json against SAP's live Cloudification
// Repository data (public cloud, BTP and private cloud latest):
//   - every abbreviation occurs in at least one real object name;
//   - every confounder occurs in at least one real object name;
//   - word_to_abbreviations only lists abbreviations of abbreviation_to_word;
//   - each confounder contains its abbreviation.
// Exits 1 on any problem. With --contexts ABBR[,ABBR…], also prints the most
// frequent contexts of those abbreviations, to spot new confounders.
//
//   node scripts/check-abbreviation-dictionary.mjs
//   node scripts/check-abbreviation-dictionary.mjs --contexts EXT,CAL
import { readFileSync } from "node:fs";

const BASE = "https://raw.githubusercontent.com/SAP/abap-atc-cr-cv-s4hc/main/src";
const FILES = ["objectReleaseInfoLatest.json", "objectReleaseInfo_BTPLatest.json", "objectReleaseInfo_PCELatest.json"];

const dict = JSON.parse(readFileSync(new URL("../sap_abbreviation_dictionary.json", import.meta.url), "utf8"));
const a2w = dict.abbreviation_to_word;
const w2a = dict.word_to_abbreviations;
const confounders = dict.abbreviation_confounders ?? {};

const names = new Set();
for (const f of FILES) {
  const res = await fetch(`${BASE}/${f}`);
  if (!res.ok) throw new Error(`GET ${f}: HTTP ${res.status}`);
  for (const e of (await res.json()).objectReleaseInfo ?? []) {
    names.add(String(e.objectKey || e.tadirObjName).toUpperCase());
  }
}
const all = [...names];
const count = (s) => all.reduce((n, name) => n + (name.includes(s) ? 1 : 0), 0);

const problems = [];
for (const [abbr, word] of Object.entries(a2w)) {
  if (abbr !== abbr.toUpperCase()) problems.push(`${abbr}: abbreviation must be upper case`);
  if (count(abbr) === 0) problems.push(`${abbr} (${word}): occurs in no object name`);
}
for (const [word, abbrs] of Object.entries(w2a)) {
  if (word !== word.toLowerCase()) problems.push(`${word}: word must be lower case`);
  for (const a of abbrs) if (!(a in a2w)) problems.push(`${word} → ${a}: missing from abbreviation_to_word`);
}
for (const [abbr, list] of Object.entries(confounders)) {
  if (!(abbr in a2w)) problems.push(`confounders of ${abbr}: not an abbreviation`);
  for (const c of list) {
    if (!c.includes(abbr)) problems.push(`confounder ${c} does not contain ${abbr}`);
    else if (count(c) === 0) problems.push(`confounder ${c} (${abbr}): occurs in no object name`);
  }
}

const i = process.argv.indexOf("--contexts");
if (i !== -1) {
  for (const abbr of (process.argv[i + 1] ?? "").split(",").filter(Boolean)) {
    const ctx = new Map();
    for (const n of all) {
      for (let k = n.indexOf(abbr); k !== -1; k = n.indexOf(abbr, k + 1)) {
        const c = n.slice(Math.max(0, k - 3), k).toLowerCase() + abbr + n.slice(k + abbr.length, k + abbr.length + 3).toLowerCase();
        ctx.set(c, (ctx.get(c) ?? 0) + 1);
      }
    }
    const top = [...ctx].sort((a, b) => b[1] - a[1]).slice(0, 25);
    console.log(`${abbr}: ${top.map(([c, n]) => `${c}:${n}`).join(", ")}`);
  }
}

console.log(`${Object.keys(a2w).length} abbreviations, ${Object.keys(confounders).length} with confounders, checked against ${all.length} object names`);
if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log("✓ dictionary consistent with SAP data");
