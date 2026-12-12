CREATE TABLE lf_notifications (
  guild TEXT NOT NULL REFERENCES guilds ON DELETE CASCADE,
  metric TEXT NOT NULL CHECK (metric IN ('stars','fkdr')),
  minimum REAL NOT NULL CHECK (minimum >= 0),
  role TEXT NOT NULL,
  PRIMARY KEY (guild,metric,minimum),
  UNIQUE (guild,role)
);
