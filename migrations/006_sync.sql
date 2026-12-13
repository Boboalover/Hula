CREATE TABLE sync_status (
  guild TEXT NOT NULL, user TEXT NOT NULL,
  synced INTEGER, expected TEXT, nickname TEXT, reputation TEXT,
  failed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(guild,user),
  FOREIGN KEY(guild,user) REFERENCES accounts ON DELETE CASCADE
);
