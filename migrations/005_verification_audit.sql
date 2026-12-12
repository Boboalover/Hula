ALTER TABLE accounts ADD COLUMN method TEXT NOT NULL DEFAULT 'legacy' CHECK(method IN ('automatic','manual','legacy'));
ALTER TABLE accounts ADD COLUMN approved_by TEXT;
ALTER TABLE accounts ADD COLUMN verified_at INTEGER;
ALTER TABLE accounts ADD COLUMN reason TEXT;
