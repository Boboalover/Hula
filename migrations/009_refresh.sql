-- Scheduling metadata only. No player statistics or credentials.
CREATE TABLE refresh_attempts (
  guild TEXT NOT NULL, user TEXT NOT NULL, attempted INTEGER NOT NULL,
  retry_after INTEGER NOT NULL, outcome TEXT NOT NULL,
  PRIMARY KEY(guild,user),
  FOREIGN KEY(guild,user) REFERENCES accounts ON DELETE CASCADE
);
CREATE INDEX refresh_last_attempt ON refresh_attempts (guild,attempted);
CREATE TABLE request_windows (
  provider TEXT NOT NULL, called INTEGER NOT NULL, background INTEGER NOT NULL
);
CREATE INDEX request_times ON request_windows(called);
CREATE TABLE provider_pauses (
  provider TEXT PRIMARY KEY, blocked INTEGER NOT NULL, reserved INTEGER NOT NULL
);
