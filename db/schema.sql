-- D1 (2단계에서만). 숫자만 저장: IP·쿠키·로그인 없음.
CREATE TABLE IF NOT EXISTS daily_stat (
  item_id TEXT NOT NULL,
  day     TEXT NOT NULL,
  views   INTEGER NOT NULL DEFAULT 0,
  clicks  INTEGER NOT NULL DEFAULT 0,
  likes   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, day)
);
