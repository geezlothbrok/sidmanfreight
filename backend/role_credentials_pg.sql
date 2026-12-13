-- Lets the two fixed accounts (manager, finance) change their own password from
-- the portal (profile menu -> Account Settings). Until now their only password
-- was the bcrypt hash in MANAGER_PASSWORD_HASH / FINANCE_PASSWORD_HASH.
--
-- base_hash records which server hash was in force when the password was
-- changed. If the server hash is later rotated (the "forgot password" route:
-- make_password_hash.sh, then update the env var), the stored row no longer
-- matches and login falls back to the server hash, so the owner can never be
-- locked out by a forgotten portal password.
--
-- Safe to run more than once. The API also creates the table on first use.
CREATE TABLE IF NOT EXISTS role_credentials (
    email         VARCHAR(150) PRIMARY KEY,
    password_hash TEXT         NOT NULL,
    base_hash     TEXT         NOT NULL,
    updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
