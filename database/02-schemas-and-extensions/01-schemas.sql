-- D-HOIP patient registry schemas
-- STATE-CHANGING. Run as the approved bootstrap administrator / dhoip_owner.

CREATE SCHEMA IF NOT EXISTS dhoip AUTHORIZATION dhoip_owner;
CREATE SCHEMA IF NOT EXISTS drizzle AUTHORIZATION dhoip_owner;

REVOKE ALL ON SCHEMA dhoip, drizzle FROM PUBLIC;
GRANT USAGE ON SCHEMA dhoip TO authenticated;

-- No runtime or migrator grants on the private journal schema.

-- PostgreSQL grants EXECUTE on functions to PUBLIC by default. A per-schema
-- REVOKE cannot remove that global default, so revoke it globally first.
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
