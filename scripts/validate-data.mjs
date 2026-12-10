#!/usr/bin/env node
/**
 * Zero-dependency validator for oopsiemakers/ai-news public/data/*
 * Usage: node scripts/validate-data.mjs [--data-dir ./public/data]
 */
import fs from "node:fs";
import path from "node:path";

const PII_PATTERNS = [
  { name: "email", regex: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i },
  { name: "windows_path", regex: /\b[A-Za-z]:\\(?:Users|내 드라이브|ORW-Share|Documents|Desktop)[^\s"']*/i },
  { name: "unix_home_path", regex: /\/(?:Users|home)\/[A-Za-z0-9._-]+\// },
  { name: "kr_phone", regex: /\b01[016789]-?\d{3,4}-?\d{4}\b/ },
];

export function scanPii(obj) {
  const serialized = JSON.stringify(obj);
  const hits = [];
  for (const p of PII_PATTERNS) {
    const m = serialized.match(p.regex);
    if (m) hits.push({ type: p.name, sample: m[0].slice(0, 32) });
  }
  return hits;
}

export function isValidHttpUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateDailyPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object") {
    return ["Root payload must be a JSON object"];
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.date || "")) {
    errors.push(`Invalid date format: ${payload.date}`);
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    errors.push("items must be a non-empty array");
  } else {
    const ids = new Set();
    payload.items.forEach((item, idx) => {
      const prefix = `items[${idx}]`;
      if (!item.id || typeof item.id !== "string") errors.push(`${prefix}: missing id`);
      if (ids.has(item.id)) errors.push(`${prefix}: duplicate id ${item.id}`);
      ids.add(item.id);
      if (!item.title || typeof item.title !== "string") errors.push(`${prefix}: missing title`);
      if (!item.summary || typeof item.summary !== "string") errors.push(`${prefix}: missing summary`);
      if (typeof item.summary === "string" && item.summary.length > 900) {
        errors.push(`${prefix}: summary too long (${item.summary.length} chars) — avoid copying full article`);
      }
      if (!isValidHttpUrl(item.source_url)) {
        errors.push(`${prefix}: invalid or missing source_url`);
      }
    });
  }

  const piiHits = scanPii(payload);
  for (const h of piiHits) {
    errors.push(`PII/local-path detected (${h.type}): ${h.sample}`);
  }
  return errors;
}

function runCli() {
  const idxArg = process.argv.indexOf("--data-dir");
  const dataDir = idxArg !== -1 ? process.argv[idxArg + 1] : path.resolve("public/data");

  const indexPath = path.join(dataDir, "index.json");
  if (!fs.existsSync(indexPath)) {
    console.error(`[FAIL] index.json not found at ${indexPath}`);
    process.exit(1);
  }

  const indexJson = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  if (!Array.isArray(indexJson.dates)) {
    console.error("[FAIL] index.json must contain a 'dates' array");
    process.exit(1);
  }

  const sorted = [...new Set(indexJson.dates)].sort((a, b) => b.localeCompare(a));
  if (JSON.stringify(sorted) !== JSON.stringify(indexJson.dates)) {
    console.error("[FAIL] index.json dates must be deduplicated and sorted newest-first");
    process.exit(1);
  }

  let hasError = false;
  for (const d of indexJson.dates) {
    const dayPath = path.join(dataDir, `${d}.json`);
    if (!fs.existsSync(dayPath)) {
      console.error(`[FAIL] Missing daily file for index date: ${d}.json`);
      hasError = true;
      continue;
    }
    const payload = JSON.parse(fs.readFileSync(dayPath, "utf8"));
    const errors = validateDailyPayload(payload);
    if (errors.length) {
      console.error(`[FAIL] ${d}.json:`);
      errors.forEach((e) => console.error(`  - ${e}`));
      hasError = true;
    } else {
      console.log(`[OK] ${d}.json (${payload.items.length} items)`);
    }
  }

  if (hasError) process.exit(1);
  console.log(`[PASS] All ${indexJson.dates.length} daily news files validated.`);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("validate-data.mjs")) {
  runCli();
}
