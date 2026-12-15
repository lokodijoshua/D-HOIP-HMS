# Dare2Care Hospital Operating & Intelligence Platform (D-HOIP)

D-HOIP is a hospital-specific Hospital Management System (HMS) and Electronic Medical Records
(EMR) platform designed for one private hospital in Nigeria. It is not a multi-tenant SaaS
product.

**Project owner:** ColorX

## Overview

D-HOIP is intended to give a single hospital one coordinated system for patient identity,
clinical care, administration, finance, and operational reporting. The platform is being designed
around one central patient record and one set of auditable workflows rather than department-local
copies of patient, financial, or inventory data.

The repository now contains an implemented V1.0 application foundation: database-backed patient
registration and search, Doctor consultation and encounter documentation, Department
administration, Clerk authentication with internal employee authorization, Drizzle migrations,
PostgreSQL RLS, and automated unit/live-database tests. It is not deployed and has not been
approved for real patient data.

## Vision and objectives

D-HOIP aims to:

- maintain one central patient identity across encounters and departments;
- connect clinical, nursing, emergency, inpatient, pharmacy, laboratory, radiology, and financial
  workflows;
- keep clinical authorization separate from financial clearance;
- ensure emergency clinical care is never delayed by payment;
- support manual payment, HMO, claims, and reconciliation operations without requiring external
  integrations;
- enforce least privilege and server-side authorization for individual staff accounts;
- preserve auditable clinical, financial, and security history;
- give the hospital's Director complete financial audit authority;
- avoid claiming that a capability is implemented or validated until evidence exists.

These are product objectives, not statements of completed functionality.

## Planned scope and functional domains

The following domains form the long-term system scope. V1.0 implements only the Registry, Doctor Consultation, and Department Administration subset described below.

| Domain | Planned scope |
|---|---|
| Patient registry and administration | Central patient identity, registration, encounters, duplicate review, and identity-verification states. |
| Doctor and clinical workflows | Consultation, clinical requests, results, and notes within a shared patient record. |
| Nursing and ward management | Nursing workspaces, medication administration records, observations, ward occupancy, and inpatient care. |
| Emergency and inpatient workflows | Emergency as an encounter classification, central registration of unidentified patients, triage, admission, and ward flow. |
| Billing, payments, and financial management | Manual cash, POS, transfer, and HMO payment recording; verification, confirmation, allocation, receipts, reversals, and reconciliation. |
| Laboratory and radiology | Request and result workflows, released-only department queues, verification, and critical-result handling. |
| Pharmacy and inventory | Prescription review, costing, paid-quantity dispensing, stock movements, batches, expiry, recalls, and controlled medicines. |
| HMO and claims | Manual enrollment, coverage checks, claim lifecycle, receivables, remittances, and reconciliation without an API dependency. |
| Theatre and specialist services | Theatre, maternity, ophthalmology, procurement, workforce, facilities, and patient-safety workflows as proposed operational workspaces. |

## Product-version roadmap

The proposed commercial product-version structure is V1.0 Digital Hospital Foundation, V1.1 Clinical
Operations, V1.2 Billing & Revenue, V1.3 Pharmacy, Inventory & Procurement, V2.0 Integrated Hospital
Operations, V2.1 Automated Clinical Workflow, V2.2 HMO & Claims, V2.3 Staff & Operational Management,
V3.0 Hospital Business Intelligence, and V3.1 Board & Executive Intelligence.

The DARE2CARE D-HOIP Budget Proposal is the proposed commercial authority; its local source path and
SHA-256 are recorded in
[`docs/01-requirements/V1_0_SOURCE_REGISTER.md`](docs/01-requirements/V1_0_SOURCE_REGISTER.md). The
V1.0-V3.1 text has not been re-extracted in this environment, so the mapping to the internal V0-V5
roadmap remains provisional. The internal roadmap remains historical/internal context, not the
product-version authority.

Product versions are not Git branch names. Branches, commits, pull requests, and release tags follow
[`docs/03-delivery/DEVOPS_LIFECYCLE.md`](docs/03-delivery/DEVOPS_LIFECYCLE.md). The proposed V1.0
scope and its mandatory/conditional boundary are in
[`docs/01-requirements/V1_0_SCOPE.md`](docs/01-requirements/V1_0_SCOPE.md). They are not approved and
do not authorize implementation.

## Technology direction

The stack below is the implemented V1.0 direction. Versions are pinned in `package.json` and
`package-lock.json`.

| Layer | Selected or proposed technology | Status |
|---|---|---|
| Application framework | Next.js App Router | Implemented (16.4.6) |
| UI runtime | React | Implemented (19.3.1) |
| Language | TypeScript | Implemented (5.9.3, strict) |
| Database | PostgreSQL | Local disposable PostgreSQL 17 used and verified; managed environment separate |
| Data access and migrations | Drizzle ORM with SQL migrations | Implemented (0.45.4/0.31.11); migrations `0000`-`0007` locally applied and verified |
| Authentication | Clerk | Sign-in/provider, active employee mapping, roles, permissions, department scope, and RLS implemented |
| Managed database infrastructure | Supabase-managed PostgreSQL | Selected direction; hosting and residency unresolved |
| UI and design system | Provisional CSS tokens and components; "Clinical Chart" direction | Tokens and components implemented provisionally; design system not approved |
| Source control | Git and GitHub | In use |
| Continuous integration | GitHub Actions | Whitespace check, application typecheck, tests, production build, PostgreSQL 17 migration integrity, and provisioning suites |
| Testing | Vitest | Unit, live PostgreSQL persistence, clinical workflow, department authorization, and RLS tests; browser E2E not installed |
| Production hosting | Vercel target | Runbook prepared; no deployment performed |

The managed production environment, browser end-to-end coverage, and formal design-system approval
remain outstanding.

## Implemented V1.0 scope

The three operational workspaces are implemented in the application and covered by automated tests:

- **Patient Registry**: database-backed search, duplicate review, hospital-ID allocation,
  registration, persistent patient profiles, audit history, and authorized encounter summaries.
- **Doctor Consultation**: patient search, encounter creation, structured consultation drafts,
  draft continuation, finalization, immutable finalized notes, addenda, and longitudinal encounter
  history.
- **Department Administration**: database-backed department registry, scoped department listing and
  editing, deactivation without deletion, read-only staff rosters, department activity, and
  server/database-enforced department scope.
- **Authentication and authorization**: Clerk sign-in, verified Clerk subject, active employee
  mapping, roles, permissions, department scope, server-side checks, and transaction-scoped RLS.
- **Database**: Drizzle migrations for patient, staff, department, encounter, consultation, addendum,
  and audit structures; RLS plus FORCE RLS; restricted runtime role and separate migration URL.

The application is a modular monolith using Next.js App Router, TypeScript, Clerk, Drizzle, and
PostgreSQL. The design keeps a department as an organizational unit and an encounter as a
patient-centred record; an encounter may involve a department without belonging to it.

Not included in this release: patient merge, billing/payments, pharmacy, laboratory, radiology,
inventory, claims, payroll, advanced analytics, AI, multi-hospital tenancy, and production
deployment. The local in-memory fixture repository remains test-only and is not used by the
application routes.
## Architecture overview

D-HOIP is intended to be a modular monolith: one deployable application, one PostgreSQL database,
and clear domain boundaries within a single codebase. Shared platform capabilities are expected to
provide:

- one central patient identity and encounter model;
- one clinical request lifecycle;
- one financial ledger and one inventory ledger;
- one authorization model and one audit infrastructure;
- typed internal contracts between modules.

Department and operational modules consume shared capabilities through contracts. They must not
create independent copies of patient identity, money, or stock, and core capabilities must not
depend on department modules.

The proposed architecture places authorization behind a server-side trust boundary. Authorization
is intended to be enforced on the server with deny-by-default, least-privilege rules, with
employee, role, permission, and department records owned by D-HOIP rather than Clerk. Clerk is the
selected authenticator; authentication alone does not grant hospital permissions.

Clinical authorization and financial clearance are deliberately separate concerns. The proposed
financial design uses an append-only ledger with reversals instead of destructive edits. Audit
records are intended to be append-only and protected from alteration or deletion.

PostgreSQL row-level security and FORCE RLS are implemented for the V1.0 protected tables and
verified against the local disposable database. Managed-environment RLS, pooler behavior, and
external deployment remain subject to environment verification.

## Development and CI

The intended development workflow uses short-lived branches and pull requests into `main`. Changes
should be reviewed before merge; direct commits to `main` are not part of the documented workflow.

The repository has one GitHub Actions workflow,
[`.github/workflows/ci.yml`](.github/workflows/ci.yml), named **D-HOIP CI**.

Current behavior:

- runs on pull requests targeting `main` and on pushes to all branches;
- requests only `contents: read` permissions;
- runs the **Whitespace and patch check** job, which applies `git diff --check` between the
  applicable base commit and `HEAD`; for pull requests the base is the pull request base SHA, and
  for pushes it is the previous commit; an initial push with no previous commit is checked against
  Git's empty tree; the check fails when the base commit is unavailable or whitespace or patch
  errors are detected;
- runs the **Application verification** job, which pins Node.js 24.22.3, installs dependencies with
  `npm ci`, and runs `npm run typecheck`, `npm test`, and `npm run build`; it also starts a
  disposable PostgreSQL 17 service, initializes the test roles, and runs the migration-integrity
  and provisioning suites with loopback-only destructive-test gates. The separate Vitest Stage B
  database/RLS tests still skip because CI does not set `STAGE_B_LIVE_TESTS=1`.

Branch protection and required-check enforcement are not defined in this repository. Whether they
are enabled for `main` cannot be verified from version-controlled files and is not asserted here.

Linting, browser end-to-end tests, accessibility automation, and dependency/secret scanning remain
not active. Vitest unit and gated live database/authorization tests are configured; live tests run
only with a dedicated isolated test database.

## Repository structure

```text
.
|-- .github/workflows/ci.yml
|-- database/                 # owner and provisioning SQL helpers
|-- docs/                     # governance, requirements, architecture, delivery
|-- drizzle/                  # canonical migrations and metadata
|-- scripts/                  # migration, provisioning, maintenance and verification helpers
|-- src/
|   |-- app/                  # Next.js routes and API routes
|   |-- components/           # workspace shell and dashboard components
|   |-- lib/                  # shared client utilities
|   |-- modules/              # clinical, departments, patient-registry and staff modules
|   `-- server/               # auth, database, and provisioning server code
|-- .env.example
|-- next.config.ts
|-- package-lock.json
|-- package.json
|-- tsconfig.json
`-- README.md
```

The application uses Clerk for authentication, Drizzle for the PostgreSQL schema and migrations,
and server-side authorization checks backed by PostgreSQL RLS. Live database and Clerk tests are
gated and run only against an isolated non-production environment.

## Getting started

Prerequisites: Node.js 24.22.3 for parity with CI (the manifest requires >=20.9.0) and npm.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. The UI requires the local environment values and a database for
authenticated workspaces. Do not use production credentials or real patient data locally.

| Script | Purpose |
|---|---|
| `npm run dev` | Start the local development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve a production build |
| `npm test` | Run the Vitest unit suite |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run db:migrate` | Apply approved migrations to the configured database |
| `npm run db:migrate:status` | Show migration status |
| `npm run db:migrate:test` | Run offline migration-policy tests |
| `npm run provision:test` | Run offline provisioning-core tests |
| `npm run verify:production-env` | Check production environment values |

See [`docs/README.md`](docs/README.md) for the documentation map and
[`docs/03-delivery/LOCAL_TRIAL_RUNBOOK.md`](docs/03-delivery/LOCAL_TRIAL_RUNBOOK.md) for local
database setup.

## Implementation status

| Area | Status |
|---|---|
| Application scaffold | Registry, Doctor Consultation, Department Administration, authentication, and database security |
| Dependencies and package manifest | Pinned in `package.json` and `package-lock.json` |
| Database schema and migrations | Drizzle migrations `0000` through `0005`; owner-only staff provisioning boundary; live tests local only |
| Authentication and authorization implementation | Clerk sign-in/provider, active employee mapping, roles, permissions, department scope, server checks, and RLS implemented |
| Clinical, billing, and integration workflows | Registry, Doctor Consultation, and Department Administration implemented; billing/pharmacy/lab/radiology deferred |
| Automated application tests | Vitest unit, live PostgreSQL persistence, clinical workflow, department authorization, staff authorization, and provisioning tests |
| RLS validation | Patient, staff, department, encounter, consultation, and audit tables have RLS/FORCE RLS and policy tests locally |
| Hosting, deployment, and backups | Vercel runbook prepared; managed deployment and backups not configured |
| Production readiness | Not established |
| License | Not established |

Open decisions include the final department registry, patient identifier and merge rules, payment
and ledger model, pharmacy quantity rules, Director audit access, RLS validation, and hosting and
data residency. These are tracked in the
[conflict register](docs/00-governance/CONFLICT_REGISTER.md).

## Documentation

[`docs/README.md`](docs/README.md) is the entry point to the production documentation set.

- [Source authority](docs/00-governance/SOURCE_AUTHORITY.md)
- [Status and approval model](docs/00-governance/STATUS_AND_APPROVAL.md)
- [Conflict and open decision register](docs/00-governance/CONFLICT_REGISTER.md)
- [Confirmed project direction](docs/01-requirements/CONFIRMED_PROJECT_DIRECTION.md)
- [Product version governance](docs/01-requirements/PRODUCT_VERSION_GOVERNANCE.md)
- [V1.0 source register](docs/01-requirements/V1_0_SOURCE_REGISTER.md)
- [V1.0 scope](docs/01-requirements/V1_0_SCOPE.md)
- [V1.0 requirements traceability](docs/01-requirements/V1_0_REQUIREMENTS_TRACEABILITY.md)
- [V1.0 decision and approval register](docs/00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md)
- [V1.0 domain foundations](docs/02-architecture/V1_0_DOMAIN_FOUNDATIONS.md)
- [V1.0 audit foundation boundary](docs/02-architecture/V1_0_AUDIT_FOUNDATION_BOUNDARY.md)
- [Local trial runbook](docs/03-delivery/LOCAL_TRIAL_RUNBOOK.md)
- [Manual trial corrections](docs/03-delivery/MANUAL_TRIAL_CORRECTIONS.md)
- [Production readiness report](docs/03-delivery/V1_0_PRODUCTION_READINESS_REPORT.md)
- [Vercel deployment runbook](docs/03-delivery/VERCEL_DEPLOYMENT_RUNBOOK.md)
- [Vercel environment variables](docs/03-delivery/VERCEL_ENVIRONMENT_VARIABLES.md)
- [Supabase production setup](docs/03-delivery/SUPABASE_PRODUCTION_SETUP_RUNBOOK.md)
- [Clerk production setup](docs/03-delivery/CLERK_PRODUCTION_SETUP_RUNBOOK.md)
- [Custom domain setup](docs/03-delivery/CUSTOM_DOMAIN_SETUP_RUNBOOK.md)
- [First production administrator](docs/03-delivery/FIRST_PRODUCTION_ADMIN_RUNBOOK.md)
- [Production release checklist](docs/03-delivery/PRODUCTION_RELEASE_CHECKLIST.md)
- [Production rollback and recovery](docs/03-delivery/PRODUCTION_ROLLBACK_AND_RECOVERY.md)
- [First administrator and local bootstrap](docs/03-delivery/FIRST_ADMIN_AND_LOCAL_BOOTSTRAP.md)
- [V1.0 Vercel deployment runbook](docs/03-delivery/V1_0_VERCEL_DEPLOYMENT_RUNBOOK.md)
- [V1.0 implementation report](docs/03-delivery/V1_0_IMPLEMENTATION_REPORT.md)
- [Staff provisioning and browser E2E](docs/03-delivery/STAFF_PROVISIONING_AND_E2E.md)
- [Release hardening gap register](docs/03-delivery/V1_0_RELEASE_HARDENING_GAP_REGISTER.md)
- [V1.0 milestone and dependency plan](docs/03-delivery/V1_0_MILESTONE_AND_DEPENDENCY_PLAN.md)
- [V1.0 presentation and readiness assessment](docs/03-delivery/V1_0_PRESENTATION_AND_READINESS_ASSESSMENT.md)
- [Architecture foundation](docs/02-architecture/ARCHITECTURE_FOUNDATION.md)
- [Stage B authentication and database security spike](docs/02-architecture/STAGE_B_DATABASE_SECURITY_SPIKE.md)
- [DevOps lifecycle proposal](docs/03-delivery/DEVOPS_LIFECYCLE.md)

## License

No license file is present. Licensing has not yet been established, and no open-source license is
granted or implied.
