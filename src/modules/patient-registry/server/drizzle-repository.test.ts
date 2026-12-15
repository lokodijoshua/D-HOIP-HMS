import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { closeDb, getDb } from "@/server/db/client";
import { DrizzlePatientRepository } from "./drizzle-repository";
import { createPatientRegistryService } from "./service";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const testAdminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const allowDestructiveDbTests = process.env.ALLOW_DESTRUCTIVE_DB_TESTS === "1";
const live =
  Boolean(testDatabaseUrl && testAdminUrl) &&
  allowDestructiveDbTests &&
  process.env.NODE_ENV !== "production" &&
  testDatabaseUrl !== process.env.DATABASE_URL &&
  testAdminUrl !== testDatabaseUrl;

if (live && testDatabaseUrl) {
  process.env.DATABASE_URL = testDatabaseUrl;
}

const adminClient = live
  ? postgres(testAdminUrl!, { max: 1, prepare: false })
  : undefined;

async function asOwner<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  return adminClient!.begin(async (tx) => {
    await tx.unsafe("set local role dhoip_owner");
    return fn(tx);
  });
}

const NOW = new Date("2026-06-15T10:00:00.000Z");
const ACTOR: {
  subject: string;
  label: string;
  employeeId?: string;
  departmentIds?: string[];
} = {
  subject: "user_test_patient_registry",
  label: "Test Registry Employee",
};

function input(overrides: Record<string, unknown> = {}) {
  return {
    familyName: "Adeyemi",
    givenName: "John",
    middleName: "Tunde",
    preferredName: "",
    sex: "male",
    dateOfBirth: "1978-01-01",
    estimatedAgeValue: "",
    estimatedAgeUnit: "",
    estimatedAgeAsOf: "",
    primaryPhone: "0803 123 4567",
    secondaryPhone: "",
    email: "john.adeyemi@example.test",
    addressLine1: "18 Bodija Road",
    addressLine2: "",
    city: "Ibadan",
    state: "Oyo",
    postalCode: "200212",
    nextOfKinName: "Bola Adeyemi",
    nextOfKinRelationship: "Spouse",
    nextOfKinPhone: "0803 123 4568",
    ...overrides,
  };
}

describe.skipIf(!live)("Drizzle patient registry repository", () => {
  beforeEach(async () => {
    await adminClient!`
      truncate table dhoip.patient_submission_idempotency, dhoip.patient_audit_events,
        dhoip.patients, dhoip.hospital_id_sequences restart identity cascade
    `;
    const [actorEmployee] = await asOwner<Array<{ id: string }>>((tx) => tx`
      insert into dhoip.employees (clerk_user_id, first_name, last_name, status)
      values (${ACTOR.subject}, 'Test', 'Employee', 'active')
      on conflict (clerk_user_id) do update set status = 'active'
      returning id
    `);
    ACTOR.employeeId = actorEmployee.id;
    const [department] = await asOwner<Array<{ id: string }>>((tx) => tx`
      insert into dhoip.departments (code, name, active)
      values ('TEST-REG', 'Test Registry Department', true)
      on conflict (code) do update set active = true
      returning id
    `);
    ACTOR.departmentIds = [department.id];
    await asOwner((tx) => tx`
      insert into dhoip.employee_departments (employee_id, department_id)
      select e.id, ${department.id}
      from dhoip.employees e
      where e.clerk_user_id = ${ACTOR.subject}
        and not exists (
          select 1 from dhoip.employee_departments ed
          where ed.employee_id = e.id and ed.department_id = ${department.id} and ed.revoked_at is null
        )
    `);
    await adminClient!`
      insert into dhoip.permissions (key, description) values
        ('patient.search', 'Search patient records'),
        ('patient.read', 'Read patient records'),
        ('patient.register', 'Register patients'),
        ('patient.update', 'Update patient details'),
        ('patient.duplicate.review', 'Review duplicate candidates'),
        ('patient.duplicate.override', 'Override a strong duplicate candidate')
      on conflict (key) do nothing
    `;
    await adminClient!`
      insert into dhoip.roles (key, name, description, active)
      values ('test-registrar', 'Test Registrar', 'Live registry test role', true)
      on conflict (key) do update set active = true
    `;
    await adminClient!`
      insert into dhoip.role_permissions (role_id, permission_key)
      select r.id, p.key
      from dhoip.roles r
      join dhoip.permissions p on p.key in (
        'patient.search', 'patient.read', 'patient.register', 'patient.update',
        'patient.duplicate.review', 'patient.duplicate.override'
      )
      where r.key = 'test-registrar'
      on conflict do nothing
    `;
    await asOwner((tx) => tx`
      insert into dhoip.employee_roles (employee_id, role_id)
      select e.id, r.id
      from dhoip.employees e, dhoip.roles r
      where e.clerk_user_id = ${ACTOR.subject} and r.key = 'test-registrar'
        and not exists (
          select 1 from dhoip.employee_roles er
          where er.employee_id = e.id and er.role_id = r.id and er.revoked_at is null
        )
    `);
  });

  afterAll(async () => {
    await adminClient?.end({ timeout: 5 });
    await closeDb();
  });

  it("persists a patient, sequence, audit events, and reloads them", async () => {
    const service = createPatientRegistryService(
      new DrizzlePatientRepository(getDb(), ACTOR),
      () => NOW,
    );

    const result = await service.register(input(), {
      submissionKey: "live-registration",
    });
    expect(result.status).toBe("registered");
    if (result.status !== "registered") {
      return;
    }

    expect(result.patient.hospitalId).toBe("D2C-2026-000001");
    expect(result.patient.registration.source).toBe("database");

    const reloaded = await createPatientRegistryService(
      new DrizzlePatientRepository(getDb(), ACTOR),
      () => NOW,
    ).getProfile(result.patient.id);

    expect(reloaded?.hospitalId).toBe("D2C-2026-000001");
    expect(reloaded?.identity.familyName).toBe("Adeyemi");
    expect(reloaded?.registration.source).toBe("database");
    expect(reloaded?.auditEvents.map((event) => event.action)).toEqual([
      "patient.registered",
      "patient.hospital_id.allocated",
      "patient.identity.verified",
      "patient.duplicate.searched",
    ]);

    const search = await service.search({ query: "Adeyemi" });
    expect(search.results).toHaveLength(1);
    expect(search.results[0]?.hospitalId).toBe("D2C-2026-000001");
  });

  it("rechecks duplicates against persisted patients", async () => {
    const service = createPatientRegistryService(
      new DrizzlePatientRepository(getDb(), ACTOR),
      () => NOW,
    );

    const first = await service.register(input(), {
      submissionKey: "live-first",
    });
    expect(first.status).toBe("registered");

    const duplicate = await service.register(input(), {
      submissionKey: "live-duplicate",
    });
    expect(duplicate.status).toBe("duplicate_review");
    if (duplicate.status === "duplicate_review") {
      expect(duplicate.hasStrongCandidate).toBe(true);
      expect(duplicate.candidates[0]?.reasons).toContain(
        "Same family and given name",
      );
    }
  });

  it("is idempotent for the same submission key", async () => {
    const service = createPatientRegistryService(
      new DrizzlePatientRepository(getDb(), ACTOR),
      () => NOW,
    );

    const first = await service.register(input(), {
      submissionKey: "live-same-key",
    });
    const second = await service.register(input(), {
      submissionKey: "live-same-key",
    });

    expect(first.status).toBe("registered");
    expect(second.status).toBe("registered");
    if (first.status === "registered" && second.status === "registered") {
      expect(second.patient.id).toBe(first.patient.id);
      expect(second.patient.hospitalId).toBe(first.patient.hospitalId);
    }
  });

  it("updates contact details with an audit event", async () => {
    const service = createPatientRegistryService(
      new DrizzlePatientRepository(getDb(), ACTOR),
      () => NOW,
    );
    const registered = await service.register(input(), { submissionKey: "live-update" });
    if (registered.status !== "registered") {
      throw new Error("registration failed");
    }
    const updated = await service.updateContact(registered.patient.id, {
      primaryPhone: "+2348099999999",
      secondaryPhone: "",
      email: "updated@example.test",
      addressLine1: "9 Updated Road",
      addressLine2: "",
      city: "Abuja",
      state: "Federal Capital Territory",
      postalCode: "900211",
      nextOfKinFullName: "Updated Kin",
      nextOfKinRelationship: "Sibling",
      nextOfKinPhone: "+2348099999998",
    });
    expect(updated?.contact.primaryPhone).toBe("+2348099999999");
    const profile = await service.getProfile(registered.patient.id);
    expect(profile?.auditEvents.map((event) => event.action)).toContain(
      "patient.demographics.updated",
    );
  });

  it("denies authenticated reads when no subject claim is set", async () => {
    const rows = await getDb().transaction(async (tx) => {
      await tx.execute(sql.raw("SET LOCAL ROLE authenticated"));
      return tx.execute<{ count: number }>(
        sql`select count(*)::int as count from dhoip.patients`,
      );
    });

    expect(Number(rows[0]?.count ?? 0)).toBe(0);
  });

  it("forces RLS on all patient registry tables", async () => {
    const result = await getDb().execute<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(sql`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'dhoip'
        and c.relname in (
          'patients',
          'patient_audit_events',
          'patient_submission_idempotency'
        )
      order by c.relname
    `);

    expect(result).toHaveLength(3);
    for (const row of result) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  it("serializes concurrent same-identity registrations with different keys", async () => {
    const service = createPatientRegistryService(
      new DrizzlePatientRepository(getDb(), ACTOR),
      () => NOW,
    );

    const [first, second] = await Promise.all([
      service.register(input(), { submissionKey: "concurrent-a" }),
      service.register(input(), { submissionKey: "concurrent-b" }),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual(["duplicate_review", "registered"]);
  });

  it("denies patient reads when the employee is inactive", async () => {
    await asOwner((tx) => tx`
      update dhoip.employees set status = 'inactive' where clerk_user_id = ${ACTOR.subject}
    `);

    const service = createPatientRegistryService(
      new DrizzlePatientRepository(getDb(), ACTOR),
      () => NOW,
    );

    const search = await service.search({ query: "Adeyemi" });
    expect(search.results).toHaveLength(0);
  });
});
