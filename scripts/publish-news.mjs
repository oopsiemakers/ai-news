#!/usr/bin/env node
/**
 * Zero-dependency Studio Approved JSON -> oopsiemakers/ai-news publisher (Node 20+)
 *
 * Modes:
 *   --dry-run                  변환·검증만 수행하고 쓰기/푸시 안 함
 *   --repo-dir <path>          로컬 저장소의 public/data/에 파일 기록
 *   --push-github-app          GitHub App 1시간 Installation Token으로 단일 커밋 푸시
 *                              (전역 gh auth / wrangler login / 개인 git config 불필요)
 *
 * Required env for --push-github-app:
 *   GH_APP_ID, GH_APP_INSTALLATION_ID, GH_APP_PRIVATE_KEY_PATH (or GH_APP_PRIVATE_KEY_PEM),
 *   GH_REPO (default: oopsiemakers/ai-news), GH_BRANCH (default: main)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isValidHttpUrl, scanPii, validateDailyPayload } from "./validate-data.mjs";

function parseArgs(argv) {
  const args = { dryRun: false, pushGithubApp: false, input: "", repoDir: "" };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--push-github-app") args.pushGithubApp = true;
    else if (a === "--input") args.input = argv[++i] || "";
    else if (a === "--repo-dir") args.repoDir = argv[++i] || "";
  }
  return args;
}

function normalizeDate(rawDate) {
  if (!rawDate) return "";
  const s = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return "";
}

function isApprovedStudioJson(studio) {
  if (studio.approved === true || studio.final_approved === true || studio.site_approved === true) return true;
  if (typeof studio.status === "string" && ["approved", "ready", "published"].includes(studio.status.toLowerCase())) {
    return true;
  }
  if (studio.approval?.approved === true) return true;
  return false;
}

function sanitizeSummary(text, maxLen = 420) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

/**
 * [에이전트 매핑 포인트]
 * 실제 Studio 승인본 JSON과 기존 public/data/2026-12-06.json의 키 이름이 다를 경우
 * 이 함수 내부 매핑만 조정하면 전체 검증/발행 파이프라인이 그대로 동작합니다.
 */
// 우당탕 Studio 승인본(ep.json) → 사이트 public/data/YYYY-MM-DD.json (2026-12-06.json과 같은 형식)
// Studio: intro[{section, headline, site?}], cuts[{id, speaker, section, card, caption_ko, sources:[key]}], sources{key:{name,url}}
// 사이트: items[{id, section, title, summary, reader, source_url, media?}]
//   - 기사 1건 = intro 한 줄(분류 하나). 사람이 다듬은 값이 있으면 intro[i].site.{title,summary,media,reader}가 우선.
//   - title: site.title > 그 분류 첫 컷 card(물음표로 끝나면 건너뜀) > intro.headline
//   - summary: site.summary > 그 분류에서 지은(jip) 대사 중 물음표 없는 첫 문장들(최대 2문장) > 그 분류 대사 첫 2문장
//   - reader: site.reader > 그 분류 대사가 가장 많은 단원 (jip→jieun, kle, gem)
//   - source_url: site.source_url > 그 분류 첫 컷 sources[0]의 url
const READER = { jip: "jieun", kle: "kle", gem: "gem" };
function mapStudioToSiteItems(studio, dateStr) {
  const intro = Array.isArray(studio.intro) ? studio.intro : [];
  const cuts = (studio.cuts || []).filter(Boolean);
  const CHAT = /(자랑|언니|저도|제 |저한테|세 가지|시작해요|여러분|잠깐|둘 다|그리고 )/;
  const src = studio.sources && typeof studio.sources === "object" ? studio.sources : {};
  const sents = (t) => (String(t || "").match(/[^.?!]+[.?!]+s*|[^.?!]+$/g) || []).map((x) => x.trim()).filter(Boolean);
  const items = [];
  intro.forEach((it, idx) => {
    const site = it.site || {};
    const inSec = cuts.filter((c) => c.section === it.section);
    const firstSrcKey = inSec.find((c) => Array.isArray(c.sources) && c.sources.length)?.sources?.[0];
    const sourceUrl = site.source_url || src[firstSrcKey]?.url || "";
    if (!isValidHttpUrl(sourceUrl)) return;
    const cardTitle = inSec.map((c) => c.card).find((t) => t && !/[?？]$/.test(t));
    const title = String(site.title || cardTitle || it.headline || "").trim();
    const jipLines = inSec.filter((c) => c.speaker === "jip").flatMap((c) => sents(c.caption_ko)).filter((s) => !/[?？]$/.test(s) && !CHAT.test(s));
    const anyLines = inSec.flatMap((c) => sents(c.caption_ko)).filter((s) => !/[?？]$/.test(s) && !CHAT.test(s));
    if (!site.summary) console.log(`[WARN] ${it.section}: site.summary 없음 → 대사에서 자동 요약(사람 확인 권장)`);
    const summary = sanitizeSummary(site.summary || (jipLines.length ? jipLines : anyLines).slice(0, 2).join(" "), 420);
    if (!title || !summary) return;
    const counts = {}; for (const c of inSec) counts[c.speaker] = (counts[c.speaker] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const item = { id: `${dateStr}-${String(idx + 1).padStart(2, "0")}`, section: it.section || "국외", title, summary,
      reader: site.reader || READER[top] || "jieun", source_url: sourceUrl };
    if (site.media && typeof site.media === "object") item.media = site.media;
    items.push(item);
  });
  return items;
}

function mergeIndexDates(existingIndex, newDate) {
  const prev = Array.isArray(existingIndex?.dates) ? existingIndex.dates : [];
  const merged = [...new Set([...prev, newDate])].sort((a, b) => b.localeCompare(a));
  return { dates: merged };
}

function base64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function createGithubAppJwt(appId, privateKeyPem) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: String(appId) }));
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign("RSA-SHA256", Buffer.from(signingInput), privateKeyPem);
  return `${signingInput}.${base64url(sig)}`;
}

async function ghRequest(url, token, method = "GET", body = null) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "oopsiemakers-ai-news-publisher/1.0",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`GitHub API ${method} ${url} failed (${res.status}): ${txt}`);
  }
  return res.json();
}

async function getInstallationToken() {
  const appId = process.env.GH_APP_ID;
  const installationId = process.env.GH_APP_INSTALLATION_ID;
  const pemPath = process.env.GH_APP_PRIVATE_KEY_PATH;
  const pemInline = process.env.GH_APP_PRIVATE_KEY_PEM;

  if (!appId || !installationId || (!pemPath && !pemInline)) {
    throw new Error("Missing GH_APP_ID / GH_APP_INSTALLATION_ID / GH_APP_PRIVATE_KEY_PATH");
  }
  const pem = pemInline || fs.readFileSync(pemPath, "utf8");
  const jwt = createGithubAppJwt(appId, pem);
  const data = await ghRequest(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    jwt,
    "POST"
  );
  return data.token;
}

async function pushFilesAtomicViaGithubApp(dateStr, dailyPayload) {
  const repo = process.env.GH_REPO || "oopsiemakers/ai-news";
  const branch = process.env.GH_BRANCH || "main";
  const token = await getInstallationToken();
  const apiBase = `https://api.github.com/repos/${repo}`;

  const ref = await ghRequest(`${apiBase}/git/ref/heads/${branch}`, token);
  const headSha = ref.object.sha;
  const headCommit = await ghRequest(`${apiBase}/git/commits/${headSha}`, token);
  const baseTreeSha = headCommit.tree.sha;

  let existingIndex = { dates: [] };
  try {
    const idxFile = await ghRequest(`${apiBase}/contents/public/data/index.json?ref=${branch}`, token);
    existingIndex = JSON.parse(Buffer.from(idxFile.content, "base64").toString("utf8"));
  } catch {
    existingIndex = { dates: [] };
  }
  const nextIndex = mergeIndexDates(existingIndex, dateStr);

  const dailyBlob = await ghRequest(`${apiBase}/git/blobs`, token, "POST", {
    content: JSON.stringify(dailyPayload, null, 2) + "\n",
    encoding: "utf-8",
  });
  const indexBlob = await ghRequest(`${apiBase}/git/blobs`, token, "POST", {
    content: JSON.stringify(nextIndex, null, 2) + "\n",
    encoding: "utf-8",
  });

  const newTree = await ghRequest(`${apiBase}/git/trees`, token, "POST", {
    base_tree: baseTreeSha,
    tree: [
      { path: `public/data/${dateStr}.json`, mode: "100644", type: "blob", sha: dailyBlob.sha },
      { path: "public/data/index.json", mode: "100644", type: "blob", sha: indexBlob.sha },
    ],
  });

  const newCommit = await ghRequest(`${apiBase}/git/commits`, token, "POST", {
    message: `chore(news): publish approved news for ${dateStr}`,
    tree: newTree.sha,
    parents: [headSha],
    author: { name: "oopsiemakers-bot", email: "bot@oopsiemakers.invalid" },
    committer: { name: "oopsiemakers-bot", email: "bot@oopsiemakers.invalid" },
  });

  await ghRequest(`${apiBase}/git/refs/heads/${branch}`, token, "PATCH", {
    sha: newCommit.sha,
    force: false,
  });

  return { commitSha: newCommit.sha, datesCount: nextIndex.dates.length };
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.input || !fs.existsSync(args.input)) {
    console.error("Usage: node scripts/publish-news.mjs --input <approved.json> [--dry-run | --repo-dir <dir> | --push-github-app]");
    process.exit(1);
  }

  const studio = JSON.parse(fs.readFileSync(args.input, "utf8"));

  if (!isApprovedStudioJson(studio)) {
    console.log("[SKIP] 승인 플래그(approved: true)가 없어 배포하지 않습니다.");
    process.exit(0);
  }

  const dateStr = normalizeDate(studio.date);
  if (!dateStr) {
    console.error("[FAIL] 승인본 JSON에 유효한 date(YYYY-MM-DD 또는 YYYYMMDD)가 없습니다.");
    process.exit(1);
  }

  const items = mapStudioToSiteItems(studio, dateStr);
  if (items.length === 0) {
    console.log(`[SKIP] ${dateStr}: 유효한 원문 링크를 가진 기사가 0건이라 빈 날을 건너뜁니다.`);
    process.exit(0);
  }

  const dailyPayload = { date: dateStr, items };

  const errors = validateDailyPayload(dailyPayload);
  if (errors.length > 0) {
    console.error("[FAIL] 스키마/보안 검증 실패로 배포를 중단합니다:");
    errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }

  const pii = scanPii(dailyPayload);
  if (pii.length > 0) {
    console.error("[FAIL] 개인정보/로컬경로 검출:", pii);
    process.exit(1);
  }

  console.log(`[OK] ${dateStr} 변환·검증 완료 (${items.length}건)`);

  if (args.dryRun) {
    console.log(JSON.stringify(dailyPayload, null, 2));
    return;
  }

  if (args.repoDir) {
    const dataDir = path.join(args.repoDir, "public", "data");
    fs.mkdirSync(dataDir, { recursive: true });
    const dayPath = path.join(dataDir, `${dateStr}.json`);
    const indexPath = path.join(dataDir, "index.json");
    const existingIndex = fs.existsSync(indexPath)
      ? JSON.parse(fs.readFileSync(indexPath, "utf8"))
      : { dates: [] };
    const nextIndex = mergeIndexDates(existingIndex, dateStr);

    fs.writeFileSync(dayPath, JSON.stringify(dailyPayload, null, 2) + "\n", "utf8");
    fs.writeFileSync(indexPath, JSON.stringify(nextIndex, null, 2) + "\n", "utf8");
    console.log(`[LOCAL WRITE] ${dayPath} 및 ${indexPath} 갱신 완료.`);
  }

  if (args.pushGithubApp) {
    const result = await pushFilesAtomicViaGithubApp(dateStr, dailyPayload);
    console.log(`[PUSHED] commit=${result.commitSha}, total_dates=${result.datesCount}`);
  }
}

main().catch((err) => {
  console.error("[ERROR]", err.message);
  process.exit(1);
});
