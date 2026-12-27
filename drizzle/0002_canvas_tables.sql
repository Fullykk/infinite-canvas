DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE projects (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, viewport TEXT NOT NULL DEFAULT '{"x":0,"y":0,"zoom":1}', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE nodes (id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', x REAL NOT NULL DEFAULT 0, y REAL NOT NULL DEFAULT 0, w REAL NOT NULL DEFAULT 280, h REAL NOT NULL DEFAULT 200, content TEXT NOT NULL DEFAULT '', blob_key TEXT, mime TEXT, prompt TEXT NOT NULL DEFAULT '', params TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'idle', group_id TEXT, color TEXT, z INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE edges (id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, source_id TEXT NOT NULL, target_id TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE assets (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, type TEXT NOT NULL, blob_key TEXT NOT NULL, mime TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '', prompt TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE history (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, kind TEXT NOT NULL, prompt TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'done', detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
