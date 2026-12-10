-- Execute only on Neon v25-development (br-hidden-frog-bi6hdj7t), pakkom_analytics.
-- Bind $1 to the approved application-admin UUID and $2 to its email.
-- This operation reads managed identity state and writes only pakkom_v25.accounts.
WITH eligible AS (
  SELECT u.id
  FROM neon_auth."user" u
  WHERE current_database() = 'pakkom_analytics'
    AND u.id = $1::uuid
    AND lower(u.email) = lower($2::text)
    AND u.role = 'user'
    AND u."emailVerified" IS TRUE
    AND EXISTS (
      SELECT 1 FROM neon_auth.account a
      WHERE a."userId" = u.id AND a."providerId" = 'credential' AND a.password IS NOT NULL
    )
), inserted AS (
  INSERT INTO pakkom_v25.accounts(auth_id, role, active)
  SELECT id, 'admin', true FROM eligible
  ON CONFLICT (auth_id) DO NOTHING
  RETURNING auth_id
)
SELECT CASE
  WHEN EXISTS (SELECT FROM inserted) THEN 'mapped'
  WHEN EXISTS (
    SELECT FROM eligible e JOIN pakkom_v25.accounts a ON a.auth_id = e.id
    WHERE a.role = 'admin' AND a.active IS TRUE AND a.nis IS NULL
  ) THEN 'already_mapped'
  ELSE 'blocked'
END AS status;
