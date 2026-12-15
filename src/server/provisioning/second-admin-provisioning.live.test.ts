import { createHash, createHmac, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { closeDb } from "@/server/db/client";
import { findCurrentEmployee } from "@/server/auth/staff";
import { withAuthenticatedTransaction } from "@/server/db/transaction";
import { buildStaffWritePayload } from "../../modules/staff/server/staff-write";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const testAdminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const issuerUrl = process.env.TEST_DATABASE_ISSUER_URL;
const provisionerUrl = process.env.TEST_DATABASE_PROVISIONER_URL;
const live =
  Boolean(testDatabaseUrl && testAdminUrl && issuerUrl && provisionerUrl) &&
  process.env.ALLOW_DESTRUCTIVE_DB_TESTS === "1" &&
  process.env.NODE_ENV !== "production" &&
  testDatabaseUrl !== process.env.DATABASE_URL &&
  testAdminUrl !== testDatabaseUrl;

if (live && testDatabaseUrl) {
  process.env.DATABASE_URL = testDatabaseUrl;
}

const adminClient = live ? postgres(testAdminUrl!, { max: 1, prepare: false }) : undefined;
const appClient = live ? postgres(testDatabaseUrl!, { max: 1, prepare: false }) : undefined;
const issuerClient = live ? postgres(issuerUrl!, { max: 1, prepare: false }) : undefined;
const provisionerClient = live
  ? postgres(provisionerUrl!, { max: 1, prepare: false })
  : undefined;

const ADMIN_A = "user_live_second_admin_a";
const ADMIN_A_NUMBER = "DHC-ADMIN-0001";
const CLERK_INSTANCE = "clerk.production.live.test";
const DEPLOYMENT_INSTANCE = "supabase-project-live-test";
const APPROVAL_REFERENCE = "CHG-LIVE-SECOND-ADMIN-001";
const ATTESTATION_KEY_ID = "11111111-1111-4111-8111-111111111111";
const ATTESTATION_KEY = "a".repeat(64);
const PII_KEY_ID = "22222222-2222-4222-8222-222222222222";
const PII_KEY = "b".repeat(64);
const STAFF_KEY_ID = "33333333-3333-4333-8333-333333333333";
const STAFF_KEY = "c".repeat(64);

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

async function asOwner<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  return adminClient!.begin(async (tx) => {
    await tx.unsafe("set local role dhoip_owner");
    return fn(tx);
  });
}

function buildPayload(input: {
  target: string;
  email: string;
  first: string;
  last: string;
  number: string;
  instance?: string;
  deployment?: string;
  environment?: string;
  ttlSeconds?: number;
}) {
  const now = new Date();
  const ttl = input.ttlSeconds ?? 300;
  return JSON.stringify({
    version: 1,
    purpose: "provisioning-attestation",
    operation: "employee.system_admin.provision",
    target_clerk_user_id: input.target,
    target_email: input.email,
    first_name: input.first,
    last_name: input.last,
    clerk_instance: input.instance ?? CLERK_INSTANCE,
    deployment_instance: input.deployment ?? DEPLOYMENT_INSTANCE,
    environment: input.environment ?? "test",
    employee_number: input.number,
    approval_reference: APPROVAL_REFERENCE,
    key_id: ATTESTATION_KEY_ID,
    issued_at: now.toISOString(),
    expires_at: new Date(now.getTime() + ttl * 1000).toISOString(),
    nonce: randomBytes(32).toString("hex"),
  });
}

function signPayload(payload: string): string {
  return createHmac("sha256", Buffer.from(ATTESTATION_KEY, "hex"))
    .update(payload, "utf8")
    .digest("hex");
}

async function issue(input: Parameters<typeof buildPayload>[0]) {
  const payload = buildPayload(input);
  const mac = signPayload(payload);
  const [row] = await issuerClient!`
    select *
    from dhoip.issue_system_admin_receipt(${payload}, ${mac})
  `;
  return row as { out_receipt_id: string; out_receipt_token: string };
}

async function provision(token: string) {
  const tokenHash = sha256Hex(token);
  const [row] = await provisionerClient!`
    select * from dhoip.provision_system_admin(${tokenHash})
  `;
  return row as { out_employee_id: string; out_audit_event_id: string };
}

describe.skipIf(!live)("Second system administrator provisioning", () => {
  let adminAId = "";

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
      await asOwner(async (tx) => {
        await tx`
          truncate table
            dhoip.provisioning_audit_events,
            dhoip.system_admin_provisioning_receipts,
            dhoip.staff_write_nonces,
            dhoip.signing_keys,
            dhoip.protected_employees,
            dhoip.deployment_identity,
            dhoip.employee_audit_events,
            dhoip.employee_departments,
            dhoip.employee_roles,
            dhoip.role_permissions,
            dhoip.employees,
            dhoip.roles,
            dhoip.permissions,
            dhoip.departments
          restart identity cascade
        `;
        await tx`
          insert into dhoip.deployment_identity
            (singleton, instance_id, clerk_instance, environment)
          values (true, ${DEPLOYMENT_INSTANCE}, ${CLERK_INSTANCE}, 'test')
        `;
        await tx`
          insert into dhoip.signing_keys (key_id, purpose, key_hex, active)
          values
            (${ATTESTATION_KEY_ID}::uuid, 'provisioning-attestation', ${ATTESTATION_KEY}, true),
            (${PII_KEY_ID}::uuid, 'provisioning-pii', ${PII_KEY}, true),
            (${STAFF_KEY_ID}::uuid, 'staff-write', ${STAFF_KEY}, true)
        `;
        await tx`
          insert into dhoip.permissions (key, description) values
            ('employee.manage', 'Manage employees'),
            ('role.manage', 'Manage roles'),
            ('system.admin', 'System administration')
          on conflict (key) do nothing
        `;
        await tx`
          insert into dhoip.roles (key, name, active)
          values ('system_admin', 'System Administrator', true)
          on conflict (key) do update set active = true
        `;
        await tx`
          insert into dhoip.role_permissions (role_id, permission_key)
          select r.id, p.key from dhoip.roles r cross join dhoip.permissions p
          where r.key = 'system_admin'
          on conflict do nothing
        `;
        const [adminA] = await tx`
          insert into dhoip.employees
            (clerk_user_id, employee_number, first_name, last_name, email, status)
          values
            (${ADMIN_A}, ${ADMIN_A_NUMBER}, 'Admin', 'A', 'admin-a@example.test', 'active')
          returning id
        `;
        adminAId = adminA.id;
        await tx`
          insert into dhoip.employee_roles (employee_id, role_id)
          select ${adminAId}, id from dhoip.roles where key = 'system_admin'
        `;
        const [department] = await tx`
          insert into dhoip.departments (code, name, active)
          values ('LIVE-PROTECTED', 'Live Protected Department', true)
          returning id
        `;
        await tx`
          insert into dhoip.employee_departments (employee_id, department_id)
          values (${adminAId}, ${department.id})
        `;
        await tx`
          insert into dhoip.protected_employees (employee_id, reason)
          values (${adminAId}, 'Live protected Admin A')
        `;
        await tx`
          insert into dhoip.employee_audit_events (employee_id, actor_id, action, detail)
          values (${adminAId}, ${adminAId}, 'employee.created', 'Live Admin A baseline audit.')
        `;
      });
    } finally {
      if (auditTruncateTrigger) {
        await adminClient!`
          alter table dhoip.provisioning_audit_events
          enable trigger provisioning_audit_events_no_truncate
        `;
      }
    }
  });

  afterAll(async () => {
    await adminClient?.end({ timeout: 5 });
    await appClient?.end({ timeout: 5 });
    await issuerClient?.end({ timeout: 5 });
    await provisionerClient?.end({ timeout: 5 });
    await closeDb();
  });

  async function adminSnapshot() {
    const [row] = await adminClient!`
      select e.id, e.clerk_user_id, e.employee_number, e.status,
             e.session_invalid_before, e.sessions_revoked_at,
             coalesce(array_agg(distinct r.key) filter (where r.key is not null), '{}') as roles,
             coalesce(array_agg(distinct ed.department_id::text) filter (where ed.department_id is not null), '{}') as departments,
             (select count(*)::int from dhoip.employee_audit_events a where a.employee_id = ${adminAId}) as audit_count
      from dhoip.employees e
      left join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
      left join dhoip.roles r on r.id = er.role_id
      left join dhoip.employee_departments ed on ed.employee_id = e.id and ed.revoked_at is null
      where e.id = ${adminAId}
      group by e.id
    `;
    return row;
  }

  it("creates a second independent system_admin, redacts receipt PII, and preserves Admin A", async () => {
    const beforeA = await adminSnapshot();
    const issued = await issue({
      target: "user_live_second_admin_b",
      email: "admin-b@example.test",
      first: "Admin",
      last: "B",
      number: "DHC-ADMIN-0002",
    });
    expect(issued.out_receipt_token).toMatch(/^[0-9a-f]{64}$/);

    const tokenHash = sha256Hex(issued.out_receipt_token);
    const [receipt] = await adminClient!`
      select receipt_token_sha256, target_clerk_user_id_enc, target_email_enc,
             attestation_nonce, attestation_mac, redacted_at, consumed_at
      from dhoip.system_admin_provisioning_receipts
      where receipt_id = ${issued.out_receipt_id}
    `;
    expect(receipt.receipt_token_sha256).toBe(tokenHash);
    expect(receipt.target_clerk_user_id_enc).toBeTruthy();
    expect(receipt.target_email_enc).toBeTruthy();
    expect(receipt.attestation_nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(receipt.attestation_mac).toMatch(/^[0-9a-f]{64}$/);
    expect(receipt.redacted_at).toBeNull();
    expect(receipt.consumed_at).toBeNull();

    const [issuedStatus] = await provisionerClient!`
      select *
      from dhoip.provisioning_receipt_status(${tokenHash})
    `;
    expect(issuedStatus.out_found).toBe(true);
    expect(issuedStatus.out_state).toBe("issued");
    expect(issuedStatus.out_receipt_id).toBe(issued.out_receipt_id);
    expect(issuedStatus.out_employee_number).toBe("DHC-ADMIN-0002");

    const provisioned = await provision(issued.out_receipt_token);
    const [created] = await adminClient!`
      select e.id, e.clerk_user_id, e.employee_number, e.status,
             array_agg(r.key order by r.key) as roles
      from dhoip.employees e
      left join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
      left join dhoip.roles r on r.id = er.role_id
      where e.id = ${provisioned.out_employee_id}
      group by e.id
    `;
    expect(created.clerk_user_id).toBe("user_live_second_admin_b");
    expect(created.status).toBe("active");
    expect(created.roles).toContain("system_admin");
    expect(created.id).not.toBe(adminAId);

    const [consumed] = await adminClient!`
      select consumed_at, consumed_employee_id, redacted_at,
             target_clerk_user_id_enc, target_email_enc, first_name_enc, last_name_enc
      from dhoip.system_admin_provisioning_receipts
      where receipt_id = ${issued.out_receipt_id}
    `;
    expect(consumed.consumed_at).not.toBeNull();
    expect(consumed.consumed_employee_id).toBe(provisioned.out_employee_id);
    expect(consumed.redacted_at).not.toBeNull();
    expect(consumed.target_clerk_user_id_enc).toBeNull();
    expect(consumed.target_email_enc).toBeNull();
    expect(consumed.first_name_enc).toBeNull();
    expect(consumed.last_name_enc).toBeNull();

    const events = await adminClient!`
      select event_type from dhoip.provisioning_audit_events
      where receipt_id = ${issued.out_receipt_id}
      order by event_type
    `;
    expect(events.map((row) => (row as { event_type: string }).event_type)).toEqual([
      "employee.system_admin.provisioned",
      "receipt.issued",
      "receipt.redacted",
    ]);

    expect(await adminSnapshot()).toEqual(beforeA);

    const resolved = await withAuthenticatedTransaction(
      { sub: "user_live_second_admin_b" },
      (tx) => findCurrentEmployee(tx, { sub: "user_live_second_admin_b" }),
    );
    expect(resolved?.roleKeys).toContain("system_admin");
  });

  it("rejects replay, wrong targets, wrong instances and wrong deployments", async () => {
    const issued = await issue({
      target: "user_live_replay_target",
      email: "replay@example.test",
      first: "Replay",
      last: "Target",
      number: "DHC-ADMIN-0010",
    });
    const first = await provision(issued.out_receipt_token);
    expect(first.out_employee_id).toBeTruthy();
    const [countBefore] = await adminClient!`select count(*)::int as count from dhoip.employees`;
    await expect(provision(issued.out_receipt_token)).rejects.toMatchObject({ code: "55000" });
    const [countAfter] = await adminClient!`select count(*)::int as count from dhoip.employees`;
    expect(countAfter.count).toBe(countBefore.count);

    await expect(
      issue({
        target: "user_live_wrong_instance",
        email: "wrong-instance@example.test",
        first: "Wrong",
        last: "Instance",
        number: "DHC-ADMIN-0011",
        instance: "clerk.other.test",
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      issue({
        target: "user_live_wrong_deployment",
        email: "wrong-deployment@example.test",
        first: "Wrong",
        last: "Deployment",
        number: "DHC-ADMIN-0012",
        deployment: "other-deployment",
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      issue({
        target: ADMIN_A,
        email: "admin-a@example.test",
        first: "Admin",
        last: "A",
        number: "DHC-ADMIN-0013",
      }),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("voids an active receipt and permits a replacement; expiry does not permanently block", async () => {
    const issued = await issue({
      target: "user_live_void_target",
      email: "void@example.test",
      first: "Void",
      last: "Target",
      number: "DHC-ADMIN-0020",
    });
    const tokenHash = sha256Hex(issued.out_receipt_token);
    await issuerClient!`
      select dhoip.void_system_admin_receipt(${tokenHash}, 'live void test')
    `;
    const [receipt] = await adminClient!`
      select voided_at, voided_reason from dhoip.system_admin_provisioning_receipts
      where receipt_id = ${issued.out_receipt_id}
    `;
    expect(receipt.voided_at).not.toBeNull();
    expect(receipt.voided_reason).toBe("live void test");
    await expect(provision(issued.out_receipt_token)).rejects.toMatchObject({ code: "55000" });

    const replacement = await issue({
      target: "user_live_void_target",
      email: "void@example.test",
      first: "Void",
      last: "Target",
      number: "DHC-ADMIN-0020",
    });
    expect(replacement.out_receipt_id).not.toBe(issued.out_receipt_id);

    const expiring = await issue({
      target: "user_live_expired_target",
      email: "expired@example.test",
      first: "Expired",
      last: "Target",
      number: "DHC-ADMIN-0021",
      ttlSeconds: 3,
    });
    await new Promise((resolve) => setTimeout(resolve, 3500));
    await expect(provision(expiring.out_receipt_token)).rejects.toMatchObject({ code: "55000" });
    const reissued = await issue({
      target: "user_live_expired_target",
      email: "expired@example.test",
      first: "Expired",
      last: "Target",
      number: "DHC-ADMIN-0021",
    });
    expect(reissued.out_receipt_id).toBeTruthy();
  });

  it("blocks the legacy GUC path and direct staff writes", async () => {
    const insertBypass = await appClient!
      .begin(async (tx) => {
        await tx.unsafe("set local role authenticated");
        await tx`select set_config('request.dhoip.manage_employees', 'true', true)`;
        await tx`select set_config('request.dhoip.manage_roles', 'true', true)`;
        await tx`
          insert into dhoip.employees (clerk_user_id, first_name, last_name)
          values ('user_guc_bypass', 'Guc', 'Bypass')
        `;
        return "unexpected";
      })
      .catch((error) => error.code);
    expect(insertBypass).toBe("42501");

    const relinkBypass = await appClient!
      .begin(async (tx) => {
        await tx.unsafe("set local role authenticated");
        await tx`select set_config('request.dhoip.manage_employees', 'true', true)`;
        await tx`
          update dhoip.employees set clerk_user_id = 'user_hijack_attempt'
          where id = ${adminAId}
        `;
        return "unexpected";
      })
      .catch((error) => error.code);
    expect(relinkBypass).toBe("42501");

    const departmentBypass = await appClient!
      .begin(async (tx) => {
        await tx.unsafe("set local role authenticated");
        await tx`select set_config('request.dhoip.manage_employees', 'true', true)`;
        await tx`
          update dhoip.employee_departments
          set revoked_at = now()
          where employee_id = ${adminAId}
        `;
        return "unexpected";
      })
      .catch((error) => error.code);
    expect(departmentBypass).toBe("42501");
  });

  it("enforces FORCE RLS, function hardening and least privilege", async () => {
    const tables = await adminClient!`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'dhoip'
        and c.relname in (
          'deployment_identity',
          'protected_employees',
          'signing_keys',
          'staff_write_nonces',
          'system_admin_provisioning_receipts',
          'provisioning_audit_events'
        )
    `;
    expect(tables.length).toBe(6);
    for (const table of tables) {
      expect(table.relrowsecurity).toBe(true);
      expect(table.relforcerowsecurity).toBe(true);
    }

    const functions = await adminClient!`
      select p.proname, pg_get_userbyid(p.proowner) as owner,
             p.prosecdef, p.proconfig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'dhoip'
        and p.proname in (
          'issue_system_admin_receipt',
          'provision_system_admin',
          'void_system_admin_receipt',
          'provisioning_receipt_status',
          'staff_write'
        )
    `;
    expect(functions.length).toBe(5);
    for (const fn of functions) {
      expect(fn.owner).toBe("dhoip_owner");
      expect(fn.prosecdef).toBe(true);
      expect(fn.proconfig).toContain("search_path=pg_catalog, dhoip, pg_temp");
    }

    const [privileges] = await adminClient!`
      select
        has_function_privilege('authenticated', 'dhoip.staff_write(text, text)', 'EXECUTE') as staff_write,
        has_function_privilege('authenticated', 'dhoip.provision_system_admin(text)', 'EXECUTE') as authenticated_provision,
        has_function_privilege('dhoip_provisioner', 'dhoip.provision_system_admin(text)', 'EXECUTE') as provisioner_provision,
        has_function_privilege('dhoip_provisioning_issuer', 'dhoip.issue_system_admin_receipt(text, text)', 'EXECUTE') as issuer_issue,
        has_function_privilege('dhoip_provisioning_issuer', 'dhoip.void_system_admin_receipt(text, text)', 'EXECUTE') as issuer_void,
        has_table_privilege('authenticated', 'dhoip.employees', 'INSERT') as employee_insert,
        has_table_privilege('authenticated', 'dhoip.employees', 'UPDATE') as employee_update,
        has_table_privilege('authenticated', 'dhoip.employees', 'SELECT') as employee_select
    `;
    expect(privileges.staff_write).toBe(true);
    expect(privileges.authenticated_provision).toBe(false);
    expect(privileges.provisioner_provision).toBe(true);
    expect(privileges.issuer_issue).toBe(true);
    expect(privileges.issuer_void).toBe(true);
    expect(privileges.employee_insert).toBe(false);
    expect(privileges.employee_update).toBe(false);
    expect(privileges.employee_select).toBe(true);
  });

  it("protects active administrators from session-revocation mutation", async () => {
    const beforeA = await adminSnapshot();
    const [ordinaryTarget] = await asOwner<Array<{ id: string }>>((tx) =>
      tx`
        insert into dhoip.employees
          (clerk_user_id, first_name, last_name, status)
        values ('user_live_session_target', 'Session', 'Target', 'active')
        returning id
      `,
    );
    const [unauthorizedActor] = await asOwner<Array<{ id: string }>>((tx) =>
      tx`
        insert into dhoip.employees
          (clerk_user_id, first_name, last_name, status)
        values ('user_live_no_staff_permission', 'No', 'Permission', 'active')
        returning id
      `,
    );

    const protectedPayload = buildStaffWritePayload(
      { id: adminAId, clerkUserId: ADMIN_A },
      "employee.record_session_revocation",
      {
        target_employee_id: adminAId,
        succeeded: true,
        detail: "attempted protected mutation",
      },
      { keyId: STAFF_KEY_ID, keyHex: STAFF_KEY },
    );
    const protectedCode = await appClient!
      .begin(async (tx) => {
        await tx.unsafe("set local role authenticated");
        await tx`select set_config('request.jwt.claim.sub', ${ADMIN_A}, true)`;
        await tx`
          select dhoip.staff_write(${protectedPayload.payload}, ${protectedPayload.mac})
        `;
        return "unexpected";
      })
      .catch((error) => error.code);
    expect(protectedCode).toBe("42501");

    const oversizedPayload = JSON.stringify({ data: "a".repeat(40000) });
    const oversizedCode = await appClient!
      .begin(async (tx) => {
        await tx.unsafe("set local role authenticated");
        await tx`
          select dhoip.staff_write(${oversizedPayload}, ${"0".repeat(64)})
        `;
        return "unexpected";
      })
      .catch((error) => error.code);
    expect(oversizedCode).toBe("22023");

    const ordinaryPayload = buildStaffWritePayload(
      { id: adminAId, clerkUserId: ADMIN_A },
      "employee.record_session_revocation",
      {
        target_employee_id: ordinaryTarget.id,
        succeeded: true,
        detail: "legitimate session revocation",
      },
      { keyId: STAFF_KEY_ID, keyHex: STAFF_KEY },
    );
    const ordinaryResult = await appClient!.begin(async (tx) => {
      await tx.unsafe("set local role authenticated");
      await tx`select set_config('request.jwt.claim.sub', ${ADMIN_A}, true)`;
      const [row] = await tx`
        select dhoip.staff_write(${ordinaryPayload.payload}, ${ordinaryPayload.mac}) as result
      `;
      return (row as { result?: { succeeded?: boolean } }).result;
    });
    expect(ordinaryResult?.succeeded).toBe(true);

    const unauthorizedPayload = buildStaffWritePayload(
      { id: unauthorizedActor.id, clerkUserId: "user_live_no_staff_permission" },
      "employee.record_session_revocation",
      {
        target_employee_id: ordinaryTarget.id,
        succeeded: true,
        detail: "unauthorized attempt",
      },
      { keyId: STAFF_KEY_ID, keyHex: STAFF_KEY },
    );
    const unauthorizedCode = await appClient!
      .begin(async (tx) => {
        await tx.unsafe("set local role authenticated");
        await tx`
          select dhoip.staff_write(${unauthorizedPayload.payload}, ${unauthorizedPayload.mac})
        `;
        return "unexpected";
      })
      .catch((error) => error.code);
    expect(unauthorizedCode).toBe("42501");

    expect(await adminSnapshot()).toEqual(beforeA);

    const [ordinaryState] = await adminClient!`
      select session_invalid_before, sessions_revoked_at,
             (select count(*)::int from dhoip.employee_audit_events
              where employee_id = ${ordinaryTarget.id}) as audit_count
      from dhoip.employees where id = ${ordinaryTarget.id}
    `;
    expect(ordinaryState.session_invalid_before).not.toBeNull();
    expect(ordinaryState.sessions_revoked_at).not.toBeNull();
    expect(ordinaryState.audit_count).toBe(1);
  });

  it("verifies PGP readiness on the trusted database boundary", async () => {
    const [encrypted] = await asOwner<Array<{ ciphertext: string }>>((tx) =>
      tx`
        select dhoip.pgp_encrypt('stage-c1-pgp-readiness', ${PII_KEY}) as ciphertext
      `,
    );
    expect(encrypted.ciphertext).toBeTruthy();

    const [decrypted] = await asOwner<Array<{ plaintext: string }>>((tx) =>
      tx`
        select dhoip.pgp_decrypt(${encrypted.ciphertext}, ${PII_KEY}) as plaintext
      `,
    );
    expect(decrypted.plaintext).toBe("stage-c1-pgp-readiness");

    const [privileges] = await adminClient!`
      select
        has_function_privilege('authenticated', 'dhoip.pgp_encrypt(text, text)', 'EXECUTE') as authenticated_encrypt,
        has_function_privilege('authenticated', 'dhoip.pgp_decrypt(text, text)', 'EXECUTE') as authenticated_decrypt,
        has_function_privilege('anon', 'dhoip.pgp_encrypt(text, text)', 'EXECUTE') as anon_encrypt,
        has_table_privilege('authenticated', 'dhoip.signing_keys', 'SELECT') as signing_key_select
    `;
    expect(privileges.authenticated_encrypt).toBe(false);
    expect(privileges.authenticated_decrypt).toBe(false);
    expect(privileges.anon_encrypt).toBe(false);
    expect(privileges.signing_key_select).toBe(false);
  });

  it("fails closed on conflicting signing-key initialization", async () => {
    const newKeyId = "44444444-4444-4444-8444-444444444444";
    const newKey = "d".repeat(64);

    await asOwner((tx) =>
      tx`
        select dhoip.ensure_signing_key(
          ${ATTESTATION_KEY_ID}::uuid,
          'provisioning-attestation',
          ${ATTESTATION_KEY}
        )
      `,
    );

    const conflictCode = await asOwner((tx) =>
      tx`
        select dhoip.ensure_signing_key(
          ${ATTESTATION_KEY_ID}::uuid,
          'staff-write',
          ${newKey}
        )
      `,
    ).catch((error) => error.code);
    expect(conflictCode).toBe("22023");

    await asOwner((tx) =>
      tx`
        select dhoip.ensure_signing_key(
          ${newKeyId}::uuid,
          'staff-write',
          ${newKey}
        )
      `,
    );
    const [inserted] = await adminClient!`
      select key_id, purpose, active from dhoip.signing_keys
      where key_id = ${newKeyId}
    `;
    expect(inserted.purpose).toBe("staff-write");
    expect(inserted.active).toBe(true);

    const reuseCode = await asOwner((tx) =>
      tx`
        select dhoip.ensure_signing_key(
          '55555555-5555-4555-8555-555555555555'::uuid,
          'provisioning-pii',
          ${newKey}
        )
      `,
    ).catch((error) => error.code);
    expect(reuseCode).toBe("22023");

    await asOwner((tx) =>
      tx`delete from dhoip.signing_keys where key_id = ${newKeyId}`,
    );

    const [privilege] = await adminClient!`
      select has_function_privilege(
        'authenticated',
        'dhoip.ensure_signing_key(uuid, text, text)',
        'EXECUTE'
      ) as authenticated_ensure
    `;
    expect(privilege.authenticated_ensure).toBe(false);
  });

  it("verifies effective privilege and membership boundaries", async () => {
    const [matrix] = await adminClient!`
      select
        has_schema_privilege('authenticated', 'dhoip', 'USAGE') as authenticated_usage,
        has_schema_privilege('authenticated', 'dhoip', 'CREATE') as authenticated_create,
        has_schema_privilege('anon', 'dhoip', 'USAGE') as anon_usage,
        has_schema_privilege('dhoip_app', 'dhoip', 'USAGE') as app_usage_without_set_role,
        has_table_privilege('authenticated', 'dhoip.employees', 'DELETE') as authenticated_delete,
        has_table_privilege('authenticated', 'dhoip.employees', 'TRUNCATE') as authenticated_truncate,
        has_table_privilege('authenticated', 'dhoip.employees', 'REFERENCES') as authenticated_references,
        has_table_privilege('authenticated', 'dhoip.employees', 'TRIGGER') as authenticated_trigger,
        has_table_privilege('anon', 'dhoip.employees', 'SELECT') as anon_select,
        has_table_privilege('service_role', 'dhoip.employees', 'SELECT') as service_select,
        has_table_privilege('dhoip_app', 'dhoip.employees', 'SELECT') as app_direct_select,
        pg_has_role('authenticated', 'dhoip_owner', 'SET') as authenticated_owner_set,
        pg_has_role('dhoip_app', 'authenticated', 'SET') as app_authenticated_set,
        pg_has_role('dhoip_migrator', 'dhoip_owner', 'SET') as migrator_owner_set,
        pg_has_role('authenticated', 'dhoip_owner', 'MEMBER') as authenticated_owner_member
    `;
    expect(matrix.authenticated_usage).toBe(true);
    expect(matrix.authenticated_create).toBe(false);
    expect(matrix.anon_usage).toBe(false);
    expect(matrix.app_usage_without_set_role).toBe(false);
    expect(matrix.authenticated_delete).toBe(false);
    expect(matrix.authenticated_truncate).toBe(false);
    expect(matrix.authenticated_references).toBe(false);
    expect(matrix.authenticated_trigger).toBe(false);
    expect(matrix.anon_select).toBe(false);
    expect(matrix.service_select).toBe(false);
    expect(matrix.app_direct_select).toBe(false);
    expect(matrix.authenticated_owner_set).toBe(false);
    expect(matrix.app_authenticated_set).toBe(true);
    expect(matrix.migrator_owner_set).toBe(true);
    expect(matrix.authenticated_owner_member).toBe(false);

    const [publicPrivileges] = await adminClient!`
      select
        (select count(*)::int
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         cross join lateral aclexplode(
           coalesce(c.relacl, acldefault('r', c.relowner))
         ) a
         where n.nspname = 'dhoip'
           and c.relkind in ('r', 'p')
           and a.grantee = 0
           and a.privilege_type in ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
        ) as public_table_privileges,
        (select count(*)::int
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         cross join lateral aclexplode(
           coalesce(p.proacl, acldefault('f', p.proowner))
         ) a
         where n.nspname = 'dhoip'
           and p.proname in (
             'issue_system_admin_receipt',
             'provision_system_admin',
             'void_system_admin_receipt',
             'provisioning_receipt_status',
             'staff_write',
             'ensure_signing_key',
             'pgp_encrypt',
             'pgp_decrypt',
             'hmac_sha256'
           )
           and a.grantee = 0
           and a.privilege_type = 'EXECUTE'
        ) as public_function_execute
    `;
    expect(publicPrivileges.public_table_privileges).toBe(0);
    expect(publicPrivileges.public_function_execute).toBe(0);
  });
});
