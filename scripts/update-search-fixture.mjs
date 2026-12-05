#!/usr/bin/env node
// Refresh test-fixtures/public-cloud-objects.json.gz from SAP's Cloudification
// Repository. The search regression tests (src/services/search-quality.test.ts)
// run the real search pipeline over this snapshot, so they stay deterministic
// and offline. Refresh it deliberately, then re-run `npm test` and review any
// ranking changes the new data causes.
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const URL_LATEST =
  "https://raw.githubusercontent.com/SAP/abap-atc-cr-cv-s4hc/main/src/objectReleaseInfoLatest.json";
const out = fileURLToPath(new URL("../test-fixtures/public-cloud-objects.json.gz", import.meta.url));

const res = await fetch(URL_LATEST);
if (!res.ok) throw new Error(`GET ${URL_LATEST}: HTTP ${res.status}`);
const json = await res.json();

// Keep only what the loader reads, as compact tuples:
// [tadirObject, tadirObjName, objectType, objectKey, state, softwareComponent, applicationComponent]
const rows = json.objectReleaseInfo.map((e) => [
  e.tadirObject ?? "",
  e.tadirObjName ?? "",
  e.objectType ?? "",
  e.objectKey ?? "",
  e.state ?? "",
  e.softwareComponent ?? "",
  e.applicationComponent ?? "",
]);
rows.sort((a, b) => (a[2] + a[3]).localeCompare(b[2] + b[3]));

const payload = { source: URL_LATEST, fetchedAt: new Date().toISOString().slice(0, 10), rows };
writeFileSync(out, gzipSync(JSON.stringify(payload), { level: 9 }));
console.log(`Wrote ${rows.length} objects to ${out}`);
