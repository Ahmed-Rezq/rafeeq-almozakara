CREATE TABLE visitors (
  id TEXT PRIMARY KEY NOT NULL,
  session_digest TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX visitors_last_seen ON visitors(last_seen_at DESC);
--> statement-breakpoint
CREATE TABLE study_tasks (
  visitor_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  done INTEGER NOT NULL CHECK (done IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (visitor_id, day, id)
);
--> statement-breakpoint
CREATE TABLE study_content (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL);
