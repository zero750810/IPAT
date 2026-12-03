-- 後台個人帳號（ZER-1683）。刪掉一列＝撤銷該人的後台權限。
-- email：登入名，存小寫去空白（過渡用的共用帳號是非 Email 的 admin）。
-- hash_type：pbkdf2 = 新站雜湊；firebase-scrypt = 舊站雜湊，首次登入成功後改存 pbkdf2。
CREATE TABLE admins (
  email TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  hash_type TEXT NOT NULL CHECK (hash_type IN ('pbkdf2', 'firebase-scrypt')),
  firebase_salt TEXT,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);
