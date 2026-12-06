# 우당탕 AI 뉴스 사이트 (소담 준비본, 12/06)

빌드 없는 정적 사이트. Cloudflare Pages 설정: **빌드 명령 비움, 출력 폴더 `/`**.

| 경로 | 역할 |
|---|---|
| `index.html`, `assets/` | 화면(오늘의 세 소식 · 지난 뉴스 검색 · 국내/국외 필터 · 기사 상세 `/?id=…`) |
| `data/index.json` | 날짜 목록 `{"dates":[...]}` — 지은 내보내기가 새 날짜를 추가 |
| `data/YYYY-MM-DD.json` | 지은 `preview.json`과 같은 형식(승인본만) |
| `functions/api/` | 2단계: D1 바인딩 `DB`가 있을 때만 조회·클릭 집계, 많이 본 뉴스 |
| `db/schema.sql` | D1 테이블 |

1단계(지금): 정적 + Cloudflare Web Analytics. 함수는 D1 없으면 아무 일도 안 함.
2단계: D1 만들고 `schema.sql` 실행, Pages 설정에서 바인딩 `DB` 연결.

검색은 지금 전체 JSON을 읽어 브라우저에서 거름. 기사가 수천 건이 되면 Pagefind로 바꿈.
디자인은 제린 시안이 나오면 `style.css`만 교체.
