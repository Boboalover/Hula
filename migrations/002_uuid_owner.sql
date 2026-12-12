CREATE INDEX accounts_by_uuid ON accounts(uuid, user);

-- The same owner can verify in several guilds. A guild's moderators can only
-- release the association they administer.
CREATE TRIGGER require_consistent_uuid_owner
BEFORE INSERT ON accounts
WHEN EXISTS (SELECT 1 FROM accounts WHERE uuid = NEW.uuid AND user <> NEW.user)
BEGIN
  SELECT RAISE(IGNORE);
END;

