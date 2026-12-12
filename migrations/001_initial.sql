CREATE TABLE guilds (guild TEXT PRIMARY KEY, panel_channel TEXT, panel_message TEXT, lf_channel TEXT, notify_role TEXT);
CREATE TABLE mappings (guild TEXT NOT NULL REFERENCES guilds ON DELETE CASCADE, slot TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(guild,role));
CREATE UNIQUE INDEX active_slot ON mappings(guild,slot) WHERE active=1;
CREATE TABLE accounts (guild TEXT NOT NULL REFERENCES guilds ON DELETE CASCADE, user TEXT NOT NULL, uuid TEXT NOT NULL, ign TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('syncing','active','unlinking')), PRIMARY KEY(guild,user), UNIQUE(guild,uuid));
CREATE TABLE profiles (guild TEXT NOT NULL,user TEXT NOT NULL,stars INTEGER NOT NULL,kills INTEGER NOT NULL,deaths INTEGER NOT NULL,expires INTEGER NOT NULL, PRIMARY KEY(guild,user), FOREIGN KEY(guild,user) REFERENCES accounts ON DELETE CASCADE);
CREATE TABLE reputation (guild TEXT NOT NULL,user TEXT NOT NULL, tags TEXT NOT NULL, checked INTEGER NOT NULL, PRIMARY KEY(guild,user), FOREIGN KEY(guild,user) REFERENCES accounts ON DELETE CASCADE);
CREATE TABLE cooldowns (guild TEXT NOT NULL, user TEXT NOT NULL, command TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY(guild,user,command));
CREATE TABLE notification_preferences (guild TEXT NOT NULL,user TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY(guild,user,role), FOREIGN KEY(guild,user) REFERENCES accounts ON DELETE CASCADE);
