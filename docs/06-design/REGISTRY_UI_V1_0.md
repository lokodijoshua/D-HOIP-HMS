# Registry UI/UX Design - V1.0

**Status:** PROPOSED. Investigation and design only. This document is not approved, does not approve
a gate, and does not authorize implementation, schema, migration, dependency, authentication,
authorization, database, or environment change.

**Prepared:** 2026-11-26.

**Worktree and branch:** `C:/Projects/DHOIP-V1.0-Worktree`, branch
`feature/v1.0-patient-registry-encounter`.

**Evidence base:** source at commit `0a01240`, the existing documentation set, and the local-only
design reference material under `C:\Users\USER\Desktop\DHOIP Production\.local-ai`. Three governance
documents already had uncommitted changes before this task; this document does not modify them.

**Data rule:** synthetic data only. No real patient, staff, or hospital data belongs in this design,
the preview, mockups, screenshots, fixtures, or tests.

---

## 1. Purpose

Define a coherent, professional Registry experience for the first operational V1.0 area:

1. Registry landing and patient lookup.
2. New patient registration.
3. Duplicate-patient review.
4. Patient identity and demographic information.
5. Patient profile / central patient workspace.
6. Patient record correction and lifecycle actions, where approved.
7. Encounter foundation and patient history visibility, without introducing unapproved clinical
   workflow.

The document separates what exists, what is proposed, and what is blocked. It does not treat the
current synthetic preview as production-ready.

---

## 2. Boundaries and authority

### 2.1 Architecture rules that govern this design

- Departments are configurable organizational units.
- Departments do not own patient identity or patient records.
- Patient identity is central and persists longitudinally.
- An encounter belongs to exactly one patient and may involve multiple departments and clinicians.
- An encounter is not a department.
- Department membership is separate from application roles and permissions.
- Shared capabilities are not departments.
- Registry is the registration and identity-lifecycle capability/workspace. It is not a department
  and must not create a department-owned patient record.
- No clinical workflow outside approved V1.0 scope is introduced by this design.

### 2.2 V1.0 scope relevant to Registry

The proposed V1.0 scope requires:

- search-first patient registration;
- a permanent, unique, non-reused hospital identifier;
- duplicate detection and mandatory review before registration;
- pending and verified identity states;
- a persistent, central patient profile;
- patient correction with a reason and append-only correction history;
- active, inactive, and deceased lifecycle states with controlled transitions;
- patient merge excluded from V1.0;
- encounter foundation, patient encounter history, participants, department associations, and a
  minimal create/view/close workflow;
- explicit encounter and association-level authorization;
- minimum sensitive-action audit;
- a coherent, accessible interface with no PHI in logs, URLs, browser storage, fixtures, screenshots,
  or error surfaces.

V1.0 does not include full clinical operations, billing, pharmacy, HMO, ward, or reporting.

### 2.3 Current governance state that constrains implementation

| Item | Effect on Registry UI |
|---|---|
| Gate 5 implementation readiness is blocked | No implementation beyond recorded scoped authorizations |
| CR-001 department model is open | No approved department registry; no department-owned patient identity |
| CR-002 registration ownership is open | "Registry" must be treated as a shared capability/workspace, not a department |
| CR-004 identity, duplicate, verification, correction, and merge rules are open | Do not present current preview rules as approved policy |
| DEC-005 encounter foundation is architecture-selected but hospital ratification is pending | Encounter UI is dependency-labelled, not assumed approved |
| DEC-006 minimum roles/permissions direction is approved; exact permission matrix is not complete | UI gating is illustrative until server permission keys are approved |
| DEC-011 correction is included in V1.0; merge is deferred | Correction UI is designed but blocked by backend authorization |
| CR-009 and DEC-014 audit model, retention, and legal hold are open | Minimum audit is mandatory; broader audit is conditional |
| DEC-016 initial department list is not approved | Do not seed or display an assumed department list |
| CR-016 hosting, residency, and privacy are open | No production or pilot environment assumption |

The recorded M1 authorization (`AUTH-PATIENT-M1-001`) authorizes only the synthetic preview. It
explicitly excludes patient correction, merge, encounters, clinical workflows, authentication,
authorization, persistence, and audit. A separate approval is required before any of those become
implemented application behaviour.

---

## 3. Current implementation

### 3.1 Routes and layouts

| Route | Implementation | Notes |
|---|---|---|
| `/` | `src/app/(workspace)/page.tsx` renders `DashboardView` | Synthetic foundation dashboard, not a Registry dashboard |
| `/patients` | `src/app/(workspace)/patients/page.tsx` renders `PatientDirectory` | Search-first directory; preview guard |
| `/patients/new` | `src/app/(workspace)/patients/new/page.tsx` renders `PatientRegistration` | Search-first registration; preview guard |
| `/patients/[patientId]` | `src/app/(workspace)/patients/[patientId]/page.tsx` renders `PatientProfileView` | Internal UUID route; invalid or missing UUID returns 404 |
| `/api/stage-b/probe` | Stage B diagnostic route | Not part of Registry |

The workspace layout is `src/app/(workspace)/layout.tsx`, which renders `AppShell`. The root layout
sets page metadata and the viewport theme colour.

### 3.2 Application shell and navigation

- `AppShell` provides the skip link, desktop sidebar at 1024px and above, mobile navigation dialog,
  sticky header, and main content region.
- `Header` shows a generic breadcrumb/title from `src/lib/workspace-context.ts` and a synthetic-data
  badge.
- `Sidebar` reads `src/lib/navigation.ts`. The only live Registry entry is "Patient records >
  Patient directory" at `/patients`. Planned workspaces are non-links.
- The active item is resolved by path prefix, so `/patients/new` continues to highlight "Patient
  directory".

### 3.3 Design foundation

The existing provisional design tokens are in `src/app/globals.css`:

- cool neutral paper/surface backgrounds;
- teal primary authority colour;
- crimson for critical/error;
- amber for warning and synthetic notices;
- 2px control/row radius;
- humanist system sans and monospace for identifiers, phones, and tabular data;
- 252px sidebar, 64px header;
- global focus-visible outline and reduced-motion handling.

The implementation follows the "Clinical Chart" direction at a basic level: hairlines, restrained
colour, dense tables, monospace identifiers, and no decorative gradients or card grids on the
Registry screens. It is not an approved design system.

### 3.4 Registry components

| Component | Role |
|---|---|
| `PatientDirectory` | Client component that owns search state, calls the search server action, and renders results |
| `PatientSearchForm` | Shared search form used by directory and registration |
| `PatientResultsTable` | Capped result table with sticky patient column and horizontal-scroll hint |
| `PatientRegistration` | Four-phase client flow: search, form, duplicate review, registered |
| `PatientBanner` | Patient identity banner on the profile |
| `PatientProfileView` | Identity, contact, address, next of kin, registration provenance, illustrative audit, future encounter area |
| `IdentityStatusBadge` | Pending/verified badge built on `StatusBadge` |
| `SyntheticNotice` | Persistent synthetic-preview warning |
| `StatusBadge` | Shared dashboard/patient status badge with text, dot, border, and tone |

### 3.5 Data flow

```text
Page (server component)
  -> preview guard (404 in production)
  -> PatientRegistryService
       -> domain validation and normalization
       -> duplicate matching
       -> hospital ID allocation
       -> InMemoryPatientRepository (seed + in-process writes)
       -> illustrative in-memory audit events
  -> client component state
  -> server actions (search / register) for browser mutations
```

- `src/modules/patient-registry/server/actions.ts` exposes `searchPatientsAction` and
  `registerPatientAction`.
- `src/modules/patient-registry/server/service.ts` owns search, registration, duplicate recheck,
  hospital ID allocation, and profile composition.
- `src/modules/patient-registry/server/repository.ts` is a process-local in-memory repository seeded
  with synthetic patients.
- `src/modules/patient-registry/server/preview-guard.ts` fails closed when `NODE_ENV` is
  `production`.
- `src/modules/patient-registry/domain/*` contains validation, normalization, duplicate rules, dates,
  Nigerian states, and hospital ID formatting.

### 3.6 Current tests and verification

Vitest covers domain validation, phone and name normalization, hospital ID allocation, duplicate
rules, service registration and search, idempotency, preview guard, and Stage B authentication
helpers. There are no React component tests, no end-to-end tests, no accessibility automation, and no
lint configuration. The recorded documentation reports the test suite, typecheck, and build passing;
this design task did not rerun them.

### 3.7 Reusable components and patterns

Reusable as-is or with targeted improvement:

- application shell, header, sidebar, skip link, mobile drawer;
- `StatusBadge` and `IdentityStatusBadge`;
- `SyntheticNotice`;
- `PatientSearchForm` pattern;
- `PatientResultsTable` pattern;
- `PatientBanner` pattern;
- patient page header and panel CSS;
- error summary and field error pattern;
- table scroll-region and sticky-column pattern.

---

## 4. Findings

### 4.1 UI/UX problems

| ID | Finding | Evidence | Impact |
|---|---|---|---|
| UX-01 | `/patients` is a search panel, not a work-focused Registry landing. It has no recent registrations, pending-verification work, or review outcomes. | `src/app/(workspace)/patients/page.tsx`; `src/components/patients/PatientDirectory.tsx` | Staff must remember what to do next; the page does not orient a busy registrar |
| UX-02 | The registration flow is a long single form with a heading but no persistent step context or pre-submit review summary. The button says "Review and register" but no review is shown. | `PatientRegistration.tsx` phases and form; submit label near line 1078 | Higher error risk and unclear commitment point |
| UX-03 | The duplicate review links to "Use this patient", but following it merely opens the existing record and abandons the registration flow. The label overstates what happens. | `PatientRegistration.tsx` lines 1161-1166 | Misleads staff and can cause workflow confusion |
| UX-04 | Duplicate candidates are not compared against the entered values. Reviewers see candidate fields and reasons but must recall what they typed. | `PatientRegistration.tsx` lines 1114-1169 | Slower, less reliable duplicate decisions |
| UX-05 | The Registry landing and registration use many small text sizes: 11px hints/metadata, 12px labels, 13px body. | `Patients.module.css` label/hint/description/table rules | Readability risk at hospital workstations and tablets |
| UX-06 | `/patients/new` highlights "Patient directory" in the sidebar while the header says "Register patient". | `Sidebar.tsx` active-item logic; `workspace-context.ts` | Minor orientation mismatch |
| UX-07 | The profile places the future encounter area after illustrative audit history; it reads as a footnote rather than a reserved patient-history area. | `PatientProfileView.tsx` lines 205-243 | The intended encounter foundation is not clearly modelled for future work |
| UX-08 | The synthetic background dashboard contains generic metric cards that are unrelated to Registry. Reusing that pattern for Registry would produce a generic admin dashboard. | `DashboardView.tsx`; `src/lib/demo-data.ts` | Would violate the requested professional, work-focused direction |

### 4.2 Functional gaps

| ID | Gap | Evidence | Impact |
|---|---|---|---|
| FN-01 | No authentication or authorization on patient routes or actions. The preview guard only blocks production. | `src/proxy.ts`; `preview-guard.ts`; patient pages | No role-aware access, no permission enforcement, no denial UI |
| FN-02 | No persistence. Patients and audit events live in process memory and reset on restart. | `repository.ts`; `service.ts` | Not an operational registry |
| FN-03 | No durable append-only audit. The profile shows illustrative in-memory events with a warning. | `service.ts`; `PatientProfileView.tsx` | Cannot support V1.0 audit requirements |
| FN-04 | No patient correction or lifecycle workflow. | `PATIENT_REGISTRY_M1.md` section 1; profile has no actions | V1.0 mandatory scope not implemented |
| FN-05 | No encounter foundation. The profile contains only a future placeholder. | `PatientProfileView.tsx` lines 230-243 | V1.0 encounter foundation not implemented |
| FN-06 | Duplicate review is client-asserted. The server reruns field matching but cannot prove human review; there is no server-issued review reference. | `PATIENT_REGISTRY_M1.md` section 4; `service.ts` lines 218-279 | Production duplicate control is not satisfied |
| FN-07 | Identity verification is display-only. There is no verification workflow or evidence capture. | `IdentityStatusBadge.tsx`; `types.ts` | Pending/verified states do not operate as a workflow |
| FN-08 | Search is in-memory, capped at 20, and has no scope filter or pagination. | `service.ts` search; `MAX_SEARCH_RESULTS` | Not suitable for a persistent registry |
| FN-09 | No explicit denied/unauthorized state. In production, patient pages 404 instead of showing a role-aware denial. | Patient pages; `preview-guard.ts` | Authorization errors cannot be distinguished from missing records |
| FN-10 | No component, end-to-end, or accessibility tests; no lint. | `package.json`; test inventory | UI regressions and accessibility defects are not gated |

### 4.3 Accessibility and responsive issues

| ID | Issue | Evidence | Impact |
|---|---|---|---|
| A11Y-01 | The "Date of birth or estimated age" radio group uses a styled `<span>` label rather than a `fieldset`/`legend`; the group itself is not marked required. | `PatientRegistration.tsx` lines 654-685 | Screen-reader grouping and required-state clarity are weak |
| A11Y-02 | Some hints are not associated with their inputs through `aria-describedby`; the primary-phone hint is an example. | `PatientRegistration.tsx` lines 828-831; `PatientSearchForm.tsx` lines 50-59 | Assistive technology may miss format guidance |
| A11Y-03 | Duplicate candidate names use a paragraph, not a heading; candidate cards are not a list or region with a clear heading. | `PatientRegistration.tsx` lines 1114-1169 | Screen-reader navigation is less efficient |
| A11Y-04 | At narrow widths the results table relies on horizontal scrolling (`min-width: 760px`) with a sticky first column and a hint. | `PatientResultsTable.tsx`; `Patients.module.css` lines 335-339 | The target accessibility guidance prefers responsive patterns over horizontal overflow alone |
| A11Y-05 | Several metadata labels use 11px uppercase with letter spacing. | `Patients.module.css`; `DashboardView.module.css` | Legibility and contrast risk at distance or on tablets |
| A11Y-06 | Focus management is good in the shell and error summary, but the registration phase transitions move focus only to a heading; there is no step announcement or progress context. | `PatientRegistration.tsx` lines 250-266 | Screen-reader users can lose their place in a long flow |
| A11Y-07 | No automated accessibility checks and no documented keyboard/screen-reader evidence for the Registry flows. | Repository test inventory | WCAG 2.2 AA cannot be claimed |

Responsive observations from source and rendered SSR at 1280px, 820px, and 390px:

- The shell switches to drawer navigation below 1024px and remains usable.
- The search grid becomes three columns at 720px and stacks at mobile widths.
- The form becomes two columns at 720px and one column at mobile widths.
- The patient detail grid becomes two columns at 720px and three at 1100px.
- The main responsive defect is the results table on small screens, which still requires horizontal
  scrolling.
- The synthetic notice and page header wrap acceptably; no clipped primary action was observed.

### 4.4 Technical debt and risks

| ID | Risk | Evidence | Impact |
|---|---|---|---|
| TD-01 | Process-local repository and idempotency keys; no actor/session binding. | `repository.ts`; `service.ts` | Duplicate submissions and concurrency are not production-safe |
| TD-02 | Hospital ID allocation is a process-local map. | `hospital-id.ts` | No database sequence, uniqueness constraint, recovery, or cross-instance safety |
| TD-03 | The preview relies on `NODE_ENV` and route-level guards, not authentication. | `preview-guard.ts` | Production safety control only; not authorization |
| TD-04 | Patient components duplicate button, input, field, and panel styling instead of a shared primitive layer. | `Patients.module.css`; dashboard CSS | Inconsistent future changes and accessibility drift |
| TD-05 | The registration component is very large and owns search, form state, client validation, duplicate review, and success. | `PatientRegistration.tsx` | Hard to review and test; high regression risk |
| TD-06 | Search state is not in the URL. This is privacy-positive but means search state is lost on reload. | `PatientDirectory.tsx`; `PatientRegistration.tsx` | Acceptable for V1.0; do not add PHI-bearing URLs to "fix" it |
| TD-07 | No typed UI result/error contract for denied, not-found, validation, conflict, and unavailable states. | Actions and pages | UI states will multiply inconsistently |
| TD-08 | No E2E or component test tooling. | `package.json` | Future UI increments cannot be automatically regression-tested |

### 4.5 Conflicts between the prototype and approved V1.0 architecture

| ID | Conflict | Evidence | Required treatment |
|---|---|---|---|
| CF-01 | The older local design baseline describes "Registry (`REG`)" as the registration owner, while V1.0 scope says registration is a shared capability/workspace and no Registry department is created. | `V1_0_SCOPE.md` sections 4.5 and 7; `CONFLICT_REGISTER.md` CR-001/CR-002; local baseline `patient-record-and-registration.md` | Treat Registry as a shared capability/workspace in this design. Do not create a department, department code, or department-owned record. CR-002 remains open |
| CF-02 | M1 authorization excludes correction, lifecycle, encounters, authentication, authorization, persistence, and audit; V1.0 scope makes correction/lifecycle and encounter foundation mandatory. | `STATUS_AND_APPROVAL.md` section 9; `V1_0_SCOPE.md` sections 4.5-4.6 | Design them as blocked, separately approved increments; do not implement under M1 |
| CF-03 | The current prototype lets any development user reach patient pages with no role check; V1.0 requires server-enforced permission checks and deny-by-default. | Patient pages; `preview-guard.ts`; `V1_0_SCOPE.md` sections 4.2-4.3 | Scope/permission gating must be designed before production use |
| CF-04 | The current duplicate review is client-asserted; V1.0 requires mandatory review that cannot be silently bypassed. | `PATIENT_REGISTRY_M1.md` section 4; `service.ts` | Production contract must use a server-issued, session-bound review reference |
| CF-05 | The current profile has no record status, correction history, or encounter list; V1.0 requires lifecycle, correction history, and encounter history. | `PatientProfileView.tsx`; `V1_0_SCOPE.md` | Profile must be designed as a longitudinal workspace, not only a demographic read view |

---

## 5. Proposed Registry experience

### 5.1 Design principles

1. **Search before create.** The first action on the landing page is patient search.
2. **One patient identity.** Every screen uses the hospital ID and internal UUID consistently; no
   department-local identity is introduced.
3. **Work, not dashboard decoration.** Prioritise lookup, review, and registration. Do not add metric
   cards, charts, or decorative summaries without a real contract.
4. **Calm clinical clarity.** Keep the existing teal/neutral/amber/crimson language, hairlines, dense
   but readable tables, and monospace identifiers. Avoid gradients, shadows, and animation.
5. **Honest states.** Never present an unimplemented action as working. Use explicit unavailable,
   denied, empty, loading, and error states.
6. **Privacy by default.** Do not put names, phone numbers, dates of birth, or other PHI in URLs,
   browser storage, logs, or analytics. Search state remains in component memory.
7. **Accessible by construction.** Native semantics first; labelled inputs; associated hints and
   errors; non-colour status; keyboard focus; tablet and mobile support.
8. **Reuse before create.** Improve existing components before introducing new shared primitives.

### 5.2 Navigation structure

Proposed global navigation for the Registry area:

```text
Overview
  Dashboard                         /
Registry
  Patient search                    /patients
Clinical (planned)
Diagnostics & pharmacy (planned)
Revenue & claims (planned)
Specialist services (planned)
Administration (planned)
```

- Keep one live Registry entry. "Register patient" is a primary action on `/patients`, not a second
  navigation entry; this avoids duplicate navigation patterns.
- The `/patients/new` route remains a child flow of Registry. Its breadcrumb becomes
  `Registry / Registration`.
- The active sidebar item may remain "Patient search" for `/patients/new`; the page header and local
  step indicator carry registration context.
- The global header stays generic. Do not put a patient name or hospital ID in the global header;
  the patient banner inside the content carries identity context.
- Inside the patient workspace, use a local section strip (`Overview`, `Encounters`, `Record
  history`) only when those sections have approved data. Do not create empty clinical tabs.

This is a proposed label change from "Patient records > Patient directory" to "Registry > Patient
search". It requires approval because it changes visible navigation and workspace context.

### 5.3 Screen inventory

| ID | Screen | Route | Purpose | Primary actions | Required states | Dependency |
|---|---|---|---|---|---|---|
| R-01 | Registry landing / patient search | `/patients` | Find an existing patient before registration | Search, open record, register patient | initial, loading, no match, results, capped, invalid, unavailable, denied | Activity #1 |
| R-02 | Registration | `/patients/new` | Search-first creation of a central patient record | Search, continue, register, review duplicates, open record | search, no match, form, validation, duplicate review, registered, unavailable, denied | Existing M1 preview; production contract blocked |
| R-03 | Patient workspace | `/patients/[patientId]` | Longitudinal identity and demographic view | Review identity, contact, address, next of kin, provenance, history | found, not found, denied, unavailable | Existing preview; correction/lifecycle blocked |
| R-04 | Duplicate review | Within `/patients/new` | Review candidates before creating a new record | Compare, open existing, register as new with reason | possible, strong, override error, empty | Existing preview; server review reference blocked |
| R-05 | Correction | Dialog or nested route under `/patients/[patientId]` | Correct demographics with reason and history | Save correction, cancel | edit, validation, confirm, denied, unavailable | Blocked: M8, permissions, audit |
| R-06 | Lifecycle action | Dialog under `/patients/[patientId]` | Move active/inactive/deceased with confirmation | Confirm transition, cancel | confirm, validation, denied, unavailable | Blocked: M8, permissions, audit |
| R-07 | Identity verification | Action in patient workspace | Move pending to verified under approved workflow | Verify, cancel | pending, verified, denied, unavailable | Blocked: approved verification workflow |
| R-08 | Encounter history / foundation | Patient workspace section or nested route | Patient encounter history and minimal create/view/close | View, create, close | empty, loading, list, denied, unavailable | Blocked: M9, DEC-005, department registry, clinician model |
| R-09 | Record history | Patient workspace section | Authorized audit/history read | View (filter only if approved) | list, restricted, denied, unavailable | Blocked: durable audit, CR-009 |

Patient merge is excluded from V1.0 and has no screen.

### 5.4 Main user journeys

#### Journey 1 - Find an existing patient

1. Staff opens Registry.
2. Staff searches by hospital ID, name tokens, phone, or exact date of birth.
3. Results show the minimum identity fields and identity status.
4. Staff opens the patient workspace.
5. Staff confirms the patient banner and proceeds with the intended operational task.

No new patient record is created. Search state is never placed in the URL.

#### Journey 2 - Register a new patient

1. Staff opens Registry and searches first.
2. If no record matches, staff chooses "None of these - continue registration".
3. Staff completes identity, contact, address, and next-of-kin sections.
4. Staff reviews the entered details in a summary.
5. The server reruns duplicate detection.
6. If candidates exist, staff reviews them and either opens an existing record or records an override
   reason for a strong candidate.
7. Registration succeeds; the hospital ID and identity status are shown.
8. Staff opens the new record or registers another patient.

#### Journey 3 - Duplicate review

1. Candidates are shown with strength, reasons, score, and a comparison against entered values.
2. Staff can open an existing record and abandon the new registration.
3. If continuing as a new patient, a reason is required when a strong candidate exists.
4. The server-issued review reference and override reason are submitted with registration.
5. The review outcome is recorded in provenance and audit.

#### Journey 4 - Review a patient record

1. Staff opens the patient workspace.
2. The patient banner shows name, hospital ID, sex, date of birth/age, identity status, and synthetic
   status.
3. Staff reviews identity, contact, address, next of kin, registration provenance, and duplicate
   review outcome.
4. Encounter history and record history appear only when authorized and available.

#### Journey 5 - Correct a record or change lifecycle state (future)

1. Staff chooses an allowed action from the patient workspace.
2. The system checks permission and shows current values.
3. Staff enters proposed values and a reason.
4. Staff confirms the change.
5. The record updates with append-only history and audit.

#### Journey 6 - Encounter foundation (future)

1. Staff opens the patient workspace and selects Encounters.
2. Staff views patient-linked encounter history.
3. Staff creates a minimal encounter with approved classification, responsible clinician, and
   participating departments.
4. Staff views or closes the encounter according to permission.
5. No clinical notes, orders, results, diagnosis, or triage are introduced.

### 5.5 Screen-by-screen layout

#### R-01 Registry landing / patient search

```text
+--------------------------------------------------------------------------+
| D-HOIP / Registry                                   [Registry preview]   |
+----------------------+---------------------------------------------------+
| Sidebar              | Registry                          [Register patient]|
|                      | Search the central patient record before creating |
|                      | a new patient.                                    |
|                      |                                                   |
|                      | [ Synthetic preview notice ]                      |
|                      |                                                   |
|                      | +-----------------------------------------------+ |
|                      | | Search patients                               | |
|                      | | [ Name, hospital ID or phone ] [ DOB ] [Search]| |
|                      | | Hint: name order does not matter...           | |
|                      | +-----------------------------------------------+ |
|                      |                                                   |
|                      | Initial: "Start with a search..."                 |
|                      | Loading: "Searching..."                           |
|                      | No match: "No patients matched. Check details or  |
|                      | register a new patient."                          |
|                      | Results: count + cap message + table/cards        |
+----------------------+---------------------------------------------------+
```

Layout notes:

- Single primary action: Register patient.
- Search panel is the first content block after the page header and synthetic notice.
- No metric cards. If future read models exist, a secondary "Recent registrations" or "Pending
  verification" panel may be added below the search, never above it.
- Desktop: table with sticky patient column.
- Tablet: table with sticky patient column and clear scroll affordance.
- Mobile: result cards, not a horizontally scrolling table.

#### R-02 Registration

```text
+--------------------------------------------------------------------------+
| Registry / Registration                              [Back to search]     |
| Register patient                                                         |
| Search first, review duplicates, then record the approved details.       |
+--------------------------------------------------------------------------+
| 1 Search  >  2 Details  >  3 Duplicate review  >  4 Registered           |
+--------------------------------------------------------------------------+
| Step 1: Search panel + results + "None of these - continue registration" |
| Step 2: Identity | Contact | Address | Next of kin                       |
|         + sticky review summary on desktop                               |
|         + error summary at top of form                                   |
| Step 3: Candidate comparison, strong-candidate warning, reason, actions  |
| Step 4: Hospital ID, identity status, open record, register another      |
+--------------------------------------------------------------------------+
```

Form rules:

- Keep the approved M1 fields only. Do not add allergies, alerts, payer, insurance, consent, or
  clinical fields.
- Exact date of birth and estimated age remain mutually exclusive.
- Estimated age remains stored as an estimate with an as-of date.
- Country remains fixed to Nigeria for V1.0.
- Required fields are marked in text and with the native `required` attribute where appropriate.
- Hints and errors are associated with their fields.
- The final action is explicit: "Register patient" after a review step, not "Review and register"
  with no review.
- Sensitive override and future correction/lifecycle actions require confirmation.

#### R-03 Patient workspace

```text
+--------------------------------------------------------------------------+
| Registry / Patient record                                                |
| Patient record                                                           |
+--------------------------------------------------------------------------+
| [ Patient banner: Name | Hospital ID | Sex | DOB/age | Identity status ]  |
| [ Synthetic patient record ]                                             |
+--------------------------------------------------------------------------+
| Overview | Encounters | Record history         (local sections, if data) |
+--------------------------------------------------------------------------+
| Identity                      | Contact                                  |
| Family name / Given name      | Primary phone / Secondary / Email        |
| Middle / Preferred            |                                          |
| Sex / DOB or estimated age    |                                          |
| Identity status               |                                          |
+-------------------------------+------------------------------------------+
| Address                       | Next of kin                              |
+-------------------------------+------------------------------------------+
| Registration provenance       | Duplicate review outcome                 |
+-------------------------------+------------------------------------------+
| Encounter history (future)    | Record history (authorized)              |
+--------------------------------------------------------------------------+
```

Layout rules:

- The patient banner is the identity anchor and remains visible while reviewing the page.
- Identity and verification status are separated from contact/address to support role-scoped views.
- "Not recorded" is used consistently for empty optional fields.
- The future encounter area becomes a structured "Encounters" section with an explicit empty state.
- The illustrative audit section remains clearly labelled until durable audit exists.
- Record actions (correct, verify, change status) are not shown as working controls in the preview.
  In a future increment they appear only when the server permission and contract exist.
- Do not put patient name or hospital ID in the global header or URL beyond the existing UUID route.

#### R-04 Duplicate review

```text
+--------------------------------------------------------------------------+
| 3. Review possible duplicates                                            |
| The server found existing records with matching identity information.    |
+--------------------------------------------------------------------------+
| [Strong match] Adeyemi, John        Score 85                             |
| Hospital ID | Sex | DOB | Phone | Identity status                         |
| Reasons: same family and given name; same exact date of birth            |
| Comparison: entered value vs candidate value for each matching field     |
| [Open existing record]                                                   |
+--------------------------------------------------------------------------+
| [Possible match] ...                                                     |
+--------------------------------------------------------------------------+
| Override reason (required for strong candidates)                         |
| [ textarea ]                                                             |
| [Open existing record] [Register as new patient] [Back to details]       |
+--------------------------------------------------------------------------+
```

Rules:

- Show candidate strength, reasons, and score.
- Show the entered values beside the candidate values for the matching fields.
- "Open existing record" is honest about what happens. Do not say "Use this patient" until a
  production link/selection workflow exists.
- A strong candidate requires an explanatory reason of at least the approved minimum length.
- The server rechecks and records the review outcome; the client flag alone is not proof.

#### R-05 to R-07 Correction, lifecycle, verification (future, blocked)

```text
Current value  ->  Proposed value
Reason (required)
[Cancel] [Confirm change]
```

- Current and proposed values are shown side by side.
- Reason is mandatory and visible in history.
- The action requires an explicit permission and step-up where approved.
- Confirmation is required before the change.
- The result is append-only history plus audit, not a destructive overwrite.
- These screens must not be built until M8 and the related approvals exist.

#### R-08 Encounter foundation (future, blocked)

```text
Encounters
[New encounter]  (permission-gated)
+------------------------------------------------------------------+
| Opened | Classification | Status | Responsible clinician | Dept(s) |
| ...                                                              |
+------------------------------------------------------------------+
Empty: "No encounters recorded for this patient."
```

- Classification includes emergency as a classification, not a department.
- Participating departments are links, not owners.
- Create/view/close only; no clinical notes, orders, results, diagnosis, or triage.
- Requires M9, DEC-005 hospital ratification, department registry, clinician/employee model, and
  explicit encounter/association authorization.

### 5.6 State matrix

| Screen | Loading | Empty / initial | Error | Success | Denied / unavailable |
|---|---|---|---|---|---|
| Registry landing | "Searching records..." with disabled Search | "Start with a search" guidance | Invalid query, unavailable service | Result count and results | Permission denied / service unavailable |
| Registration search | "Searching..." | "Complete a search to continue" | Invalid search, unavailable | No match or candidates | Permission denied |
| Registration form | Submit disabled while checking | Required fields empty | Field errors + error summary | Review summary | Unavailable |
| Duplicate review | "Checking duplicates..." | No candidates (server may skip review) | Override reason error | Registered | Denied |
| Patient workspace | Server render / fallback | Not applicable | Not found / unavailable | Patient banner + sections | Denied without revealing whether the record exists |
| Correction / lifecycle | Saving | Current values shown | Validation / conflict | Updated with history | Denied |
| Encounters | Loading list | "No encounters recorded" | Unavailable | List + create/close | Denied |

Loading text must be announced politely. Errors must explain recovery without exposing sensitive
detail. Denied states must not reveal whether a hidden record exists.

### 5.7 Responsive behaviour

| Width | Navigation | Registry landing | Registration | Patient workspace |
|---|---|---|---|---|
| >= 1024px | Fixed sidebar | Search panel + table; optional secondary panels below | Two-column form with sticky summary | Two/three-column detail grid; local section strip |
| 768-1023px | Drawer navigation | Search panel + table with sticky first column and scroll affordance | Two-column form; summary below or collapsible | Two-column detail grid; banner wraps |
| < 768px | Drawer navigation | Stacked search; result cards | One-column form; full-width controls; summary before final action | Single-column sections; banner wraps |

- Tap targets remain at least 44px.
- No critical information is hidden on mobile without an accessible alternative.
- Tables do not rely on horizontal overflow alone at mobile widths.
- Reduced-motion preference is respected.
- Focus order follows the visual order.

### 5.8 Design-system application

Keep the existing provisional tokens and improve them only where the Registry needs it:

- **Typography:** keep the humanist sans and monospace. Raise body/table text to 14px, metadata to
  12px, and form controls to 16px where mobile zoom or readability requires it. Keep identifiers,
  phone numbers, dates, and scores monospace with tabular numerals.
- **Spacing:** use the 4px base scale consistently: 4, 8, 12, 16, 24, 32, 48.
- **Colour:** teal primary; crimson only for critical/error/destructive; amber for warning and
  synthetic notices; neutral surfaces for standard content. Do not use colour alone for status.
- **Surfaces:** hairline borders and flat surfaces. No decorative gradients, large shadows, or
  rounded-card grids.
- **Status:** text + shape/dot + border, as in the existing `StatusBadge`. Do not introduce
  clinical status colours beyond the approved semantic set.
- **Motion:** only short state transitions already present; no decorative animation.
- **Focus:** retain the global 2px teal focus outline and visible focus on custom controls.
- **Content:** plain, active, specific labels. Keep one name per action through the flow ("Register
  patient" produces "Patient registered"; "Search" produces "Searching...").

---

## 6. Component strategy

### 6.1 Reuse

| Component / pattern | Decision | Reason |
|---|---|---|
| `AppShell`, `Header`, `Sidebar` | Reuse | Shell is stable and already accessible; no Registry-specific shell |
| `StatusBadge` | Reuse | Existing text + dot + border pattern; supports warning/positive/critical |
| `IdentityStatusBadge` | Reuse and improve copy | Maps pending/verified to the shared badge |
| `SyntheticNotice` | Reuse | Required preview safety notice |
| `PatientSearchForm` | Reuse with accessibility fixes | Shared by directory and registration |
| `PatientResultsTable` | Reuse on desktop; compose a card view on mobile | Avoids duplicate result logic |
| `PatientBanner` | Reuse and improve | Existing patient identity anchor |
| Patient page header / panel CSS | Reuse | Consistent with the current application |
| Error summary and field error pattern | Reuse | Already accessible and focused on submit |
| Table scroll region and sticky column | Reuse | Existing pattern with a mobile alternative |

### 6.2 Improve

| Component | Improvement | Why |
|---|---|---|
| `PatientDirectory` | Make the landing search-first; add explicit initial guidance; keep results server-driven | The landing must orient staff without fake dashboard metrics |
| `PatientSearchForm` | Associate hints and errors; possibly add a clear action; keep search state out of URLs | Accessibility and efficiency |
| `PatientResultsTable` | Add a mobile card rendering; improve headings and row action labels | Removes horizontal-scroll dependence at mobile widths |
| `PatientRegistration` | Add step context and review summary; compare candidates; honest "Open existing record" label; confirmation before override | Reduces errors and misleading interactions |
| `PatientProfileView` | Add local section structure; promote encounter area; clarify identity status and provenance | Supports the longitudinal workspace without clinical scope creep |
| `PatientBanner` | Tighten hierarchy and responsive wrapping; keep identity status visible | Identity must remain unmistakable |
| `Patients.module.css` | Introduce a small Registry spacing/type scale; responsive result cards | Consistency and readability |
| `src/lib/navigation.ts` | Rename "Patient records" to "Registry" and "Patient directory" to "Patient search" (proposed) | Matches the Registry workspace language; requires approval |
| `src/lib/workspace-context.ts` | Update breadcrumbs/titles for Registry and registration | Consistency between header and page |

### 6.3 Create

Only create what the current components cannot reasonably support. Keep new components local to the
Registry area unless reuse is proven.

| Proposed component | Location | Justification | Shared? |
|---|---|---|---|
| `PatientResultCard` | Inside `PatientResultsTable.tsx` or a local file beside it | Mobile-readable alternative to a 760px table; avoids duplicating result formatting | No, local |
| `RegistrationReviewSummary` | Beside `PatientRegistration.tsx` | Provides the missing pre-submit review and reduces registration errors | No, local |
| `DuplicateCandidateComparison` | Beside `PatientRegistration.tsx` | Shows entered values against candidate values; makes duplicate review defensible | No, local |
| `ConfirmActionDialog` | `src/components/` only when correction/lifecycle/encounter close are approved | Native `<dialog>` with focus management; reused by several sensitive actions | Yes, later, with approval |
| `FormField` | Deferred; only if form duplication becomes a demonstrated risk | Wraps label, hint, error, required marker, and aria wiring; justified only after the first UI increments | Shared, later, with approval |
| `EmptyState` | Deferred; local text pattern first | The current empty states are simple and consistent; a shared component is not yet justified | No, later |

Do not create:

- a second dashboard or metric-card library;
- a generic table library;
- a generic form or modal library before a second use case exists;
- a Registry department or department navigation group;
- clinical tabs or clinical status components outside approved V1.0 scope.

### 6.4 Component reuse audit (required before implementation)

For each new component, record:

| Field | Required answer |
|---|---|
| Proposed component | Name and purpose |
| Owning path | Local Registry, shared UI, core capability, or module |
| Existing candidates | Components and patterns reviewed |
| Decision | Reuse, compose, extend, or create |
| Reason | Why existing components are insufficient |
| Shared primitive | Whether a new shared primitive is introduced |
| Approval | Required before a new shared primitive is created |

---

## 7. Backend dependencies

### 7.1 Contract principles

- All mutations are server actions or route handlers behind a server-side trust boundary.
- Clerk authenticates; D-HOIP owns employee, role, permission, and scope records.
- The server rechecks every permission; UI visibility is not authorization.
- Every patient read and write is scope-checked. A denial must not reveal whether a patient exists.
- Mutations are transactional and idempotent.
- Sensitive actions write durable, append-only audit.
- No PHI in logs, URLs, browser storage, or error surfaces.

### 7.2 Required contracts

These are proposed shapes, not approved schemas. Exact names, permissions, and field lists require
Gate 2, Gate 3, Gate 4, and Gate 5 review.

```ts
type ActorContext = {
  employeeId: string;
  permissions: ReadonlySet<string>;
  scopes: readonly Scope[];
};

// Search and read
searchPatients(input: SearchPatientsInput, actor: ActorContext):
  Promise<SearchPatientsResult | Denied | Unavailable>;

getPatientWorkspace(patientId: string, actor: ActorContext):
  Promise<PatientWorkspace | NotFound | Denied | Unavailable>;

// Registration and duplicate review
beginDuplicateReview(input: RegisterPatientInput, actor: ActorContext):
  Promise<{ reviewId: string; candidates: DuplicateCandidate[]; hasStrongCandidate: boolean } | Denied>;

registerPatient(input: RegisterPatientInput, options: {
  reviewId?: string;
  overrideReason?: string;
  submissionKey: string;
}, actor: ActorContext):
  Promise<RegisteredPatient | DuplicateReview | Invalid | Denied | Conflict>;

// Identity lifecycle
verifyPatientIdentity(patientId: string, evidenceReference: string, actor: ActorContext):
  Promise<PatientWorkspace | Invalid | Denied | Conflict>;

correctPatient(patientId: string, patch: PatientCorrection, reason: string, actor: ActorContext):
  Promise<PatientWorkspace | Invalid | Denied | Conflict>;

transitionPatientStatus(patientId: string, transition: PatientLifecycleTransition, reason: string, actor: ActorContext):
  Promise<PatientWorkspace | Invalid | Denied | Conflict>;

// Encounter foundation
listEncounters(patientId: string, actor: ActorContext):
  Promise<EncounterSummary[] | Denied | Unavailable>;

createEncounter(patientId: string, input: CreateEncounterInput, actor: ActorContext):
  Promise<EncounterSummary | Invalid | Denied | Conflict>;

closeEncounter(encounterId: string, reason: string, actor: ActorContext):
  Promise<EncounterSummary | Invalid | Denied | Conflict>;

// Audit read
listPatientAudit(patientId: string, actor: ActorContext):
  Promise<AuditEvent[] | Denied | Unavailable>;
```

Proposed permission families (names are illustrative until the DEC-006 matrix is approved):

| Action | Proposed permission |
|---|---|
| Search patients | `patient.search` |
| Read patient workspace | `patient.read` |
| Register patient | `patient.register` |
| Review duplicates | `patient.duplicate.review` |
| Override a strong duplicate | `patient.duplicate.override` |
| Verify identity | `patient.identity.verify` (name to be approved) |
| Correct demographics | `patient.correct` |
| Change lifecycle | `patient.lifecycle.transition` (name to be approved) |
| Read record history | `patient.audit.read` (restricted) |
| Create/view/close encounter | `encounter.create`, `encounter.read`, `encounter.close` (names to be approved) |

### 7.3 Existing capabilities that can be reused

- Domain validation and normalization.
- Deterministic duplicate matching and reasons.
- Hospital ID format `D2C-YYYY-NNNNNN` and Africa/Lagos year handling.
- Search result cap and minimal projection.
- Registration service orchestration and server-side duplicate recheck.
- Preview guard and fail-closed production behavior.
- Existing UI components and CSS tokens.
- Stage B Clerk subject verification, employee-link check, and transaction-claim pattern.

### 7.4 Capabilities blocked by database, authentication, authorization, or approval

| Capability | Blocked by | Current state |
|---|---|---|
| Persistent patient search and profile | PostgreSQL schema, Drizzle migrations, Gate 4, Gate 5 | In-memory preview only |
| Hospital ID uniqueness and exhaustion handling | Database sequence/unique constraint, transaction design | Process-local preview allocator |
| Server-enforced permission checks | Clerk employee link, role/permission matrix, server authorization | Preview guard only |
| Server-issued duplicate review reference | Session-bound review contract, authoritative lookup | Client-asserted preview |
| Durable append-only audit | Audit schema, write path, restricted read, retention direction | Illustrative in-memory events |
| Identity verification workflow | Approved verification rules and evidence handling | Status display only |
| Patient correction | M8 scope, permission, reason, append-only history, audit | Not implemented |
| Patient lifecycle | M8 scope, controlled transitions, permission, audit | Not implemented |
| Encounter foundation and minimal workflow | M9, DEC-005 ratification, department registry, clinician/employee model, encounter authorization, audit | Placeholder only |
| Department registry | CR-001, DEC-016, ORG-01/ORG-02 | Navigation label only |
| Registry landing work panels | Read models for recent registrations, pending verification, duplicate outcomes | No contract; do not fake metrics |
| Patient merge | Excluded from V1.0; separate future approval | Not designed |

### 7.5 Error and state contract

The UI needs a typed result rather than free-text exceptions:

- `invalid` with field errors;
- `duplicate_review` with review reference and candidates;
- `denied` without resource-existence leakage;
- `not_found` where revealing absence is safe;
- `conflict` for stale updates or idempotency mismatch;
- `unavailable` for dependency failure;
- `registered` / `updated` for success.

The preview currently uses string errors and a preview guard. Production UI states must not be built
on the assumption that these strings are the final contract.

---

## 8. Implementation sequence

All increments are blocked until this design and the relevant authorization are approved. No package
installation, schema, migration, authentication, or database change is part of any UI increment
unless separately approved.

### Increment 0 - Design gate (this document)

- **Scope:** investigation, design, component strategy, backend dependency map, implementation
  sequence.
- **Files:** this document and a documentation index entry only.
- **Dependencies:** none for documentation.
- **Acceptance:** design reviewed; unresolved decisions listed; no application code changed.
- **Tests:** not applicable.

### Increment 1 - Registry landing and search experience (UI-only, synthetic preview)

- **Scope:** make `/patients` the search-first Registry landing; clarify hierarchy; add a
  mobile-readable result presentation; fix search hint/error associations; keep search state out of
  URLs; update Registry navigation labels and workspace context if approved.
- **Files likely affected:** `src/app/(workspace)/patients/page.tsx`,
  `src/components/patients/PatientDirectory.tsx`,
  `src/components/patients/PatientSearchForm.tsx`,
  `src/components/patients/PatientResultsTable.tsx`,
  `src/components/patients/Patients.module.css`,
  `src/lib/navigation.ts`,
  `src/lib/workspace-context.ts`.
- **Dependencies:** design approval; existing M1 authorization for the synthetic preview; no new
  backend contract.
- **Acceptance:** search and existing tests behave identically; results are readable at 390/820/1280;
  keyboard focus and labels are correct; no PHI in URL or browser storage; no fake metrics; no new
  dependency.
- **Tests:** existing `npm test`, `npm run typecheck`, `npm run build`; manual keyboard and responsive
  checks; component automation only after test tooling approval.

### Increment 2 - Registration clarity and duplicate review (UI-only)

- **Scope:** add a visible step context and pre-submit review summary; use a fieldset/legend for age
  mode; associate hints/errors; compare entered values with candidates; change "Use this patient" to
  "Open existing record"; add confirmation before a strong-candidate override; keep the existing
  server actions and preview guard.
- **Files likely affected:** `src/components/patients/PatientRegistration.tsx`,
  `src/components/patients/PatientSearchForm.tsx`,
  `src/components/patients/Patients.module.css`; possibly local review/comparison subcomponents.
- **Dependencies:** Increment 1; existing M1 authorization; no new backend contract.
- **Acceptance:** duplicate flow remains deterministic; strong override still requires the reason;
  no silent registration; keyboard and screen-reader path through search, form, review, and duplicate
  steps; existing tests pass.
- **Tests:** existing domain/service tests; manual keyboard walkthrough; component tests only after
  tooling approval.

### Increment 3 - Patient workspace read-only refinement (UI-only)

- **Scope:** improve the patient banner; structure the profile into Overview, Encounters, and Record
  history; improve the future encounter empty state; keep correction/lifecycle actions absent or
  clearly unavailable; retain the illustrative-audit warning.
- **Files likely affected:** `src/app/(workspace)/patients/[patientId]/page.tsx`,
  `src/components/patients/PatientProfileView.tsx`,
  `src/components/patients/PatientBanner.tsx`,
  `src/components/patients/Patients.module.css`.
- **Dependencies:** Increment 1; existing M1 authorization; no persistence or audit claim.
- **Acceptance:** read-only profile remains accurate; no fake actions; no clinical fields; responsive
  layout at tablet/mobile; not-found behaviour unchanged.
- **Tests:** existing service/profile tests; manual keyboard/responsive checks.

### Increment 4 - Shared form and accessibility primitives (conditional)

- **Scope:** only if Increments 1-3 demonstrate duplication that harms accessibility or maintenance.
  Introduce a minimal `FormField` and, if sensitive actions are approved, a `ConfirmActionDialog`.
  Update the component inventory first.
- **Files likely affected:** new files under the existing component structure, plus Registry form
  components and CSS.
- **Dependencies:** design approval; component reuse audit; no new dependency without approval.
- **Acceptance:** all fields keep their labels, hints, errors, and keyboard behaviour; reduced
  duplication; no design-system rewrite.
- **Tests:** component tests after approved test tooling; manual accessibility checks.

### Increment 5 - Authentication and permission-aware Registry states (blocked)

- **Scope:** replace preview-only access with Clerk-authenticated, employee-linked, permission-checked
  Registry routes; add denied/unavailable states; no patient data exposure.
- **Files likely affected:** `src/proxy.ts`, patient pages and actions, server auth/authorization
  modules, new denial/error UI.
- **Dependencies:** M4, DEC-006 matrix, CR-015 configuration, Gate 3/5, approved Clerk dev setup.
- **Acceptance:** unauthenticated, unlinked, inactive, and revoked users are denied; permitted users
  see only permitted fields; negative authorization tests pass.
- **Tests:** Clerk and permission tests; cross-scope and IDOR tests; no PHI leakage tests.

### Increment 6 - Patient correction and lifecycle UI (blocked)

- **Scope:** correction form/dialog with current/proposed values, mandatory reason, confirmation, and
  append-only history; lifecycle transition confirmation for active/inactive/deceased.
- **Files likely affected:** patient workspace routes/components, new form/dialog components, server
  actions, tests.
- **Dependencies:** M8, approved correction/lifecycle rules, permissions, durable audit, Gate 5.
- **Acceptance:** invalid transitions are blocked; reason is required; history and audit preserve
  prior values; permissions are enforced server-side.
- **Tests:** transition and correction tests; audit tests; negative authorization tests.

### Increment 7 - Encounter foundation UI (blocked)

- **Scope:** patient encounter history and minimal create/view/close UI; classification, responsible
  clinician, participating departments, status, opened/closed timestamps.
- **Files likely affected:** patient workspace and encounter routes/components, server actions, tests.
- **Dependencies:** M9, DEC-005 ratification, department registry, clinician/employee model,
  encounter/association authorization, audit, Gate 5.
- **Acceptance:** every encounter links to exactly one patient; emergency is a classification, not a
  department; departments participate without owning the encounter; create/view/close is authorized
  and audited; no clinical workflow is introduced.
- **Tests:** patient-link, classification, participation, status-transition, authorization, and audit
  tests.

### Increment 8 - Registry landing work panels (blocked)

- **Scope:** only if approved read models exist for recent registrations, pending verification, and
  duplicate review outcomes. Do not add synthetic metric cards.
- **Files likely affected:** Registry landing and read-model query modules.
- **Dependencies:** persistent registry, audit/read models, permissions.
- **Acceptance:** every panel reconciles to a real source; no decorative charts; empty/error/denied
  states are explicit.
- **Tests:** reconciliation, authorization, and empty-state tests.

---

## 9. Risks and decisions

### 9.1 Risks

| ID | Risk | Mitigation |
|---|---|---|
| R-01 | Scope creep into clinical, encounter, billing, or pharmacy workflows | Keep V1.0 boundaries visible; no clinical fields or tabs |
| R-02 | Building UI for an unapproved backend capability | Gate actions; show explicit unavailable states; no fake working controls |
| R-03 | Treating Registry as a department | Model it as a shared capability/workspace; document CR-002 |
| R-04 | Treating the preview duplicate flow as a production control | Design for a server-issued review reference; keep the current limitation visible |
| R-05 | PHI leakage through URLs, storage, logs, or screenshots | Keep search state in memory; no PHI in URLs; synthetic data only |
| R-06 | Accessibility regressions from custom components | Native semantics; associated labels/hints/errors; keyboard and screen-reader checks |
| R-07 | Over-refactoring shared components | Reuse first; keep new components local; require a reuse audit for shared primitives |
| R-08 | Missing component/E2E/a11y test tooling | Treat tooling installation as a separate approved increment |
| R-09 | In-memory data loss mistaken for persistence | Keep the synthetic notice; never claim durability |
| R-10 | Interactive validation was limited in the agent environment because the Next.js dev HMR socket failed; this is not established as an application defect | Re-verify in a normal development session; do not treat this as product evidence |

### 9.2 Decisions requiring approval before implementation

| ID | Decision | Recommended option |
|---|---|---|
| D-01 | Registry landing route | Keep `/patients` as the Registry landing; do not add a separate `/registry` dashboard in V1.0 |
| D-02 | Navigation labels | Rename "Patient records > Patient directory" to "Registry > Patient search" |
| D-03 | Registration flow shape | Keep the existing four phases, add a visible stepper and a pre-submit review; avoid a new wizard framework |
| D-04 | Duplicate review placement | Keep it embedded in registration; do not add a separate duplicate queue without a backend contract |
| D-05 | Correction, lifecycle, and verification UI | Design them now; implement only after M8 and the required approvals |
| D-06 | Encounter foundation UI | Design the minimal create/view/close surface; implement only after M9, DEC-005, department registry, and clinician model |
| D-07 | Permission names and UI gating | Use illustrative names in this design; approve the exact matrix before implementation |
| D-08 | New shared components | Approve `FormField`/`ConfirmActionDialog` only after Increments 1-3 demonstrate the need |
| D-09 | Test tooling | Approve React Testing Library, jsdom, Playwright, and axe separately; do not install during this gate |
| D-10 | Missing D-HOIP UI design skill | Confirm whether `.opencode/skills/dhoip-ui-design/SKILL.md` should be installed or supplied; do not install without approval |
| D-11 | Registry dashboard panels | Defer until approved read models exist; do not use synthetic metric cards |

---

## 10. Access requirements

No additional access is required to complete this design gate. The work used local source and
documentation only. No Supabase, Clerk, database, environment, or credential access was used.

For future implementation, the following would be needed, each under separate approval:

- a read-only view of the approved development database schema (or migrations applied by an
  authorized human) for inspection;
- an approved Clerk development application and synthetic test user for sign-in and authorization
  flows;
- the missing D-HOIP UI design skill file, if the owner wants it applied;
- approved component/E2E/accessibility test tooling.

Do not send passwords, secret keys, service-role keys, or real patient data in chat.

---

## 11. Verification performed and limitations

- Confirmed repository root, branch, worktree, and pre-existing uncommitted changes.
- Inspected routes, layouts, shell, navigation, design tokens, Registry components, domain modules,
  service, repository, actions, preview guard, tests, CI, and relevant governance and architecture
  documents.
- Inspected the available `frontend-design` skill and the D-HOIP local design reference material.
  The referenced `.opencode/skills/dhoip-ui-design/SKILL.md` was not present in either worktree.
- Rendered the Registry pages at 1280px, 820px, and 390px for visual/layout inspection.
- Did not run `npm test`, `npm run typecheck`, or `npm run build` in this design task. The recorded
  documentation reports them passing previously; that evidence was not re-verified here.
- Interactive client-side validation was limited because the local Next.js dev HMR WebSocket failed
  in the agent environment. This is recorded as an environment limitation, not an established
  application defect.
- No application source code was changed. A generated `next-env.d.ts` change from starting the dev
  server was reverted. No commit, push, branch switch, migration, package install, environment change,
  or remote service access occurred.

---

## 12. Related documents

- [`../01-requirements/V1_0_SCOPE.md`](../01-requirements/V1_0_SCOPE.md)
- [`../01-requirements/V1_0_REQUIREMENTS_TRACEABILITY.md`](../01-requirements/V1_0_REQUIREMENTS_TRACEABILITY.md)
- [`../02-architecture/PATIENT_REGISTRY_M1.md`](../02-architecture/PATIENT_REGISTRY_M1.md)
- [`../02-architecture/V1_0_DOMAIN_FOUNDATIONS.md`](../02-architecture/V1_0_DOMAIN_FOUNDATIONS.md)
- [`../02-architecture/ARCHITECTURE_FOUNDATION.md`](../02-architecture/ARCHITECTURE_FOUNDATION.md)
- [`../00-governance/STATUS_AND_APPROVAL.md`](../00-governance/STATUS_AND_APPROVAL.md)
- [`../00-governance/CONFLICT_REGISTER.md`](../00-governance/CONFLICT_REGISTER.md)
- [`../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md`](../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md)
- [`../03-delivery/V1_0_MILESTONE_AND_DEPENDENCY_PLAN.md`](../03-delivery/V1_0_MILESTONE_AND_DEPENDENCY_PLAN.md)
