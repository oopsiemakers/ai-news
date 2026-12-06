// 우당탕 AI 뉴스 — 정적 페이지. data/index.json(날짜 목록) + data/YYYY-MM-DD.json(하루치)
const COLOR = { jieun: 'var(--jieun)', kle: 'var(--kle)', gem: 'var(--gem)' };
const $ = (s) => document.querySelector(s);
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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

const color = (it) => COLOR[it.reader] || 'var(--kle)';
const moreLabel = (it) => (it.media?.type === 'video' ? '▶ 영상 보기' : it.media?.type === 'pdf' ? '📄 원문 자료 보기' : '자세히 보기');

// 목록 카드: 진짜 링크(<a>)라서 새 탭 열기·가운데 클릭도 됨
function card(it) {
  return `<a class="card" href="/?id=${encodeURIComponent(it.id)}" style="--c:${color(it)}" data-id="${esc(it.id)}">
    <span class="badge">${esc(it.section)}</span><h3>${esc(it.title)}</h3><p>${esc(it.summary)}</p>
    <span class="more">${moreLabel(it)} →</span></a>`;
}

function media(m) {
  if (!m) return '';
  if (m.type === 'video') {
    return `<div class="media"><video src="${safeUrl(m.src)}" poster="${safeUrl(m.poster)}" controls muted loop playsinline autoplay preload="metadata"></video></div>
      <p class="credit">${esc(m.credit || '')}</p>`;
  }
  if (m.type === 'pdf') {
    const viewer = `https://docs.google.com/viewer?embedded=true&url=${encodeURIComponent(m.url)}`;
    return `<div class="media"><iframe src="${viewer}" title="원문 PDF" loading="lazy"></iframe></div>
      <p class="credit">${esc(m.credit || '')}${m.page ? ` · 관련 내용은 ${esc(m.page)}쪽` : ''}</p>`;
  }
  return '';
}

function renderHome() {
  $('#detail').hidden = true; $('#today').hidden = false; $('#archive').hidden = false;
  const latest = all[0]?.date;
  const today = all.filter((i) => i.date === latest);
  $('#today').innerHTML = `<h1><span class="hl">오늘의 세 소식</span></h1><div class="date">${esc(latest || '')}</div>${today.map(card).join('')}`;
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
  $('#detail').innerHTML = `<a class="back" href="/">← 오늘의 뉴스</a>
    <div class="card" style="--c:${color(it)};cursor:default"><span class="badge">${esc(it.section)}</span><h3>${esc(it.title)}</h3><p>${esc(it.summary)}</p></div>
    ${media(it.media)}
    <div class="btns">
      <a class="btn" href="${safeUrl(it.source_url)}" target="_blank" rel="noopener" data-click="${esc(it.id)}">원문 보기 ↗</a>
      ${it.short_url ? `<a class="btn sub" href="${safeUrl(it.short_url)}" target="_blank" rel="noopener">쇼츠로 보기 ↗</a>` : ''}
    </div>`;
  hit(it.id, 'view');
}

// 집계: /api/* 가 없으면(1단계) 조용히 무시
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
function go(url) { history.pushState(null, '', url); route(); scrollTo(0, 0); }

document.addEventListener('click', (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // 새 탭 열기는 브라우저에 맡김
  const c = e.target.closest('[data-click]'); if (c) { hit(c.dataset.click, 'click'); return; }
  const back = e.target.closest('a.back, a.brand'); if (back) { e.preventDefault(); go('/'); return; }
  const el = e.target.closest('[data-id]');
  if (el) { e.preventDefault(); go(`/?id=${encodeURIComponent(el.dataset.id)}`); return; }
  const f = e.target.closest('[data-f]');
  if (f) { filter = f.dataset.f; document.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b === f)); renderArchive(); }
});
window.addEventListener('popstate', route);
$('#q').addEventListener('input', () => { if ($('#archive').hidden) go('/'); else renderArchive(); });
load();
