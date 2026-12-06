// 우당탕 AI 뉴스 — 정적 페이지. data/index.json(날짜 목록) + data/YYYY-MM-DD.json(하루치)
const COLOR = { jieun: 'var(--jieun)', kle: 'var(--kle)', gem: 'var(--gem)' };
const $ = (s) => document.querySelector(s);
const esc = (s = '') => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '#');

let all = [];      // 모든 기사 (date 포함)
let filter = 'all';

async function load() {
  const { dates } = await (await fetch('/data/index.json')).json();
  dates.sort().reverse();
  const days = await Promise.all(dates.map((d) => fetch(`/data/${d}.json`).then((r) => r.json())));
  all = days.flatMap((day) => day.items.map((it) => ({ ...it, date: day.date })));
  route();
}

function card(it) {
  return `<article class="card" style="--c:${COLOR[it.reader] || 'var(--kle)'}" data-id="${esc(it.id)}">
    <span class="badge">${esc(it.section)}</span><h3>${esc(it.title)}</h3><p>${esc(it.summary)}</p></article>`;
}

function renderHome() {
  $('#detail').hidden = true; $('#today').hidden = false; $('#archive').hidden = false;
  const latest = all[0]?.date;
  const today = all.filter((i) => i.date === latest);
  $('#today').innerHTML = `<h1>오늘의 세 소식</h1><div class="date">${esc(latest || '')}</div>${today.map(card).join('')}`;
  renderArchive();
  loadPopular();
}

function renderArchive() {
  const q = $('#q').value.trim().toLowerCase();
  const list = all.filter((i) =>
    (filter === 'all' || i.section.startsWith(filter)) &&
    (!q || `${i.title} ${i.summary} ${i.section}`.toLowerCase().includes(q)));
  $('#archive ul').innerHTML = list.map((i) =>
    `<li data-id="${esc(i.id)}"><span class="date">${esc(i.date)}</span> · ${esc(i.title)}</li>`).join('') || '<li>검색 결과가 없어요.</li>';
}

function renderDetail(id) {
  const it = all.find((i) => i.id === id);
  if (!it) return renderHome();
  $('#today').hidden = true; $('#archive').hidden = true; $('#popular').hidden = true; $('#detail').hidden = false;
  $('#detail').innerHTML = `<a href="/">← 오늘의 뉴스</a>${card(it)}
    <a class="src" href="${safeUrl(it.source_url)}" target="_blank" rel="noopener" data-click="${esc(it.id)}">원문 보기 ↗</a>
    ${it.short_url ? `<br><a class="src" href="${safeUrl(it.short_url)}" target="_blank" rel="noopener">쇼츠로 보기 ↗</a>` : ''}`;
  hit(it.id, 'view');
}

// 집계: /api/hit 가 없으면(첫 버전) 조용히 무시
function hit(id, kind) { fetch('/api/hit', { method: 'POST', body: JSON.stringify({ id, kind }), keepalive: true }).catch(() => {}); }
async function loadPopular() {
  try {
    const r = await fetch('/api/popular'); if (!r.ok) return;
    const top = await r.json(); if (!top.length) return;
    $('#popular ol').innerHTML = top.map((t) => {
      const it = all.find((i) => i.id === t.item_id);
      return it ? `<li data-id="${esc(it.id)}">${esc(it.title)}</li>` : '';
    }).join('');
    $('#popular').hidden = false;
  } catch {}
}

// 기사 고유 주소: /?id=2026-12-06-01
function route() { const id = new URLSearchParams(location.search).get('id'); id ? renderDetail(id) : renderHome(); }
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-click]'); if (c) hit(c.dataset.click, 'click');
  const el = e.target.closest('[data-id]');
  if (el) { history.pushState(null, '', `/?id=${encodeURIComponent(el.dataset.id)}`); route(); scrollTo(0, 0); }
  const f = e.target.closest('[data-f]');
  if (f) { filter = f.dataset.f; document.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b === f)); renderArchive(); }
});
window.addEventListener('popstate', route);
$('#q').addEventListener('input', () => { if (!$('#archive').hidden) renderArchive(); else { history.pushState(null, '', '/'); route(); } });
load();
