# Drizzle Migration Copies

These files are exact copies of the applied Drizzle migrations for review alongside the manual SQL
package.

| File | Purpose |
|---|---|
| `0000_foundation.sql` | Patient registry and staff identity tables, indexes, foreign keys, RLS enablement and policies |
| `0001_foundation_security.sql` | FORCE RLS, hospital-ID function, default privileges and authenticated grants |

The source of truth remains `drizzle/`. Update both locations together; never edit one without
reconciling the other.
