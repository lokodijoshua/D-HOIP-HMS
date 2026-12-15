# V1.0 Release Hardening Gap Register

**Status:** implementation register. Local verification only; no managed database, Clerk production
instance, or Vercel deployment was contacted.

| ID | Severity | Gap / evidence | Remediation | Status |
|---|---|---|---|---|
| RH-01 | High | First-admin procedure was narrative/manual SQL (`FIRST_ADMIN...` old) with no first-admin check, replay/concurrency protection, or audit. | Add `scripts/bootstrap-admin.mjs` + core using Clerk Backend verification, advisory lock, first-admin count check, and employee audit. | FIXED locally; live Clerk-backed execution not run |
| RH-02 | High | No employee provisioning service, UI, or `employee.manage`/`role.manage` write path. | Add `/staff`, `modules/staff`, Clerk user verification, employee/role/department assignment UI and actions. | FIXED locally; live Clerk verification not run |
| RH-03 | High | Staff RLS only allowed own/manager reads; no authenticated insert/update grants or admin policies for employees, roles, assignments, or audit. | Add admin GUC scope, RLS policies, unique active assignments, employee audit table/grants (migration 0003). | FIXED locally |
| RH-04 | High | No employee lifecycle audit; no deactivation/reactivation workflow or last-administrator guard. | Add employee audit, status actions, self-change denial, last-active-admin protection, tests. | FIXED locally |
| RH-05 | High | Role/department assignment had no hierarchy or self-elevation enforcement. | Only `role.manage` writes roles; `system_admin` assignment requires `system.admin`; self role/department changes denied. | FIXED locally |
| RH-06 | Medium | `employee_roles` / `employee_departments` lacked active uniqueness constraints. | Add partial unique indexes for non-revoked assignments. | FIXED locally |
| RH-07 | High | No browser E2E tooling or tests. | Add Playwright, public/auth-boundary browser tests. | PASS: 3 unauthenticated browser tests; authenticated Clerk browser flow remains external |
| RH-08 | Medium | No lint configuration; skipped Stage B probe tests remain gated. | Report actual absence; do not claim pass. | OPEN / documented |
| RH-09 | High | Protected pages call auth helpers before the layout redirect; unauthenticated server logs show errors. | Add middleware-level protection for workspace paths and rerun browser checks. | FIXED locally |
| RH-10 | High | No managed/preview environment, real Clerk production config, or Vercel deployment evidence. | Document exact external requirements; no deployment. | EXTERNAL BLOCKER |
| RH-11 | Medium | Employee unlink/Clerk session revocation through Clerk Backend API not implemented. | Session revocation implemented locally with retry and tests; unlinking remains a separately approved lifecycle flow. | PARTIALLY FIXED locally |
| RH-12 | Medium | No staff invitation flow; provisioning requires an existing verified Clerk identity. | Use Clerk Dashboard/existing identity and server verification; no unsupported invitation API invented. | ACCEPTED for V1.0 |
| RH-13 | Medium | Department administrators cannot provision staff or assign roles (deliberate boundary). | Document; only `employee.manage` + `role.manage` administrators can. | ACCEPTED boundary |
| RH-14 | High | No real authenticated Clerk/browser evidence; only server-side mocks/local DB tests. | Clearly distinguish mocked tests from live Clerk tests; provide runbook. | EXTERNAL / documented |
| RH-15 | Medium | Deactivated clinician's open encounters are not transferred and may remain open. | Defined behavior: records retained, no access after deactivation, no silent transfer. Add operational close/reassignment procedure. | DEFINED; operational process pending |

## Verification status summary

- Staff provisioning, bootstrap DB safety, role/assignment boundaries, employee audit and RLS are
  covered by local PostgreSQL tests.
- Browser E2E covers unauthenticated redirects, sign-in availability, access-denied page and absence
  of a public bootstrap route only.
- Real Clerk-authenticated browser tests remain blocked by unavailable authorized test credentials.
- No managed Supabase, managed migration, production Clerk, or Vercel deployment was performed.


