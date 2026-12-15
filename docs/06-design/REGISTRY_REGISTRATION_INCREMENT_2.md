# Registry Registration and Duplicate Review - Increment 2

**Status:** PROPOSED. Investigation and design only. This document is not approved, does not approve
a gate, and does not authorize application code, schema, migration, dependency, authentication,
authorization, database, or environment change.

**Prepared:** 2026-11-26.

**Worktree and branch:** `C:/Projects/DHOIP-V1.0-Worktree`, branch
`feature/v1.0-patient-registry-encounter`.

**Relationship to the approved design direction:** this document refines the registration and
duplicate-review portions of
[`REGISTRY_UI_V1_0.md`](REGISTRY_UI_V1_0.md). It does not replace or amend that document.

**Data rule:** synthetic data only. No real patient, staff, or hospital data belongs in this design,
the preview, mockups, screenshots, fixtures, or tests.

---

## 1. Purpose

Investigate Increment 2, "Registration clarity and duplicate review", against the actual source
code, and propose a UI-only improvement path that does not imply missing backend or security
capabilities.

The investigation answers four questions:

1. What does the current four-phase registration workflow actually do?
2. What exactly triggers duplicate detection, and what does the current review contract prove?
3. Which improvements are safe with the existing contract?
4. Which improvements require a backend contract adjustment or a security/approval dependency?

This is a design gate. No implementation is authorized.

---

## 2. Source authority and constraints

### 2.1 Architecture constraints

- Patient identity is central and longitudinal.
- Registry is a functional workspace, not a department.
- Departments do not own patient identity or patient records.
- The existing service, repository, validation, duplicate-matching, and hospital-ID allocation
  boundaries remain unchanged unless separately approved.
- Synthetic-data-only development remains in force.
- No correction, lifecycle, encounter, billing, pharmacy, or reporting capability is introduced.

### 2.2 Governance constraints

| Source | Constraint |
|---|---|
| `docs/00-governance/STATUS_AND_APPROVAL.md` section 9 | `AUTH-PATIENT-M1-001` authorizes only the synthetic M1 preview, including duplicate-candidate review and server-side duplicate recheck. It does not authorize production authorization, persistence, audit, correction, or merge. |
| `docs/01-requirements/V1_0_SCOPE.md` section 4.5 | Duplicate detection and mandatory review before registration; `patient.duplicate.review` and `patient.duplicate.override` are required permissions in the proposed V1.0 scope. |
| `docs/01-requirements/V1_0_REQUIREMENTS_TRACEABILITY.md` PAT-04 | Required V1.0 work includes a server-issued review reference, the duplicate-review permission, and database lookup. The current preview is not that control. |
| `docs/02-architecture/PATIENT_REGISTRY_M1.md` section 4 | The server reruns matching, but `assertedHospitalId`, `duplicateReviewAcknowledged`, and `overrideReason` are caller-supplied. The server cannot prove human review. |
| `docs/00-governance/CONFLICT_REGISTER.md` CR-004 | Identity, duplicate, verification, correction, and merge rules remain open; the preview rules are not approved production policy. |
| `docs/00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md` DEC-006 | Minimum roles and permissions direction is approved, but the exact permission matrix is not complete. |
| Gate 5 | Remains blocked. No production implementation is authorized. |

---

## 3. Existing registration workflow and source flow (A)

### 3.1 Actual call path

```text
GET /patients/new
  -> src/app/(workspace)/patients/new/page.tsx
     -> isPatientPreviewEnabled()
     -> PatientRegistration (client component)

PatientRegistration phase = "search"
  -> PatientSearchForm
  -> searchPatientsAction(input)
     -> assertPatientPreviewEnabled()
     -> parseSearchPatientsInput()
     -> PatientRegistryService.search()
        -> InMemoryPatientRepository.allPatients()/findByHospitalId()
     -> SearchPatientsResult

PatientRegistration phase = "form"
  -> client required-field validation
  -> buildRegistrationInput()
  -> registerPatientAction(input, options)
     -> assertPatientPreviewEnabled()
     -> parseRegisterOptions(options)
     -> PatientRegistryService.register()
        -> parseRegisterPatientInput()
        -> idempotency lookup
        -> findDuplicateCandidates()
        -> strong/possible review gate
        -> repository.allocateHospitalId()
        -> repository.save()
        -> repository.appendAuditEvents()

Result
  -> "registered"  -> success phase
  -> "invalid"     -> form phase + field errors
  -> "duplicate_review" -> duplicate phase + candidates
  -> thrown error  -> form phase + form-level error
```

### 3.2 Step 1 - opening `/patients/new`

- `src/app/(workspace)/patients/new/page.tsx:15-43` renders the page, applies the preview guard, and
  mounts `PatientRegistration`.
- `PatientRegistration` is a client component: `src/components/patients/PatientRegistration.tsx:1`.
- The four phases are declared at
  `src/components/patients/PatientRegistration.tsx:33`:
  `search`, `form`, `duplicate`, `registered`.

### 3.3 Step 2 - search before registration

- Search state and results are held in client component state:
  `src/components/patients/PatientRegistration.tsx:223-235`.
- The search action is called at `src/components/patients/PatientRegistration.tsx:301-349`.
- `searchPatientsAction` calls the preview guard, parses the search input, and delegates to the
  service: `src/modules/patient-registry/server/actions.ts:39-50`.
- `PatientRegistryService.search` supports:
  - exact hospital ID with optional DOB filter;
  - name tokens in any order;
  - phone digits;
  - exact DOB-only search;
  - a 20-result cap and a minimal projection.
  Evidence: `src/modules/patient-registry/server/service.ts:118-205`.

### 3.4 Step 3 - continue to the form

- `continueToRegistration` only checks that a search has completed and that no exact hospital-ID
  match was found: `src/components/patients/PatientRegistration.tsx:351-358`.
- It does not require a zero-candidate result. A registrar can continue while candidates exist by
  using the explicit "None of these - continue registration" action at
  `src/components/patients/PatientRegistration.tsx:506-516`.
- The exact hospital-ID assertion is carried forward in state:
  `src/components/patients/PatientRegistration.tsx:326-338`, and is passed to registration at
  `src/components/patients/PatientRegistration.tsx:369-373`.

### 3.5 Step 4 - entering patient information and client validation

- The form is one `<form>` with three fieldsets:
  - Identity at `src/components/patients/PatientRegistration.tsx:550-802`;
  - Contact and address at `src/components/patients/PatientRegistration.tsx:804-990`;
  - Next of kin at `src/components/patients/PatientRegistration.tsx:992-1070`.
- Client validation checks required fields only:
  `src/components/patients/PatientRegistration.tsx:114-142`.
- The submit handler prevents default, runs client validation, and calls registration:
  `src/components/patients/PatientRegistration.tsx:402-412`.
- The submit label is "Review and register", but no review summary exists:
  `src/components/patients/PatientRegistration.tsx:1072-1079`.

### 3.6 Step 5 - server validation and registration

- `parseRegisterOptions` converts client-supplied options:
  `src/modules/patient-registry/server/actions.ts:12-36`.
- `parseRegisterPatientInput` performs server-side validation and normalization:
  `src/modules/patient-registry/domain/validation.ts:116-264`.
- `PatientRegistryService.register` then:
  - builds an idempotency fingerprint;
  - checks a process-local idempotency map;
  - reruns `findDuplicateCandidates`;
  - enforces the strong-candidate reason and acknowledgement rules;
  - allocates a hospital ID;
  - saves the patient to the in-memory repository;
  - appends illustrative in-memory audit events.
  Evidence: `src/modules/patient-registry/server/service.ts:207-380`.

### 3.7 Step 6 - duplicate review

- If candidates exist and the client has not acknowledged review, the service returns
  `status: "duplicate_review"` with candidates and `hasStrongCandidate`:
  `src/modules/patient-registry/server/service.ts:253-263`.
- If a strong candidate exists and the override reason is shorter than 8 characters, the service
  returns `duplicate_review` with `overrideReasonError`:
  `src/modules/patient-registry/server/service.ts:265-278`.
- The UI renders candidate cards, reasons, score, identity status, and an override textarea:
  `src/components/patients/PatientRegistration.tsx:1094-1221`.
- The candidate action is a Next.js link to the patient record:
  `src/components/patients/PatientRegistration.tsx:1161-1166`.

### 3.8 Step 7 - existing patient opening or continuation

- "Use this patient" is only a link to `/patients/[patientId]`:
  `src/components/patients/PatientRegistration.tsx:1161-1166`.
- There is no server operation in the current contract that selects, links, or associates the
  in-progress registration with an existing patient.
- The destination route is a separate page:
  `src/app/(workspace)/patients/[patientId]/page.tsx:17-61`.
- `PatientRegistration` keeps all form and search state in component state only:
  `src/components/patients/PatientRegistration.tsx:223-248`.
- There is no URL state, browser storage, or route-level context preserving the registration when
  the user opens a candidate. Returning does not have a source-level guarantee of preserving entered
  information.

### 3.9 Step 8 - success, failure, and recovery

- Success: `status: "registered"` moves to the success phase and shows the hospital ID:
  `src/components/patients/PatientRegistration.tsx:375-380`, `:1223-1272`.
- Invalid input: the service returns `invalid`; the UI moves back to the form and shows the error
  summary: `src/components/patients/PatientRegistration.tsx:382-386`, `:176-220`.
- Duplicate review: the UI renders candidates and the override field:
  `src/components/patients/PatientRegistration.tsx:388-391`.
- Service failure: the catch block sets a form-level error and returns to the form:
  `src/components/patients/PatientRegistration.tsx:392-396`.
- The error summary renders unknown keys as plain messages:
  `src/components/patients/PatientRegistration.tsx:205-214`.
- Idempotency is process-local and keyed only by `submissionKey`; it is not actor/session-bound:
  `src/modules/patient-registry/server/repository.ts:198-206`, `:321-337`.

### 3.10 Persistence boundary

- `InMemoryPatientRepository` is a process-local class, not an interface-backed production
  repository: `src/modules/patient-registry/server/repository.ts:203-338`.
- The service depends on the concrete class type:
  `src/modules/patient-registry/server/service.ts:113-115`.
- The repository singleton is created in-process:
  `src/modules/patient-registry/server/repository.ts:340-344`.
- There is no database, durable audit, or cross-instance uniqueness in the current preview.

---

## 4. Existing duplicate-detection and review contract (B)

### 4.1 What triggers duplicate detection

There are two distinct paths:

1. **Search** (`searchPatientsAction`):
   - exact hospital ID (with optional DOB filter);
   - name-token matching;
   - phone-digit matching;
   - DOB-only search;
   - capped at 20 results.
   This is a lookup path, not the authoritative registration-time duplicate check.
   Evidence: `src/modules/patient-registry/server/service.ts:118-205`.

2. **Registration** (`registerPatientAction`):
   - `findDuplicateCandidates` runs against every patient in the repository;
   - an asserted exact hospital ID short-circuits to a single strong candidate;
   - otherwise deterministic field matching and scoring produce candidates.
   Evidence: `src/modules/patient-registry/server/service.ts:245-279`,
   `src/modules/patient-registry/domain/duplicates.ts:180-219`.

### 4.2 Fields compared

| Field | Comparison | Strong when combined | Source |
|---|---|---|---|
| Family + given name | Normalized exact family + given key | Name + exact DOB; name + primary phone | `duplicates.ts:61-63`, `:110-127` |
| Primary phone | Normalized exact | Name + primary phone; primary phone + exact DOB | `duplicates.ts:65-68`, `:115-131` |
| Secondary phone | Normalized exact | Possible only | `duplicates.ts:70-73`, `:137-139` |
| Email | Normalized exact | Possible only | `duplicates.ts:75-78`, `:141-143` |
| Next-of-kin phone | Normalized exact | Possible only | `duplicates.ts:80-83`, `:145-147` |
| Exact DOB | Exact string | Name + DOB; primary phone + DOB | `duplicates.ts:85-87`, `:110-135` |
| Estimated age + sex | Same value/unit and as-of dates within 90 days, same sex | Possible only | `duplicates.ts:89-108`, `:149-151` |
| Asserted hospital ID | Normalized exact | Strong, score 100 | `duplicates.ts:180-202` |

No fuzzy name similarity is used. Name matching alone is possible, not strong. Evidence:
`duplicates.ts:110-151`.

### 4.3 Candidate response

`DuplicateCandidate` contains only:

```ts
{
  patient: PatientSummary;
  strength: "strong" | "possible";
  reasons: string[];
  score: number;
}
```

`PatientSummary` contains only UUID, hospital ID, family/given name, sex, DOB display, primary phone,
and identity status. Evidence: `src/modules/patient-registry/domain/types.ts:117-135`.

The response therefore does **not** include:

- secondary phone;
- email;
- next-of-kin name/relationship/phone;
- address;
- raw exact DOB (only the display string);
- identity evidence or registration provenance.

This matters because reasons can cite "Same email address" or "Same next-of-kin phone" while the
candidate summary does not show the matching value. The registrar cannot independently verify every
reason from the response. Evidence: `duplicates.ts:137-147`; `types.ts:117-126`.

### 4.4 Does the server independently revalidate?

Yes, for validation and matching:

- `parseRegisterPatientInput` revalidates and normalizes the submitted data:
  `validation.ts:116-264`.
- `findDuplicateCandidates` reruns against the repository:
  `service.ts:245-249`.
- The strong-candidate override reason is rechecked server-side:
  `service.ts:265-278`.

No, for proof of human review:

- `duplicateReviewAcknowledged` is a client boolean parsed from unknown input:
  `actions.ts:31-36`.
- `overrideReason` and `assertedHospitalId` are client-supplied:
  `actions.ts:18-29`.
- `submissionKey` is a client-generated idempotency key:
  `PatientRegistration.tsx:106-112`, `:369-373`.
- There is no server-issued review identifier, no candidate-set binding, no session binding, and no
  signed or stored review reference in `RegisterPatientOptions`:
  `types.ts:153-158`; `service.ts:245-279`.

### 4.5 Can the server establish that the registrar reviewed a candidate?

No. The server can establish that:

- the caller sent `duplicateReviewAcknowledged: true`;
- the submitted data still matches at least one existing patient;
- a strong candidate has an override reason of at least 8 characters.

It cannot establish that:

- the registrar saw the candidate list;
- the registrar opened or compared a candidate;
- the registrar reviewed the specific candidate set returned earlier;
- the review occurred in the current authenticated session;
- the caller is authorized with `patient.duplicate.review` or `patient.duplicate.override`.

The M1 architecture document explicitly records this limitation:
`docs/02-architecture/PATIENT_REGISTRY_M1.md:106-115`.

### 4.6 Can a candidate be selected or linked through an existing operation?

No.

- The UI label "Use this patient" is a `Link` to `/patients/[patientId]`:
  `PatientRegistration.tsx:1161-1166`.
- There is no `linkPatient`, `selectPatient`, or `associateEncounter` action in the current server
  actions or service.
- The only registration outcome is creating a new patient after the review gate.
- The success phase creates a new record; it does not attach the registration to an existing patient:
  `service.ts:281-379`.

The current label is therefore misleading. The honest current behavior is "Open existing record",
which abandons the in-progress registration.

### 4.7 What prevents a registrar from bypassing review?

UI-level friction only:

- The form is not shown until a search has been completed:
  `PatientRegistration.tsx:351-358`.
- Exact hospital-ID search matches block continuation:
  `PatientRegistration.tsx:499-516`.
- When the server finds candidates, the UI enters the duplicate phase:
  `PatientRegistration.tsx:388-391`.
- The duplicate phase requires an override reason for strong candidates:
  `PatientRegistration.tsx:1172-1196`.

What does not prevent bypass:

- A caller can submit `duplicateReviewAcknowledged: true` directly:
  `actions.ts:31-36`; `service.ts:253-279`.
- A possible-only candidate set can be registered with the boolean alone and no reason:
  `service.test.ts:213-236`.
- A strong candidate can be registered with any 8+ character reason:
  `service.test.ts:172-211`.
- If `assertedHospitalId` is omitted, an existing hospital ID is not inferred from other fields:
  `service.test.ts:114-132`.
- There is no permission check, no actor context, no review expiry, and no server-issued review
  reference.
- The `PatientPreviewUnavailableError` production guard is a preview safety control, not
  authorization.

The current flow is workflow enforcement for a synthetic preview. It must not be described as a
secure mandatory-review implementation.

### 4.8 What happens if a candidate is opened and the registrar returns?

- The candidate link navigates to `/patients/[patientId]`.
- `PatientRegistration` state is component-local and is not stored in the URL or browser storage:
  `PatientRegistration.tsx:223-248`.
- No route-level context or draft mechanism exists.
- The source does not preserve the candidate review, search results, form data, or submission key
  across that navigation.
- Browser back/forward behavior may vary, so preservation cannot be guaranteed.
- The architecture prohibits patient records in browser local storage, session storage, or cookies:
  `STATUS_AND_APPROVAL.md:228-229`.

A UI-only solution should avoid promising preservation. The safest current options are:

1. open the existing record in a new tab and keep the registration tab intact; or
2. warn that leaving abandons the registration; or
3. add an approved in-memory draft mechanism later, without browser persistence.

### 4.9 Is there a server-issued, session-bound review reference?

No. There is no review ID, candidate-set token, expiry, actor/session binding, or one-time review
consumption in the current types, actions, service, or repository. The only review-related inputs are
the client boolean, reason, asserted hospital ID, and submission key:
`types.ts:153-158`; `actions.ts:12-36`.

This is a backend/security dependency, not a UI polish item.

---

## 5. Findings (C)

### 5.1 UI/UX problems

| ID | Finding | Evidence | Impact |
|---|---|---|---|
| UX-01 | No persistent step indicator. The four phases are shown only as separate panel headings. | `PatientRegistration.tsx:443`, `:524`, `:1094`, `:1223` | Registrars lose context during a long flow |
| UX-02 | "Review and register" does not show a review; it submits directly. | `PatientRegistration.tsx:1072-1079` | Unclear commitment point; accidental submission risk |
| UX-03 | "Use this patient" actually opens the existing record and abandons the registration. | `PatientRegistration.tsx:1161-1166` | Misleading label; state loss |
| UX-04 | Candidates are not compared with the values entered. | `PatientRegistration.tsx:1114-1169`; `types.ts:117-135` | Registrar must recall entered data; slower, less reliable review |
| UX-05 | Candidate summary lacks secondary phone, email, next-of-kin, address, and raw DOB, although reasons can cite those fields. | `types.ts:117-126`; `duplicates.ts:137-147` | Some match reasons cannot be independently verified in the UI |
| UX-06 | Candidate names are paragraphs, not headings; the candidate cards are not a labelled list or region. | `PatientRegistration.tsx:1113-1120` | Weaker screen-reader navigation |
| UX-07 | Age-mode radios are not inside a `fieldset`/`legend`; the group is not programmatically marked required. | `PatientRegistration.tsx:654-685` | Screen-reader grouping and required-state clarity |
| UX-08 | Some hints are not associated with their fields, including the primary-phone hint and the estimated-age hint. | `PatientRegistration.tsx:681-684`, `:828-831`; `errorAttributes` `:152-159` | Assistive technology may miss format guidance |
| UX-09 | Phase focus moves to headings, but there is no step announcement or live progress context. | `PatientRegistration.tsx:258-266` | Screen-reader users can lose their place |
| UX-10 | "None of these - continue registration" is available while candidates exist without explaining that the server will recheck. | `PatientRegistration.tsx:506-516`, `:1094-1221` | Could encourage continuation without review |
| UX-11 | Candidate action is a small text link, not a 44px action. | `PatientRegistration.tsx:1161-1166`; `Patients.module.css:204-209` | Touch-target accessibility risk on mobile/tablet |
| UX-12 | No pre-submit summary of entered identity, contact, address, and next-of-kin values. | `PatientRegistration.tsx:544-1089` | Higher error risk in a long form |
| UX-13 | The registration search still passes only one error prop; date-of-birth errors are not mapped to the date field. | `PatientRegistration.tsx:455-464`; `PatientSearchForm.tsx:14-25` | Date errors appear under the wrong field on registration search |
| UX-14 | Candidate score has no explanation; reasons are more actionable. | `PatientRegistration.tsx:1157-1160` | Score may be over-trusted or ignored |
| UX-15 | No confirmation beyond the strong-candidate reason before creating a new record. | `PatientRegistration.tsx:1198-1208` | Sensitive override lacks an explicit acknowledgement |

### 5.2 Functional gaps

| ID | Gap | Evidence | Impact |
|---|---|---|---|
| FN-01 | No server-issued, session-bound review reference. | `types.ts:153-158`; `actions.ts:12-36`; `service.ts:245-279` | Mandatory review is client-asserted; production control missing |
| FN-02 | No candidate selection/link operation. | `PatientRegistration.tsx:1161-1166`; no corresponding action/service | UI cannot honestly offer "use this patient" |
| FN-03 | No candidate detail contract. | `types.ts:117-135` | Full comparison cannot be built from the existing response |
| FN-04 | No duplicate-review or override permission enforcement. | `actions.ts:39-77`; `service.ts:207-279` | Any preview caller can invoke the actions |
| FN-05 | No durable review audit; only candidate count, strength, and reason are stored. | `service.ts:326-366` | No evidence of which candidates were reviewed |
| FN-06 | No state preservation when opening a candidate. | `PatientRegistration.tsx:222-248`, `:1161-1166` | Entered information may be lost |
| FN-07 | No registration UI tests. | `package.json`; `actions.test.ts:21-38` | UI regressions and review-flow regressions are not gated |
| FN-08 | Idempotency and repository state are process-local. | `repository.ts:203-338`; `service.ts:218-243` | Not production-safe |
| FN-09 | No evidence that the caller actually viewed the candidate set. | `service.ts:253-279`; `PATIENT_REGISTRY_M1.md:106-115` | Cannot claim secure mandatory review |

### 5.3 Accessibility and responsive observations

- The form field grid becomes two columns at 720px and one column below:
  `Patients.module.css:232-237`, `:815-821`.
- Candidate cards become two columns at 720px and one column below:
  `Patients.module.css:546-559`, `:824-826`.
- Candidate names are `<p>` elements at `PatientRegistration.tsx:1120`.
- Age-mode radios lack a fieldset/legend at `PatientRegistration.tsx:654-685`.
- Hints are not consistently referenced by `aria-describedby`:
  `PatientRegistration.tsx:152-159`, `:681-684`, `:828-831`.
- Phase changes focus a heading but do not announce step context:
  `PatientRegistration.tsx:258-266`.
- Candidate "Use this patient" is a text link with no 44px target:
  `PatientRegistration.tsx:1161-1166`; `Patients.module.css:204-209`.
- The success actions and error summary are usable, but there is no UI test evidence.
- No horizontal-overflow issue was identified in the registration form or candidate grid from the
  source rules; the candidate grid and field grid stack at mobile widths.

### 5.4 Technical and integrity risks

| ID | Risk | Evidence |
|---|---|---|
| TR-01 | Large component owns search, form, validation, duplicate review, and success. | `PatientRegistration.tsx:222-1274` |
| TR-02 | Client boolean is treated as review acknowledgement. | `actions.ts:31-36`; `service.ts:253-279` |
| TR-03 | Override reason is length-checked but not independently evidenced. | `service.ts:265-278`; `service.test.ts:172-211` |
| TR-04 | Exact hospital ID is only enforced when the client asserts it. | `service.ts:245-249`; `service.test.ts:114-132` |
| TR-05 | Idempotency key is client-generated and process-local. | `PatientRegistration.tsx:106-112`; `repository.ts:321-337` |
| TR-06 | Candidate detail is insufficient for a full comparison. | `types.ts:117-135` |
| TR-07 | No permission or actor context exists in the duplicate path. | `actions.ts:39-77`; `service.ts:207-279` |
| TR-08 | No UI component/E2E/accessibility test tooling is installed. | `package.json` |

---

## 6. Proposed screen and interaction designs (D)

### 6.1 Keep the four-phase workflow

The existing four phases are sound and match the search-first requirement:

1. Search.
2. Details.
3. Duplicate review.
4. Registered.

Do not replace them with a new wizard or a separate duplicate queue. The improvements should make
the current flow clearer.

### 6.2 Persistent step indicator

Add a four-step indicator above the active panel:

```text
1 Search  >  2 Details  >  3 Duplicate review  >  4 Registered
```

Rules:

- Render as an ordered list with visible current/completed states.
- Use `aria-current="step"` for the current step.
- Do not rely on colour alone; use text and a marker.
- Announce phase changes through a polite live region and move focus to the phase heading.
- Keep the step indicator visible for the form and duplicate phases.
- Do not add a fifth phase. The pre-submit review belongs inside Step 2.

### 6.3 Step 1 - Search

Keep the current search-first behavior and exact hospital-ID block. Improve clarity:

- State explicitly: "Search before registering. The server will search again when you submit."
- After a search, show a compact summary:
  - "No patients matched" or "N candidate(s) found";
  - whether an exact hospital ID was matched.
- Keep `None of these - continue registration` only after a completed search.
- If candidates exist, explain that continuing does not bypass the server recheck.
- Keep the `SyntheticNotice`.
- Do not imply that a search result has been selected.

### 6.4 Step 2 - Details and review

Keep the existing field groups:

- Identity.
- Contact and address.
- Next of kin.

Improvements:

- Add a `fieldset`/`legend` around the date-of-birth/estimated-age mode radios.
- Associate every hint with its input through `aria-describedby`.
- Keep the error summary and field-level errors; add the hint ID alongside the error ID.
- Add a review summary before the final action:
  - desktop: sticky summary panel beside the form at 1100px and above;
  - tablet: summary below the form or in a disclosure;
  - mobile: a collapsible "Review details" section above the final action.
- Summary content: name, sex, DOB or estimated age, primary/secondary phone, email, address, next of
  kin, and the identity status that will be created.
- Rename the final action from "Review and register" to "Register patient" once the summary is
  visible, or use "Review details" to reveal the summary and "Register patient" to submit. Do not
  claim a review is shown when it is not.
- Keep the existing client required-field validation. Do not add new required fields.
- Do not add clinical, payer, insurance, consent, or encounter fields.

### 6.5 Step 3 - Duplicate review

Improve the current candidate cards without inventing backend data.

For each candidate:

- Use a heading for the patient name (`h3`) and a labelled list/article.
- Show strength, reasons, and score.
- Show a comparison table for fields available in `PatientSummary`:
  - name;
  - hospital ID;
  - sex;
  - date of birth display;
  - primary phone;
  - identity status.
- For reasons that cite unavailable fields (secondary phone, email, next-of-kin phone), show the
  reason and state that the value is not included in the preview summary. Do not fabricate a
  comparison.
- Keep the override reason field for strong candidates.
- Add an explicit confirmation for a strong-candidate override, such as a checkbox:
  "I reviewed the candidates and confirm this is a different patient."
  This is UI-only; the server still requires the reason.
- Use honest actions:
  - `Open existing record` (not "Use this patient");
  - `Register as a new patient`;
  - `Back to details`.
- Make candidate actions 44px high, using the existing button/link styles.
- For opening an existing record, recommend `target="_blank"` with
  `rel="noopener noreferrer"` and the label `Open existing record (new tab)` so the registration
  tab retains its state. If the product decision is same-tab navigation, add a leave confirmation
  that explicitly says the registration will be abandoned. Do not promise state preservation that
  the source cannot provide.
- Keep "Back to details" so the form state remains in the current component.
- Keep the duplicate-phase heading focus and add a live announcement.

### 6.6 Step 4 - Registered

Keep the current success screen. Improve only if needed:

- Show the hospital ID, identity status, and synthetic-data warning.
- Offer "Open patient record" and "Register another patient".
- Do not add correction, lifecycle, or encounter actions.

### 6.7 Error and recovery states

- Search loading and error.
- Client validation error summary.
- Server validation errors mapped to fields.
- Duplicate review with strong/possible candidates.
- Override reason error.
- Service failure with a clear retry message.
- Success.
- No state loss on duplicate review unless the user explicitly opens another record.

### 6.8 Responsive behavior

| Width | Form | Duplicate review | Actions |
|---|---|---|---|
| >= 1100px | Two-column fields with sticky review summary | Two-column candidate cards with comparison | Inline actions |
| 720-1099px | Two-column fields; summary below or disclosure | Two-column candidate cards | Wrap actions |
| < 720px | One-column fields; collapsible summary | One-column candidate cards | Full-width 44px actions |

Keep the existing form and candidate card breakpoints unless implementation testing shows a
specific overflow defect.

### 6.9 Accessibility requirements

- Step indicator: ordered list, `aria-current="step"`, visible text, live announcement.
- Age mode: `fieldset`/`legend`, required group text, keyboard-accessible radios.
- Hints: `aria-describedby` on every field with a hint.
- Errors: `aria-invalid` and error IDs; error summary remains focused on error.
- Candidate list: heading hierarchy, list/article semantics, no duplicate IDs.
- Candidate actions: 44px targets; visible focus.
- Phase focus: move to the phase heading; announce the step and outcome.
- No status by colour alone.
- No PHI in URLs, browser storage, logs, or error text.
- Keyboard walkthrough and screen-reader review of search, form, duplicate review, and success.

---

## 7. Separation of work (E)

### 7.1 UI-only improvements possible with the existing contract

- Step indicator and phase announcements.
- Form fieldset/legend for age mode.
- Hint/error associations.
- Sticky/collapsible pre-submit review summary.
- Candidate headings and list semantics.
- Comparison using the existing `PatientSummary` fields only.
- Honest "Open existing record" label.
- New-tab option or leave warning for opening a candidate.
- 44px candidate actions.
- Strong-candidate override confirmation checkbox.
- Registration search date-of-birth error mapping using the existing `dateOfBirthError` prop.
- Clearer error and recovery copy.
- Responsive layout refinements within existing breakpoints.

No server, repository, validation, duplicate-rule, or backend contract changes are needed for these.

### 7.2 Changes requiring an existing backend contract adjustment

These are not approved for Increment 2 and must not be invented in the UI:

- Extend `PatientSummary` / `DuplicateCandidate` to include the fields needed for a full comparison:
  secondary phone, email, next-of-kin name/relationship/phone, address, and raw exact DOB or
  estimated age.
- Extend the duplicate response to include a review reference or candidate-set identity.
- Extend the registration options to accept and validate that reference.

These would change the domain/service response contract and tests. They are backend/domain work, not
UI-only.

### 7.3 Changes blocked by security, database, or approval requirements

- Server-issued, session-bound duplicate-review reference.
- Server proof that the registrar reviewed the candidate set.
- `patient.duplicate.review` and `patient.duplicate.override` permission enforcement.
- Actor, role, scope, and session binding.
- Durable append-only review audit with candidate set, decision, reason, actor, and time.
- Authoritative database lookup for asserted hospital IDs.
- Persistent patient repository, hospital ID sequence, uniqueness, concurrency, and recovery.
- Any candidate selection/link operation that affects the patient record.
- Any state preservation using browser storage containing patient data.

These require M7, Gate 3, Gate 4, Gate 5, CR-004, CR-009, DEC-006, and related approvals. They are
outside Increment 2.

---

## 8. Component reuse strategy (F)

### 8.1 Reuse

- `PatientRegistration` four-phase structure.
- `PatientSearchForm`.
- `PatientResultsTable`, including its existing table/card responsive pattern.
- `StatusBadge`, `IdentityStatusBadge`.
- `ErrorSummary`, `FieldError`, and the existing `errorAttributes` pattern.
- Existing fieldset, field grid, input, hint, error, panel, action, success, and candidate CSS.
- `SyntheticNotice`.
- Existing shell, header, and page context.

### 8.2 Improve

- `PatientRegistration`: step context, review summary, candidate comparison, honest actions,
  confirmation, focus/live announcements.
- `PatientSearchForm`: accept and display date-of-birth errors in registration as it already can.
- `Patients.module.css`: step indicator, summary, comparison, candidate action, responsive
  adjustments, and accessibility states.
- `PatientResultsTable`: only if the duplicate review needs a shared result presentation change; do
  not duplicate logic.

### 8.3 Create only local components

| Proposed local component | Justification |
|---|---|
| `RegistrationStepIndicator` | Four-phase progress used only by registration; no shared wizard needed |
| `RegistrationReviewSummary` | Pre-submit summary for the registration form |
| `DuplicateCandidateComparison` | Available-field comparison and candidate actions |

Do not create:

- a shared wizard framework;
- a generic stepper primitive;
- a new shared modal/dialog library;
- a new shared form primitive library;
- a separate duplicate queue or route;
- a second patient search implementation.

If a shared primitive is proposed, use the existing component reuse audit in
`REGISTRY_UI_V1_0.md` section 6.4 and obtain approval before creating it.

---

## 9. Proposed implementation increments (G)

All increments are blocked until this design is approved. No backend, security, database, or
dependency change is part of Increment 2 UI work.

### Increment 2A - Registration progress and form clarity (UI-only)

**Scope**

- Add the four-step indicator and phase announcements.
- Add `fieldset`/`legend` for age mode.
- Associate hints and errors.
- Add the pre-submit review summary.
- Improve form hierarchy and error copy.
- Map registration search date-of-birth errors to the date field using the existing prop.
- Keep the four-phase flow.

**Files likely affected**

- `src/components/patients/PatientRegistration.tsx`
- `src/components/patients/PatientSearchForm.tsx` only if the registration call site needs the
  existing `dateOfBirthError` prop
- `src/components/patients/Patients.module.css`
- local step/summary components beside `PatientRegistration.tsx`

**Dependencies**

- Approved Increment 2 design.
- Existing M1 synthetic preview authorization.
- No backend contract change.

**Acceptance criteria**

- The four phases remain: Search, Details, Duplicate review, Registered.
- Search-first behavior and exact hospital-ID blocking are unchanged.
- Client and server validation remain unchanged.
- The summary reflects the entered values without adding fields.
- Error summary and field errors remain associated.
- Keyboard focus moves to the active phase; the step is announced.
- Layout is usable at 1280, 820, and 390.
- No PHI in URLs, browser storage, logs, or error text.
- No new dependencies.

**Tests**

- Existing `npm test`, `npm run typecheck`, `npm run build`.
- Manual keyboard and screen-reader walkthrough of search and form phases.
- Manual responsive checks at 1280, 820, and 390.
- Component automation only after test tooling is separately approved.

### Increment 2B - Duplicate review clarity and safe navigation (UI-only)

**Scope**

- Candidate headings and list/article semantics.
- Comparison using available `PatientSummary` fields only.
- Explicit reason labels for unavailable fields.
- Honest "Open existing record" action.
- New-tab option or leave warning; no promise of state preservation.
- 44px candidate actions.
- Strong-candidate override confirmation.
- Clear "Register as a new patient" and "Back to details" actions.
- Preserve server-side duplicate recheck and override reason enforcement.

**Files likely affected**

- `src/components/patients/PatientRegistration.tsx`
- `src/components/patients/Patients.module.css`
- local `DuplicateCandidateComparison` component

**Dependencies**

- Increment 2A.
- Existing M1 synthetic preview authorization.
- No backend contract change.

**Acceptance criteria**

- Candidate strength, reasons, and score remain visible.
- Comparison is limited to fields actually returned by the contract.
- The registrar is not told that an existing record can be selected or linked when it cannot.
- Opening an existing record is honest about navigation and state-loss behavior.
- Strong candidates still require the override reason; the UI adds an explicit confirmation.
- The action is 44px and keyboard accessible.
- Returning to details preserves the current form state.
- No duplicate-matching rule changes.
- No silent registration.
- No PHI in URLs or browser storage.

**Tests**

- Existing duplicate and service tests must pass unchanged.
- Manual keyboard walkthrough of the duplicate phase.
- Manual responsive checks at 1280, 820, and 390.
- Manual check that a strong candidate still requires the reason.
- No new test tooling assumed.

### Increment 2C - Review integrity backend contract (blocked, not implementation)

**Scope, if separately approved**

- Server-issued, session-bound review reference tied to the candidate set.
- Server verification that registration consumes the issued review.
- Candidate detail fields required for full comparison.
- Permission checks for `patient.duplicate.review` and `patient.duplicate.override`.
- Durable audit of candidate set, decision, reason, actor, time, and outcome.
- Authoritative database lookup for exact hospital IDs.

**Dependencies**

- M7 persistent patient registry.
- Gate 3, Gate 4, Gate 5.
- CR-004, CR-009, DEC-006, and the approved permission matrix.
- Approved database and audit design.

**Acceptance criteria**

- The server can prove the review reference belongs to the session and candidate set.
- A client flag alone cannot satisfy mandatory review.
- Candidate visibility and override are permissioned and audited.
- Negative tests cover missing, expired, mismatched, and unauthorized review references.
- The UI contract is updated only after the backend contract is approved.

**Tests**

- Contract tests, negative authorization tests, review-reference lifecycle tests, audit tests, and
  cross-session tests. None are part of Increment 2 UI work.

---

## 10. Risks, unresolved decisions, and approvals (H)

### 10.1 Risks

| ID | Risk | Mitigation |
|---|---|---|
| R-01 | Presenting client acknowledgment as secure mandatory review | Keep the M1 limitation visible; do not claim production review integrity |
| R-02 | Implying candidate selection/linking that does not exist | Use "Open existing record"; no select/link language |
| R-03 | Comparing fields not returned by the contract | Compare only `PatientSummary` fields; label unavailable fields |
| R-04 | Losing entered information when opening a candidate | New-tab option or explicit leave warning; no false state-preservation claim |
| R-05 | Over-refactoring the 1,275-line registration component | Keep changes local; add local components; no new shared framework |
| R-06 | Creating a fifth phase or new workflow for visual appeal | Keep the four-phase flow; use an in-form review summary |
| R-07 | Adding PHI to URL/browser storage to preserve state | Prohibited; use new-tab or in-memory design only with approval |
| R-08 | Accessibility regressions | Native semantics, fieldset/legend, hints, headings, focus/live announcements, touch targets |
| R-09 | Missing UI tests | Existing tests plus manual checks; test tooling requires separate approval |
| R-10 | Scope creep into backend or security | Separate UI-only work from blocked M7/security work |

### 10.2 Decisions required before implementation

| ID | Decision | Recommended option |
|---|---|---|
| D-01 | Keep the four-phase workflow? | Yes; add an in-form review summary, not a fifth phase |
| D-02 | How to open an existing record without losing registration state? | Open in a new tab with a clear label; avoid same-tab navigation without a leave warning |
| D-03 | How to confirm a strong-candidate override? | Add a UI confirmation checkbox in addition to the existing reason |
| D-04 | Candidate comparison scope | Available `PatientSummary` fields only; defer full comparison until the contract is extended |
| D-05 | Whether to extend the candidate contract | Separate backend/domain approval; not part of Increment 2 |
| D-06 | Whether to add a server-issued review reference now | Blocked by M7/security; do not implement in Increment 2 |
| D-07 | Whether to add UI test tooling | Separate approval; no package install now |
| D-08 | Exact permission names and enforcement | Follow DEC-006 and the approved matrix; not available in the preview |

### 10.3 Approvals needed

- Owner approval of this Increment 2 design and its UI-only scope.
- Confirmation that the existing synthetic M1 authorization covers Increment 2 UI changes.
- Separate approval for any candidate-contract extension.
- Separate approval for server-issued review references, permissions, audit, and persistence.
- Separate approval for test tooling or any package change.
- No approval is requested here for implementation, database, authentication, or production use.

---

## 11. Access requirements

No additional access is required for this investigation. It used local source and documentation
only. No Supabase, Clerk, database, external service, or credential access was used.

If later implementation needs live database or authentication evidence, that requires a separate
approved environment and read-only access where sufficient. Do not request or share secrets in
chat.

---

## 12. Related documents

- [`REGISTRY_UI_V1_0.md`](REGISTRY_UI_V1_0.md)
- [`../01-requirements/V1_0_SCOPE.md`](../01-requirements/V1_0_SCOPE.md)
- [`../01-requirements/V1_0_REQUIREMENTS_TRACEABILITY.md`](../01-requirements/V1_0_REQUIREMENTS_TRACEABILITY.md)
- [`../02-architecture/PATIENT_REGISTRY_M1.md`](../02-architecture/PATIENT_REGISTRY_M1.md)
- [`../02-architecture/V1_0_DOMAIN_FOUNDATIONS.md`](../02-architecture/V1_0_DOMAIN_FOUNDATIONS.md)
- [`../00-governance/STATUS_AND_APPROVAL.md`](../00-governance/STATUS_AND_APPROVAL.md)
- [`../00-governance/CONFLICT_REGISTER.md`](../00-governance/CONFLICT_REGISTER.md)
- [`../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md`](../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md)
- [`../03-delivery/V1_0_MILESTONE_AND_DEPENDENCY_PLAN.md`](../03-delivery/V1_0_MILESTONE_AND_DEPENDENCY_PLAN.md)
