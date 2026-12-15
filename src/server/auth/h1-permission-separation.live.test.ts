import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { closeDb } from "@/server/db/client";
import {
  ADMINISTRATIVE_PERMISSIONS,
  CLINICAL_PERMISSIONS,
  FINANCIAL_PERMISSIONS,
  PERMISSIONS,
} from "@/server/auth/permissions";
import {
  StaffPermissionDeniedError,
} from "@/server/auth/staff";
import {
  getClinicalWorkspace,
  startEncounter,
} from "@/modules/clinical/server/service";
import { getPatientRegistryAccess } from "@/modules/patient-registry/server/access";
import { getStaffWorkspace } from "@/modules/staff/server/service";
import { listDepartments } from "@/modules/departments/server/service";

const authState = vi.hoisted(() => ({ userId: "user_h1_admin" }));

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

const adminClient = live
  ? postgres(testAdminUrl!, { max: 1, prepare: false })
  : undefined;
const appClient = live
  ? postgres(testDatabaseUrl!, { max: 1, prepare: false })
  : undefined;

const ADMIN = "user_h1_admin";
const DOCTOR = "user_h1_doctor";
const NO_DEPARTMENT_DOCTOR = "user_h1_no_department_doctor";
const PATIENT = "D2C-2026-910001";
let patientId = "";
let departmentId = "";
let otherDepartmentId = "";
let adminEmployeeId = "";
let doctorEmployeeId = "";
let noDepartmentDoctorId = "";

async function asOwner<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  return adminClient!.begin(async (tx) => {
    await tx.unsafe("set local role dhoip_owner");
    return fn(tx);
  });
}

async function visiblePatientCount(
  subject: string,
  employeeId: string,
): Promise<number> {
  return appClient!.begin(async (tx) => {
    await tx.unsafe("set local role authenticated");
    await tx`select set_config('request.jwt.claim.sub', ${subject}, true)`;
    await tx`select set_config('request.dhoip.employee_id', ${employeeId}, true)`;
    const [row] = await tx`
      select count(*)::int as count
      from dhoip.patients
      where hospital_id = ${PATIENT}
    `;
    return Number(row.count);
  });
}

describe.skipIf(!live)("H1 system-admin permission separation", () => {
  beforeAll(async () => {
    await adminClient!`
      insert into dhoip.roles (key, name) values
        ('system_admin', 'System Administrator'),
        ('doctor', 'Doctor')
      on conflict (key) do update set active = true
    `;
    await adminClient!`
      insert into dhoip.permissions (key, description) values
        ('patient.search', 'Search patient records'),
        ('patient.read', 'Read patient records'),
        ('encounter.read', 'Read encounters'),
        ('encounter.create', 'Create encounters'),
        ('encounter.finalize', 'Finalize consultations'),
        ('consultation.amend', 'Amend finalized consultations')
      on conflict (key) do nothing
    `;
    for (const key of ADMINISTRATIVE_PERMISSIONS) {
      await adminClient!`
        insert into dhoip.permissions (key, description)
        values (${key}, ${key})
        on conflict (key) do nothing
      `;
    }
    for (const key of ADMINISTRATIVE_PERMISSIONS) {
      await adminClient!`
        insert into dhoip.role_permissions (role_id, permission_key)
        select r.id, ${key}
        from dhoip.roles r
        where r.key = 'system_admin'
        on conflict (role_id, permission_key) do nothing
      `;
    }
    await adminClient!`
      insert into dhoip.role_permissions (role_id, permission_key)
      select r.id, p.key
      from dhoip.roles r
      join dhoip.permissions p on p.key in (
        'patient.search', 'patient.read', 'encounter.read',
        'encounter.create', 'encounter.finalize', 'consultation.amend'
      )
      where r.key = 'doctor'
      on conflict (role_id, permission_key) do nothing
    `;
    await adminClient!`
      insert into dhoip.departments (code, name, active)
      values
        ('H1-CLIN', 'H1 Clinical Department', true),
        ('H1-OTHER', 'H1 Unassigned Department', true)
      on conflict (code) do update set active = true
    `;
    const [department] = await adminClient!`
      select id from dhoip.departments where code = 'H1-CLIN'
    `;
    departmentId = department.id;
    const [otherDepartment] = await adminClient!`
      select id from dhoip.departments where code = 'H1-OTHER'
    `;
    otherDepartmentId = otherDepartment.id;

    await asOwner(async (tx) => {
      for (const [subject, role, withDepartment] of [
        [ADMIN, "system_admin", false],
        [DOCTOR, "doctor", true],
        [NO_DEPARTMENT_DOCTOR, "doctor", false],
      ] as const) {
        const [employee] = await tx`
          insert into dhoip.employees
            (clerk_user_id, first_name, last_name, status)
          values (${subject}, 'H1', 'Employee', 'active')
          on conflict (clerk_user_id) do update set status = 'active'
          returning id
        `;
        await tx`
          insert into dhoip.employee_roles (employee_id, role_id)
          select ${employee.id}, r.id
          from dhoip.roles r
          where r.key = ${role}
            and not exists (
              select 1 from dhoip.employee_roles er
              where er.employee_id = ${employee.id}
                and er.role_id = r.id
                and er.revoked_at is null
            )
        `;
        if (withDepartment) {
          await tx`
            insert into dhoip.employee_departments (employee_id, department_id)
            values (${employee.id}, ${departmentId})
            on conflict do nothing
          `;
        }
        if (subject === ADMIN) adminEmployeeId = employee.id;
        if (subject === DOCTOR) doctorEmployeeId = employee.id;
        if (subject === NO_DEPARTMENT_DOCTOR) noDepartmentDoctorId = employee.id;
      }
    });

    const [patient] = await adminClient!`
      insert into dhoip.patients (
        hospital_id, family_name, given_name, middle_name, preferred_name, sex,
        date_of_birth, dob_precision, primary_phone, address_line1, city, state,
        next_of_kin_full_name, next_of_kin_relationship, next_of_kin_phone,
        registered_at, registered_by
      ) values (
        ${PATIENT}, 'H1', 'Patient', '', '', 'female', '1990-01-01', 'exact',
        '+2348011111111', '1 H1 Road', 'Lagos', 'Lagos', 'H1 Kin', 'Sibling',
        '+2348011111112', now(), 'H1 Test'
      )
      on conflict (hospital_id) do update set updated_at = now()
      returning id
    `;
    patientId = patient.id;
  });

  afterAll(async () => {
    await adminClient?.end({ timeout: 5 });
    await appClient?.end({ timeout: 5 });
    await closeDb();
  });

  it("keeps only administrative permissions on system_admin", async () => {
    const rows = await adminClient!`
      select p.key
      from dhoip.role_permissions rp
      join dhoip.roles r on r.id = rp.role_id
      join dhoip.permissions p on p.key = rp.permission_key
      where r.key = 'system_admin'
      order by p.key
    `;
    const keys = rows.map((row) => row.key);
    expect(keys).toEqual([...ADMINISTRATIVE_PERMISSIONS].sort());
    for (const key of CLINICAL_PERMISSIONS) {
      expect(keys).not.toContain(key);
    }
    expect(keys.some((key) => key.startsWith("billing."))).toBe(false);
    expect(keys.some((key) => key.startsWith("payment."))).toBe(false);
    expect(keys.some((key) => key.startsWith("invoice."))).toBe(false);
    expect(FINANCIAL_PERMISSIONS).toHaveLength(0);

    const escalationCode = await adminClient!`
      insert into dhoip.role_permissions (role_id, permission_key)
      select r.id, 'patient.read'
      from dhoip.roles r
      where r.key = 'system_admin'
    `
      .then(() => "unexpected")
      .catch((error) => error.code);
    expect(escalationCode).toBe("42501");
  });

  it("allows hospital administration without clinical or PHI access", async () => {
    authState.userId = ADMIN;
    await expect(getStaffWorkspace()).resolves.toBeTruthy();
    await expect(listDepartments()).resolves.toBeTruthy();
    await expect(
      getPatientRegistryAccess(PERMISSIONS.patientSearch),
    ).rejects.toBeInstanceOf(StaffPermissionDeniedError);
    await expect(getClinicalWorkspace(patientId)).rejects.toBeInstanceOf(
      StaffPermissionDeniedError,
    );
  });

  it("requires a clinical role and active department for clinical access", async () => {
    authState.userId = DOCTOR;
    await expect(getClinicalWorkspace(patientId)).resolves.toBeTruthy();
    await expect(
      getPatientRegistryAccess(PERMISSIONS.patientSearch),
    ).resolves.toBeTruthy();
    await expect(
      startEncounter({
        patientId,
        departmentId: otherDepartmentId,
        encounterType: "consultation",
      }),
    ).rejects.toBeInstanceOf(StaffPermissionDeniedError);

    authState.userId = NO_DEPARTMENT_DOCTOR;
    await expect(getClinicalWorkspace(patientId)).rejects.toBeInstanceOf(
      StaffPermissionDeniedError,
    );
    await expect(
      getPatientRegistryAccess(PERMISSIONS.patientSearch),
    ).rejects.toBeInstanceOf(StaffPermissionDeniedError);
  });

  it("enforces the same boundary in database RLS", async () => {
    expect(await visiblePatientCount(ADMIN, adminEmployeeId)).toBe(0);
    expect(await visiblePatientCount(DOCTOR, doctorEmployeeId)).toBe(1);
    expect(
      await visiblePatientCount(NO_DEPARTMENT_DOCTOR, noDepartmentDoctorId),
    ).toBe(0);
  });
});
