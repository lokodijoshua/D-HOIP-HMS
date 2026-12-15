# Production Release Checklist

**Status:** preparation only. No item is approved by this file.

## A. Source and build

- [ ] Approved commit/branch identified; no unreviewed worktree-only changes in the deployment.
- [ ] `npm ci`.
- [ ] `npm run typecheck`.
- [ ] `npm test`; intentional skips documented.
- [ ] `npm run build`.
- [ ] `npm run test:e2e`; authentication level documented.
- [ ] `npx drizzle-kit check`.
- [ ] `git diff --check`.
- [ ] No lint command exists; lint waiver/approval recorded or lint added.

## B. Authentication and authorization

- [ ] Clerk Preview/Production instance configured.
- [ ] Public sign-up disabled.
- [ ] Allowed origins and redirects restricted to approved HTTPS hosts.
- [ ] Active employee mapping tested.
- [ ] Unlinked/inactive employee denied.
- [ ] Registry, Doctor, Department and Staff permissions tested.
- [ ] Direct URL authorization tested server-side.
- [ ] Department-scoped access tested.
- [ ] Self-elevation and last-admin protections tested.
- [ ] First administrator provisioned via controlled CLI.
- [ ] No public bootstrap route.

## C. Database and migrations

- [ ] Target project/version recorded.
- [ ] Backup/PITR approved.
- [ ] Role attributes and memberships verified.
- [ ] `dhoip_owner`, `dhoip_app`, `dhoip_migrator` feasibility verified.
- [ ] Migrations `0000`-`0004` reviewed and applied through controlled procedure.
- [ ] RLS/FORCE RLS verified on every protected table.
- [ ] Grants/default privileges verified.
- [ ] Data API excludes `dhoip` and `drizzle`.
- [ ] Runtime role cannot own objects or set owner.
- [ ] Migration journal ownership verified.
- [ ] No synthetic/demo patient data in Production.

## D. Application behavior

- [ ] Patient registration and persistence.
- [ ] Duplicate review outcomes.
- [ ] Patient internal registration verification and audit.
- [ ] Doctor department requirement and OPD assignment.
- [ ] Consultation draft/finalization/addendum.
- [ ] Department administration and deactivation.
- [ ] Employee lifecycle, Clerk session revocation, failure warning, and retry.
- [ ] No real patient data used in tests.

## E. Operations and privacy

- [ ] Backup/restore drill.
- [ ] Production logging/error reporting redaction reviewed.
- [ ] No PHI in URLs beyond necessary identifiers; route UUID exposure reviewed.
- [ ] Vercel environment scopes verified.
- [ ] Preview and Production isolation verified.
- [ ] Rollback and incident owners recorded.
- [ ] Privacy/DPIA, retention, residency and processor approvals.
- [ ] Final named release approval.

## Gate result

Do not mark complete until every item has an evidence reference. The current package does not have
managed database, production Clerk, backup or live authenticated evidence.


