import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { closeDb, getDb } from "@/server/db/client";
import {
  ConsultationFinalizedError,
  addConsultationAddendum,
  closeEncounter,
  finalizeConsultation,
  getClinicalWorkspace,
  saveConsultation,
  startEncounter,
} from "./service";
import { StaffPermissionDeniedError } from "@/server/auth/staff";

const authState = vi.hoisted(() => ({ userId: "user_live_doctor" }));

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: authState.userId }),
}));

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const testAdminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const live =
  Boolean(testDatabaseUrl && testAdminUrl) &&
  process.env.ALLOW_DESTRUCTIVE_DB_TESTS === "1" &&
  process.env.NODE_ENV !== "production" &&
  testDatabaseUrl !== process.env.DATABASE_URL &&
  testAdminUrl !== testDatabaseUrl;

if (live && testDatabaseUrl) {
  process.env.DATABASE_URL = testDatabaseUrl;
}

const adminClient = live ? postgres(testAdminUrl!, { max: 1, prepare: false }) : undefined;

async function asOwner<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  return adminClient!.begin(async (tx) => {
    await tx.unsafe("set local role dhoip_owner");
    return fn(tx);
  });
}

const DOCTOR = "user_live_doctor";
const OTHER_DOCTOR = "user_live_other_doctor";
const NO_DEPARTMENT_DOCTOR = "user_live_no_department_doctor";
const DEPARTMENT = "Live Clinical Department";
const PATIENT = "D2C-2026-900001";
let patientId = "";
let departmentId = "";
let encounterId = "";

describe.skipIf(!live)("Live clinical encounter workflow", () => {
  beforeAll(async () => {
    const [auditTruncateTrigger] = await adminClient!`
      select 1 from pg_trigger
      where tgname = 'provisioning_audit_events_no_truncate'
    `;
    if (auditTruncateTrigger) {
      await adminClient!`
        alter table dhoip.provisioning_audit_events
        disable trigger provisioning_audit_events_no_truncate
      `;
    }
    try {
      await adminClient!`
        truncate table dhoip.clinical_audit_events, dhoip.consultation_addenda,
          dhoip.consultations, dhoip.encounters, dhoip.patient_audit_events,
          dhoip.patient_submission_idempotency, dhoip.patients,
          dhoip.employee_departments, dhoip.employee_roles, dhoip.role_permissions,
          dhoip.employees, dhoip.roles, dhoip.permissions, dhoip.departments
          restart identity cascade
      `;
    } finally {
      if (auditTruncateTrigger) {
        await adminClient!`
          alter table dhoip.provisioning_audit_events
          enable trigger provisioning_audit_events_no_truncate
        `;
      }
    }
    await adminClient!`
      insert into dhoip.permissions (key, description) values
        ('patient.search','Search patient records'),
        ('patient.read','Read patient records'),
        ('encounter.read','Read encounters'),
        ('encounter.create','Create encounters'),
        ('encounter.finalize','Finalize consultations'),
        ('consultation.amend','Amend finalized consultations')
      on conflict (key) do nothing
    `;
    await adminClient!`
      insert into dhoip.roles (key, name, description, active)
      values ('doctor','Doctor','Live clinical test role',true)
      on conflict (key) do update set active = true
    `;
    await adminClient!`
      insert into dhoip.role_permissions (role_id, permission_key)
      select r.id,p.key from dhoip.roles r join dhoip.permissions p
        on p.key in ('patient.search','patient.read','encounter.read','encounter.create','encounter.finalize','consultation.amend')
      where r.key='doctor'
      on conflict do nothing
    `;
    const [department] = await adminClient!`
      insert into dhoip.departments (code,name,active) values ('LIVE-CLIN',${DEPARTMENT},true)
      returning id
    `;
    departmentId = department!.id;
    await asOwner(async (tx) => {
      for (const subject of [DOCTOR, OTHER_DOCTOR, NO_DEPARTMENT_DOCTOR]) {
        const [employee] = await tx`
          insert into dhoip.employees (clerk_user_id,first_name,last_name,status)
          values (${subject},'Live',${subject === DOCTOR ? "Doctor" : "Other"},'active')
          returning id
        `;
        await tx`
          insert into dhoip.employee_roles (employee_id,role_id)
          select ${employee.id}, id from dhoip.roles where key='doctor'
        `;
        if (subject === DOCTOR) {
          await tx`
            insert into dhoip.employee_departments (employee_id,department_id)
            values (${employee.id},${departmentId})
          `;
        }
      }
    });
    const [patient] = await adminClient!`
      insert into dhoip.patients (
        hospital_id,family_name,given_name,middle_name,preferred_name,sex,
        date_of_birth,dob_precision,primary_phone,address_line1,city,state,
        next_of_kin_full_name,next_of_kin_relationship,next_of_kin_phone,
        registered_at,registered_by
      ) values (
        ${PATIENT},'Live','Patient','','', 'female','1990-01-01','exact',
        '+2348012345678','1 Test Road','Lagos','Lagos','Kin','Sibling',
        '+2348012345679',now(),'Live Test'
      ) returning id
    `;
    patientId = patient!.id;
  });

  afterAll(async () => {
    await adminClient?.end({ timeout: 5 });
    await closeDb();
  });

  it("creates, drafts, finalizes, amends, and closes an encounter", async () => {
    const encounter = await startEncounter({
      patientId,
      departmentId,
      encounterType: "outpatient",
    });
    encounterId = encounter.id;
    expect(encounter.status).toBe("open");
    expect(encounter.departmentName).toBe(DEPARTMENT);

    const draft = await saveConsultation({
      encounterId,
      presentingComplaint: "Cough",
      historyOfPresentingIllness: "Three days",
      medicalHistory: "",
      surgicalHistory: "",
      allergies: "",
      vitalSigns: { temperatureC: "37.1", pulse: "72" },
      examination: "Chest clear",
      assessment: "Upper respiratory infection",
      diagnosis: "Viral URI",
      treatmentPlan: "Rest and fluids",
      followUpInstructions: "Return if worse",
    });
    expect(draft.status).toBe("draft");

    const finalized = await finalizeConsultation(encounterId);
    expect(finalized.status).toBe("final");

    const workspace = await getClinicalWorkspace(patientId);
    expect(workspace?.activeEncounter?.id).toBe(encounterId);
    expect(workspace?.consultation?.status).toBe("final");
    expect(workspace?.consultations.some((item) => item.id === finalized.id)).toBe(true);

    await addConsultationAddendum({
      consultationId: finalized.id,
      reason: "Result follow-up",
      content: "Patient called after review.",
    });
    const amended = await getClinicalWorkspace(patientId);
    expect(amended?.addenda.some((item) => item.consultationId === finalized.id)).toBe(true);

    await expect(
      saveConsultation({
        encounterId,
        presentingComplaint: "Changed",
        historyOfPresentingIllness: "",
        medicalHistory: "",
        surgicalHistory: "",
        allergies: "",
        vitalSigns: {},
        examination: "",
        assessment: "",
        diagnosis: "",
        treatmentPlan: "",
        followUpInstructions: "",
      }),
    ).rejects.toBeInstanceOf(ConsultationFinalizedError);

    await closeEncounter(encounterId);
    const closed = await getClinicalWorkspace(patientId);
    expect(closed?.activeEncounter).toBeNull();
    expect(closed?.encounters[0]?.status).toBe("closed");
  });

  it("denies a doctor without an active department assignment", async () => {
    authState.userId = NO_DEPARTMENT_DOCTOR;
    await expect(getClinicalWorkspace(patientId)).rejects.toBeInstanceOf(
      StaffPermissionDeniedError,
    );
    authState.userId = DOCTOR;
  });

  it("denies another doctor editing the responsible doctor's encounter", async () => {
    authState.userId = OTHER_DOCTOR;
    await expect(
      saveConsultation({
        encounterId,
        presentingComplaint: "Unauthorized",
        historyOfPresentingIllness: "",
        medicalHistory: "",
        surgicalHistory: "",
        allergies: "",
        vitalSigns: {},
        examination: "",
        assessment: "",
        diagnosis: "",
        treatmentPlan: "",
        followUpInstructions: "",
      }),
    ).rejects.toBeInstanceOf(StaffPermissionDeniedError);
    authState.userId = DOCTOR;
  });
});
