-- 文章專區：由管理員在後台新增、上架。
-- published：0 = 草稿或已下架（公開頁看不到），1 = 上架中。
-- published_at：第一次上架的時間，之後修改、下架再上架都不變；NULL = 從沒上架過。
CREATE TABLE articles (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_articles_public ON articles(published, published_at DESC);
