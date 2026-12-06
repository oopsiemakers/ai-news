# 우당탕 AI 뉴스 사이트

빌드 없는 정적 사이트. Cloudflare **Workers(static assets)**로 배포, 설정은 `wrangler.jsonc`(배포 폴더 `public/`). `main`에 올리면 자동 배포.

| 경로 | 역할 |
|---|---|
| `public/index.html`, `public/assets/` | 화면(오늘의 세 소식 · 지난 뉴스 검색 · 국내/국외 필터 · 기사 상세 `/?id=…`) |
| `public/data/index.json` | 날짜 목록 `{"dates":[...]}` — 새 날짜를 추가 |
| `public/data/YYYY-MM-DD.json` | 그날 승인본(지은 내보내기 형식) |
| `functions/api/`, `db/schema.sql` | 2단계(아직 배포 안 됨): 조회·클릭 집계, 많이 본 뉴스. Worker main으로 옮기고 D1 바인딩 `DB` 연결 |

검색은 전체 JSON을 브라우저에서 거름. 기사가 수천 건이 되면 Pagefind로 바꿈.
