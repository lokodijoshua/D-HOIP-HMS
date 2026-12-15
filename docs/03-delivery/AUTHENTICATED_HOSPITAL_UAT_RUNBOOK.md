# D-HOIP V1.0 - Authenticated Hospital UAT Runbook

**Status:** not executed. Unauthenticated Playwright checks are not a substitute.

## 1. Purpose

Verify the deployed application with real Clerk sign-in, real employee mappings, real department
scope, and clinician-reviewed test data in a controlled Preview or pre-production environment.

## 2. Test identity matrix

Create disposable test identities in the non-production Clerk instance. Do not use real patient
data or real staff credentials.

| Identity | Role | Department | Expected result |
|---|---|---|---|
| UAT Doctor A | Doctor | OPD | Can sign in, search patients, start and finalize an encounter |
| UAT Doctor B | Doctor | Another active department | Cannot act on Doctor A's department encounter |
| UAT Registry | Registry | Registry | Can register and search patients; cannot finalize clinical records |
| UAT Dept Admin | Department Administrator | Assigned department | Can manage the assigned department; cannot provision staff or escalate roles |
| UAT Sys Admin | System Administrator | All | Can provision and deactivate controlled test employees |
| UAT Inactive | No active employee record | None | Denied access |

## 3. Scenarios

### A. Sign-in and access

1. Sign in as UAT Doctor A. Confirm the dashboard and navigation match the role.
2. Open a direct URL for a screen outside the role's permission. Confirm denial without data
   disclosure.
3. Sign in as UAT Inactive. Confirm denial.
4. Confirm public sign-up is disabled and no sign-up link is available.

### B. Patient registry

1. Register a patient with synthetic test data.
2. Confirm the patient is created with a verified identity state and an audit event.
3. Search by the synthetic hospital ID and name.
4. Attempt a duplicate registration. Confirm the duplicate warning is explicit, not “Skipped”.
5. Open a legacy pending identity, if present, and confirm the verification action is visible and
   audited.

### C. Doctor consultation

1. As UAT Doctor A, start an encounter for an active OPD patient.
2. Save a draft and reload. Confirm the draft is retained.
3. Finalize the consultation. Confirm the final record is read-only except for an addendum.
4. Add an addendum with a reason. Confirm the audit trail.
5. As UAT Doctor B, attempt the same encounter. Confirm denial.
6. Close the encounter and confirm it no longer accepts documentation.

### D. Department administration

1. As UAT Dept Admin, create or update a department within the assigned scope.
2. Attempt to manage an out-of-scope department. Confirm denial.
3. Confirm department audit entries are visible only to authorized administrators.

### E. Staff lifecycle and session revocation

1. As UAT Sys Admin, provision a disposable UAT employee and assign a non-system role.
2. Sign in as that employee in a separate browser profile.
3. Deactivate the employee. Confirm the employee's next request is denied.
4. Confirm the employee record shows `inactive` and a session-revocation timestamp.
5. If revocation fails, confirm the warning appears and **Retry session revocation** is available.
6. Reactivate only after revocation succeeds. Confirm a fresh sign-in is required.
7. Confirm an administrator cannot deactivate the last System Administrator or change their own
   role.

### F. Privacy and errors

1. Trigger a harmless validation error. Confirm the message contains no SQL, stack trace, provider
   response, or patient data.
2. Confirm browser console and network responses contain no patient free text or secrets.
3. Confirm URLs do not contain patient names, diagnoses, or clinical notes.
4. Capture screenshots only after replacing patient identifiers with synthetic values.

## 4. Acceptance criteria

- Every row in the identity matrix has a recorded pass/fail.
- No cross-department or cross-role data is visible.
- Deactivation denies access before the next protected request.
- Session-revocation failure is visible and does not restore access.
- No clinical or patient data appears in logs, URLs, or error text.
- A clinician signs the clinical workflow result.
- A release engineer signs the access-control and privacy result.

## 5. Evidence record

| Scenario | Result | Tester | Date | Evidence reference |
|---|---|---|---|---|
| Sign-in and access | Not run | | | |
| Patient registry | Not run | | | |
| Doctor consultation | Not run | | | |
| Department administration | Not run | | | |
| Staff lifecycle/revocation | Not run | | | |
| Privacy and errors | Not run | | | |

This runbook does not authorize production use. Production UAT requires the same scenarios against
the approved production configuration with approved synthetic data.
