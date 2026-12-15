# D-HOIP V1.0 - UI Text and Button Audit

**Date:** 2026-11-28
**Status:** source-level audit complete; authenticated visual audit not performed.

## 1. Scope

Reviewed the patient registration, patient search, patient profile, dashboard, doctor workspace,
department administration, and staff administration components for:

- corrupted or mojibake text;
- labels that imply an action that does not exist;
- buttons that are enabled for an unauthorized or impossible action;
- technical identifiers shown to clinical users;
- error text that exposes implementation details.

## 2. Corrections applied

| Area | File | Correction |
|---|---|---|
| Patient registration | `src/components/patients/PatientRegistration.tsx` | Replaced corrupted characters with readable labels |
| Patient search | `src/components/patients/PatientSearchForm.tsx` | Corrected search/help text |
| Patient profile | `src/components/patients/PatientProfileView.tsx` | Corrected profile and verification text |
| Duplicate review | `src/modules/patient-registry/domain/registration-progress.ts` | Replaced the misleading “Skipped” outcome with an explicit unfinished/search state |
| Staff administration | `src/components/staff/StaffAdmin.tsx` | Added session-revocation warning, retry button, and warning state |
| Error handling | `src/app/error.tsx`, `src/app/global-error.tsx` | Generic user message plus a short reference; no exception or SQL text |

## 3. Button behavior review

- Navigation and dashboard cards are filtered by server-derived permissions.
- Doctor encounter controls are shown only when the employee can act in an active department.
- Staff deactivation is disabled for the signed-in employee's own record.
- The last active System Administrator cannot be deactivated or stripped of the role.
- Reactivation is blocked when session revocation has not succeeded; the UI explains why.
- Retry is visible only for an inactive employee with pending revocation.
- Buttons that submit a server action disable while pending and show a progress label.
- No button claims to delete clinical history; deactivation and revocation preserve records.

## 4. Wording review

- Clinical screens use “patient”, “encounter”, “consultation”, “finalize”, and “addendum”.
- Administrative screens use “employee”, “role”, “department”, and “session revocation”.
- “Clerk” is retained only where an administrator needs to understand the external identity
  provider; clinical screens do not require it.
- “Restricted” is used instead of exposing `null` or a raw database value for unavailable metrics.
- Error text does not include UUIDs, SQL, stack traces, patient identifiers, or provider responses.

## 5. Verification

Source-level checks:

```text
npx tsc --noEmit
npm run build
npx playwright test
```

The existing Playwright suite covers unauthenticated boundaries only. It does not verify signed-in
clinical wording, permission-based button visibility, or session revocation in a browser.

## 6. Remaining visual checks

- Authenticated UAT with the identities in `AUTHENTICATED_HOSPITAL_UAT_RUNBOOK.md`.
- Mobile-width review of registration, search, profile, doctor, and staff screens.
- Keyboard-only navigation and focus order through all dialogs and forms.
- Screen-reader labels for icon-only buttons.
- Confirmation that no corrupted text appears in production fonts or generated PDFs, if added later.

These remain open and are part of the production UAT gate.
