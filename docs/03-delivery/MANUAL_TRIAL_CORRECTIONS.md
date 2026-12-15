# Manual Trial Corrections

**Scope:** four issues found during the first local `dhoip_trial` manual trial.
**Status:** fixes verified locally; no managed database, managed SQL, or deployment was used.

## 1. Doctor access failure

### Findings

- The trial Doctor employee was active and had the `doctor` role.
- The Doctor role has the required permissions: `patient.search`, `patient.read`,
  `encounter.read`, `encounter.create`, `encounter.finalize`, `consultation.amend`.
- The employee had **no active department assignment** in the trial data.
- "Doctor" was also being treated as a department name in the trial setup. A department is an
  organizational unit; it is not the Doctor role.

### Root cause and correction

The Doctor workflow did not make the department requirement explicit, and provisioning accepted an
empty department. The workspace now requires an active department for an ordinary Doctor; System
Administrators are not dependent on a department for support access. The trial Doctor was assigned
the existing **General Outpatient (OPD)** department.

Provisioning now rejects a Doctor without an active department. Assigning the Doctor role to an
existing employee without an active department is also rejected. The UI states that the department
is required for Doctor. `/access-denied` now explains the possible causes instead of claiming only
that no employee is linked.

## 2. Pending Verification

New patient records are registered by an authorized Registry employee and are set to **verified**
atomically. The registration writes:

- `patient.registered`;
- `patient.hospital_id.allocated`;
- `patient.identity.verified` with the registering employee as actor and the registration time;
- `patient.duplicate.searched`;
- `patient.duplicate.reviewed` when candidates exist.

The verification event explicitly states that this is **internal registration verification**, not a
real-world identity-document verification.

Legacy records that remain pending are not silently changed. The patient profile shows a
permission-controlled **Verify registration** action for `patient.update` holders. Verification
writes `patient.identity.verified` with the current employee and timestamp.

## 3. Duplicate Search status

The previous progress component rendered `Skipped` when a no-match search completed. That was a UI
state bug, not a bypass. Duplicate progress is now derived by a tested pure function and distinguishes:

| Outcome | Display |
|---|---|
| Search not completed / registration bypassed in UI | Not checked |
| Search completed with no matches | No matches |
| Search failed | Search failed |
| Search returned matches, review not yet submitted | Review pending |
| Duplicate review currently required | Review required |
| Duplicate review completed | Reviewed |

Every registered patient records `patient.duplicate.searched` with the candidate count; candidate
review remains recorded when applicable. Existing idempotency and database duplicate protections are
unchanged.

## 4. Permission-aware navigation

- Navigation items declare the permissions that make them available.
- `AppShell` receives the server-derived effective permissions from the active employee.
- Unauthorized links are not rendered in desktop/mobile navigation.
- Planned/unavailable sections are no longer rendered as disabled navigation.
- Dashboard workspace cards are rendered only when the effective permissions allow them.
- Staff and department links are hidden from ordinary clinical/registry users.
- Direct URL access remains server-denied; hidden navigation is not the security boundary.

## 5. Logging and privacy

Application code has no patient-data logging. The search action returns results to the client and
does not log search terms, phone numbers, addresses, dates of birth, hospital IDs, clinical text, or
Clerk/database secrets. The only application `console.info` is the Stage B diagnostic, which logs
phase names and bounded error codes, not patient data.

Next.js development logging is framework-level and may differ from production logging; no claim is
made that framework development logs are PHI-free. Production logging/error reporting still requires
a reviewed redaction policy.

## 6. Tests added or updated

- Doctor with active OPD assignment can access clinical functionality.
- Doctor without active department is denied and provisioning/role assignment is rejected clearly.
- Existing clinical access tests cover consultation, draft, finalization, addendum and close.
- Registration auto-verification and legacy pending verification audit.
- Duplicate progress: no matches, failed search, unchecked, pending, current, reviewed.
- Navigation filtering for Registry, Doctor and Administrator permission sets.
- Existing duplicate/idempotency/authorization tests remain active.

## 7. Changed files

- `src/modules/patient-registry/server/service.ts`
- `src/modules/patient-registry/server/repository.ts`
- `src/modules/patient-registry/server/drizzle-repository.ts`
- `src/modules/patient-registry/server/actions.ts`
- `src/modules/patient-registry/domain/registration-progress.ts`
- `src/components/patients/PatientRegistration.tsx`
- `src/components/patients/IdentityStatusBadge.tsx`
- `src/components/patients/VerifyPatientButton.tsx`
- `src/app/(workspace)/patients/[patientId]/page.tsx`
- `src/server/auth/staff.ts`
- `src/modules/staff/server/service.ts`
- `src/components/staff/StaffAdmin.tsx`
- `src/modules/clinical/server/service.ts`
- `src/lib/navigation.ts`
- `src/components/shell/Sidebar.tsx`
- `src/components/shell/AppShell.tsx`
- `src/app/(workspace)/layout.tsx`
- `src/modules/operations/server/dashboard.ts`
- `src/components/dashboard/DashboardView.tsx`
- `src/app/access-denied/page.tsx`
- `tests/e2e/public-auth.spec.ts`

## 8. Local verification

- `npm run typecheck` — PASS
- `npm test` — **101 passed, 9 skipped, 0 failed**; 18 files passed, 1 skipped
- `npm run build` — PASS
- `npm run test:e2e` — **3 passed** public browser boundary tests
- `npx drizzle-kit check` — PASS
- `git diff --check` — PASS
- Local `dhoip_trial` doctor record now has an active OPD assignment; no patient data was added.

