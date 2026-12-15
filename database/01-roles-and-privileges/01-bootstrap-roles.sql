-- D-HOIP patient registry role bootstrap
-- STATE-CHANGING. Requires an approved bootstrap administrator.
-- Run only after confirming the roles do not already exist.
-- Passwords are set by the approved secret process, never in this file.

CREATE ROLE dhoip_app LOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

CREATE ROLE dhoip_owner NOLOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

CREATE ROLE dhoip_migrator LOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

-- Second-administrator provisioning identities.
-- Create these before applying migration 0005. Passwords are set by the
-- approved secret process, never in this file. They receive no object grants
-- here; migration 0005 grants only schema USAGE and the specific functions.
CREATE ROLE dhoip_provisioning_issuer LOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

CREATE ROLE dhoip_provisioner LOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

-- PostgreSQL 17 membership syntax. Staging and production must verify their
-- PostgreSQL version and membership semantics before reuse.
GRANT authenticated TO dhoip_app WITH INHERIT FALSE, SET TRUE;

-- Deliberately absent: no standing GRANT dhoip_owner TO dhoip_migrator.
-- The R-01 migration-window grant is a separate timed operation.
