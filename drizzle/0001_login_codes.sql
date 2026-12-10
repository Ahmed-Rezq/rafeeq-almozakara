ALTER TABLE visitors ADD COLUMN login_code_digest TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX visitors_login_code_digest ON visitors(login_code_digest);
--> statement-breakpoint
CREATE TABLE visitor_sessions (
  session_digest TEXT PRIMARY KEY NOT NULL,
  visitor_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE
);
