#!/usr/bin/env node
/**
 * AI/IT 뉴스용 자가발전 수집처 확장 모듈 (무의존성 Node 20+)
 * - Hacker News Top Stories + 공식 AI/IT 도메인 빈도 분석으로 신규 공식 블로그 RSS 후보를 자동 제안
 * - 기존 4090 AutoCollect 소스 리스트에 합쳐서 사용 가능
 */
import fs from "node:fs";
import path from "node:path";

const DEFAULT_SEEDS = [
  { name: "OpenAI News", rss: "https://openai.com/news/rss.xml", section: "국외" },
  { name: "Google AI Blog", rss: "https://blog.google/technology/ai/rss/", section: "국외" },
  { name: "Hugging Face Blog", rss: "https://huggingface.co/blog/feed.xml", section: "국외" },
  { name: "Cloudflare Blog", rss: "https://blog.cloudflare.com/rss/", section: "국외" },
  { name: "GeekNews (KR)", rss: "https://news.hada.io/rss/news", section: "국내" },
];

const IGNORE_DOMAINS = new Set([
  "github.com", "youtube.com", "youtu.be", "x.com", "twitter.com", "reddit.com", "arxiv.org",
]);

async function probeRssForDomain(domain) {
  const candidates = [
    `https://${domain}/rss.xml`,
    `https://${domain}/feed.xml`,
    `https://${domain}/feed`,
    `https://${domain}/blog/rss.xml`,
  ];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) continue;
      const head = (await res.text()).slice(0, 400);
      if (head.includes("<rss") || head.includes("<feed")) {
        return url;
      }
    } catch {
      // ignore unreachable
    }
  }
  return null;
}

async function discoverFromHackerNews(limit = 30) {
  const idsRes = await fetch("https://hacker-news.firebaseio.com/v0/topstories.json");
  const ids = (await idsRes.json()).slice(0, limit);
  const domainHits = new Map();

  for (const id of ids) {
    try {
      const r = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
      const item = await r.json();
      if (!item?.url || !item?.title) continue;
      if (!/(ai|llm|model|gpu|claude|gemini|openai|agent|code|dev|tech|chip)/i.test(item.title)) continue;
      const host = new URL(item.url).hostname.replace(/^www\./, "");
      if (IGNORE_DOMAINS.has(host)) continue;
      domainHits.set(host, (domainHits.get(host) || 0) + (item.score || 1));
    } catch {
      // skip item
    }
  }

  const ranked = [...domainHits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const discovered = [];
  for (const [domain, score] of ranked) {
    const rss = await probeRssForDomain(domain);
    if (rss) {
      discovered.push({
        name: domain,
        rss,
        section: "국외",
        auto_discovered: true,
        discovery_score: score,
        discovered_at: new Date().toISOString().slice(0, 10),
      });
    }
  }
  return discovered;
}

async function main() {
  const outPath = path.resolve(process.argv[2] || "news-sources.json");
  const existing = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, "utf8"))
    : { sources: DEFAULT_SEEDS };

  const existingUrls = new Set((existing.sources || []).map((s) => s.rss));
  const newlyFound = await discoverFromHackerNews(30);
  let added = 0;

  for (const cand of newlyFound) {
    if (!existingUrls.has(cand.rss)) {
      existing.sources.push(cand);
      existingUrls.add(cand.rss);
      added++;
    }
  }
  existing.updated_at = new Date().toISOString();
  fs.writeFileSync(outPath, JSON.stringify(existing, null, 2) + "\n", "utf8");
  console.log(`[discover-news] 신규 RSS 소스 ${added}건 추가 (총 ${existing.sources.length}건) -> ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
