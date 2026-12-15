# D-HOIP V1.0 - Supabase Role and Security Validation

**Status:** checklist only. No managed SQL has been executed by this repository.

## 1. Purpose

Prove, in the actual managed PostgreSQL instance, that the database roles, ownership, RLS, grants,
pooler behavior, and Data API exclusions match the local design. A local replay is not evidence for
this checklist.

Run these queries with a read-only platform administrator connection. Do not use the application
runtime role for catalog inspection unless the query is explicitly allowed.

## 2. Required roles

| Role | Purpose | Required properties |
|---|---|---|
| `dhoip_owner` | Owns the `dhoip` schema, tables, policies, and migration journal | NOLOGIN, non-superuser, no `CREATEROLE`, no `CREATEDB` |
| `dhoip_migrator` | Applies migrations during a controlled window | LOGIN, non-superuser, no `CREATEROLE`, no `CREATEDB`; membership in `dhoip_owner` with `ADMIN FALSE`, `INHERIT FALSE`, `SET TRUE` |
| `dhoip_app` | Runtime login | LOGIN, non-superuser; may `SET ROLE authenticated`; no direct table ownership |
| `authenticated` | RLS-enforced application role | No LOGIN; receives only the required table privileges |

The runtime login must not be `dhoip_owner`, `dhoip_migrator`, a superuser, or a role with
`BYPASSRLS`.

## 3. Read-only validation queries

Set a variable to a read-only administrator URL and run from a controlled shell. Do not echo the URL.

```sql
-- 1. Role attributes and bypass flags
select rolname, rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, rolbypassrls
from pg_roles
where rolname in ('dhoip_owner','dhoip_migrator','dhoip_app','authenticated')
order by rolname;

-- 2. Membership flags for the migrator, app, and owner graph
select r.rolname as member, g.rolname as granted_role,
       grantor.rolname as grantor,
       m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles r on r.oid = m.member
join pg_roles g on g.oid = m.roleid
join pg_roles grantor on grantor.oid = m.grantor
where r.rolname in ('dhoip_migrator','dhoip_app')
   or g.rolname in ('dhoip_owner','dhoip_migrator')
order by r.rolname, g.rolname, grantor.rolname;

-- 3. Schema and object ownership
select n.nspname, r.rolname as owner
from pg_namespace n join pg_roles r on r.oid = n.nspowner
where n.nspname in ('dhoip','drizzle');

select c.relname, c.relkind, r.rolname as owner, c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_roles r on r.oid = c.relowner
where n.nspname = 'dhoip'
order by c.relname;

-- 4. Policies and RLS
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'dhoip'
order by tablename, policyname;

select n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip' and c.relkind in ('r','p')
order by c.relname;

-- 5. Runtime table privileges
select table_schema, table_name, privilege_type
from information_schema.role_table_grants
where grantee = 'authenticated' and table_schema = 'dhoip'
order by table_name, privilege_type;

-- 6. Migration journal ownership
select n.nspname, c.relname, r.rolname as owner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_roles r on r.oid = c.relowner
where n.nspname = 'drizzle' and c.relname = '__drizzle_migrations';

-- 7. Runtime identity under the pooler
select current_user, session_user, current_database(),
       (select rolsuper from pg_roles where rolname = current_user) as is_superuser,
       (select rolbypassrls from pg_roles where rolname = current_user) as bypasses_rls;
```

Expected results:

- `dhoip_owner` and `dhoip_migrator` are not superusers and cannot create roles or databases.
- `dhoip_app` is not a superuser and does not bypass RLS.
- `dhoip_migrator` has exactly one outgoing membership: `dhoip_owner` with
  `admin_option = false`, `inherit_option = false`, `set_option = true`, grantor `postgres` or
  `supabase_admin`.
- The exact Supabase bootstrap record may appear: `postgres -> dhoip_owner` and
  `postgres -> dhoip_migrator`, grantor `supabase_admin`, `admin_option = true`,
  `inherit_option = false`, `set_option = false`. No other owner or migrator member is expected.
- `dhoip_app` is a member of `authenticated` with `admin_option = false`,
  `inherit_option = false`, `set_option = true`.
- The `dhoip` schema and every application table are owned by `dhoip_owner`.
- Every clinical table reports `relrowsecurity = true` and `relforcerowsecurity = true`.
- `authenticated` has only the privileges described in the migration design, not `TRUNCATE`,
  `REFERENCES`, or `TRIGGER` on clinical tables.
- The migration journal is owned by `dhoip_owner`, not `dhoip_migrator`.

## 4. Run-time checks from the application connection

Run these in a transaction opened by the application pooler, then roll back:

```sql
begin;
select current_user, session_user;
set local role authenticated;
select current_user;
select current_setting('request.dhoip.employee_id', true);
rollback;
```

Record whether `SET LOCAL ROLE authenticated` succeeds through the selected Supabase pooler. If it
does not, do not switch to a superuser or bypass pooler; redesign the connection or select an
approved direct connection.

## 5. Data API exclusion

In the Supabase dashboard, confirm:

- the `dhoip` and `drizzle` schemas are not exposed to the Data API;
- the runtime database role cannot access those schemas through PostgREST;
- no anonymous or public grants remain on application tables;
- direct database access is restricted to the approved network/identity controls.

## 6. Result record

| Check | Result | Evidence owner | Date |
|---|---|---|---|
| Roles and attributes | Not run | | |
| Migrator membership | Not run | | |
| Schema/table ownership | Not run | | |
| RLS/FORCE RLS | Not run | | |
| Runtime grants | Not run | | |
| Migrator journal ownership | Not run | | |
| Pooler `SET LOCAL ROLE` | Not run | | |
| Data API exclusion | Not run | | |

Any failed row blocks production until remediated and rechecked.

