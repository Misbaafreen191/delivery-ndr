CREATE TABLE IF NOT EXISTS cases (id TEXT PRIMARY KEY, awb TEXT UNIQUE NOT NULL, contact TEXT NOT NULL, token TEXT UNIQUE NOT NULL, rev INTEGER NOT NULL, due INTEGER NOT NULL, wake INTEGER NOT NULL, source TEXT NOT NULL, body TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cases_contact ON cases(contact);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cases_due ON cases(due);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cases_wake ON cases(wake);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS stops (contact TEXT PRIMARY KEY, at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT NOT NULL);
