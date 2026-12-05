#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import {
  EXECUTION_SOURCE,
  TARGET_EMPLOYEE_NUMBER,
  advanceExternalRecord,
  auditCapability,
  buildExternalRecord,
  isSha256Hex,
  isValidClerkUserId,
  overallResult,
  safeError,
  validateAuditEvent,
  validateBaseline,
  validateExecutionInputs,
  validateForApply,
} from "./relink-core.mjs";

const ADVISORY_LOCK_KEY = 748293;
const AUDIT_TABLE = "dhoip.maintenance_audit_events";
const PRIMARY_EVENT = "employee.clerk_identity.relink";
const VERIFICATION_EVENT = "maintenance.post_commit.verification";
const REASON =
  "One-time System Administrator Clerk identity relink under the recorded change reference.";

class MaintenanceError extends Error {
  constructor(message) {
    super(message);
    this.name = "MaintenanceError";
  }
}

function assert(condition, message) {
  if (!condition) throw new MaintenanceError(message);
}

function parseArgs(argv) {
  const modes = ["--status", "--preflight", "--apply", "--verify", "--reconcile"];
  const found = argv.filter((arg) => modes.includes(arg));
  const allowedFlags = new Set(["--allow-nonatomic-external-audit"]);
  const unknown = argv.filter(
    (arg) => arg.startsWith("--") && !modes.includes(arg) && !allowedFlags.has(arg),
  );
  if (found.length !== 1 || unknown.length > 0) {
    throw new MaintenanceError(
      "Usage: production-clerk-relink.mjs --status | --preflight | --apply | --verify | --reconcile [--allow-nonatomic-external-audit]",
    );
  }
  return { mode: found[0], flags: new Set(argv.filter((arg) => allowedFlags.has(arg))) };
}

function sslConfig() {
  const mode = process.env.PGSSLMODE;
  if (mode === "disable") {
    if (process.env.DHOIP_ALLOW_INSECURE_LOCAL_DB !== "yes") {
      throw new MaintenanceError(
        "PGSSLMODE=disable requires DHOIP_ALLOW_INSECURE_LOCAL_DB=yes and is for isolated local databases only.",
      );
    }
    return false;
  }
  if (mode === "verify-full" || mode === "verify-ca") {
    return {
      rejectUnauthorized: true,
      ca: process.env.PGSSLROOTCERT
        ? fs.readFileSync(process.env.PGSSLROOTCERT)
        : undefined,
    };
  }
  return "require";
}

function makeSql() {
  return postgres({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE,
    username: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl: sslConfig(),
    max: 1,
    prepare: false,
    connect_timeout: 10,
  });
}

async function identityOf(sql) {
  const [row] = await sql`
    select current_database() as database,
           session_user::text as session_user,
           current_user::text as current_user,
           current_setting('is_superuser') as is_superuser,
           (select rolbypassrls from pg_roles where rolname = current_user) as bypass_rls
  `;
  return {
    database: row.database,
    sessionUser: row.session_user,
    currentUser: row.current_user,
    isSuperuser: row.is_superuser,
    bypassRls: Boolean(row.bypass_rls),
  };
}

async function assertApprovedPrincipal(sql) {
  const identity = await identityOf(sql);
  const allowed = (process.env.DHOIP_ALLOWED_MAINTENANCE_PRINCIPALS || "postgres")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  assert(
    allowed.includes(identity.sessionUser),
    "Unexpected maintenance principal.",
  );
  assert(identity.isSuperuser === "off", "Superuser connection is not permitted.");
  assert(
    !identity.bypassRls || process.env.DHOIP_ACCEPT_BYPASSRLS === "yes",
    "BYPASSRLS connection was not explicitly accepted.",
  );
  return identity;
}

async function getAuditCapability(sql) {
  const [tableRow] = await sql`select to_regclass(${AUDIT_TABLE}) as relation`;
  const tableExists = Boolean(tableRow?.relation);
  const [fn] = await sql`
    select p.oid,
           pg_get_userbyid(p.proowner) as owner,
           p.prosecdef,
           p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'dhoip'
      and p.proname = 'append_maintenance_audit_event'
      and p.pronargs = 15
    limit 1
  `;
  const functionExists = Boolean(fn);
  let canExecute = false;
  if (functionExists) {
    const [row] = await sql`
      select has_function_privilege(current_user, ${fn.oid}::oid, 'EXECUTE') as ok
    `;
    canExecute = Boolean(row?.ok);
  }

  const [tableInfo] = tableExists
    ? await sql`
        select pg_get_userbyid(c.relowner) as owner,
               c.relrowsecurity,
               c.relforcerowsecurity
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'dhoip'
          and c.relname = 'maintenance_audit_events'
      `
    : [];

  const triggerRows = tableExists
    ? await sql`
        select t.tgname
        from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'dhoip'
          and c.relname = 'maintenance_audit_events'
          and not t.tgisinternal
      `
    : [];
  const triggerNames = new Set(triggerRows.map((row) => row.tgname));

  const policyRows = tableExists
    ? await sql`
        select policyname, permissive, roles::text as roles, cmd
        from pg_policies
        where schemaname = 'dhoip'
          and tablename = 'maintenance_audit_events'
      `
    : [];

  const runtimeTableGrants = tableExists
    ? await sql`
        select grantee, privilege_type
        from information_schema.role_table_grants
        where table_schema = 'dhoip'
          and table_name = 'maintenance_audit_events'
          and grantee in ('anon', 'authenticated', 'dhoip_app', 'service_role')
      `
    : [];

  const publicGrantRows = tableExists
    ? await sql`
        select a.privilege_type
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        cross join lateral aclexplode(c.relacl) a
        where n.nspname = 'dhoip'
          and c.relname = 'maintenance_audit_events'
          and a.grantee = 0
      `
    : [];

  const [principal] = tableExists
    ? await sql`
        select current_user::text as current_user,
               has_table_privilege(current_user, 'dhoip.maintenance_audit_events', 'INSERT') as can_insert,
               has_table_privilege(current_user, 'dhoip.maintenance_audit_events', 'UPDATE') as can_update,
               has_table_privilege(current_user, 'dhoip.maintenance_audit_events', 'DELETE') as can_delete
      `
    : [{}];
  const principalNoWrite =
    principal?.current_user === "dhoip_owner" ||
    (!principal?.can_insert && !principal?.can_update && !principal?.can_delete);

  const runtimeFunctionGrants = functionExists
    ? await sql`
        select r.rolname
        from pg_roles r
        where r.rolname in ('anon', 'authenticated', 'dhoip_app', 'service_role')
          and has_function_privilege(r.oid, ${fn.oid}::oid, 'EXECUTE')
      `
    : [];

  const functionSearchPath =
    Array.isArray(fn?.proconfig) &&
    fn.proconfig.some((item) => /^search_path=dhoip,\s*pg_temp$/.test(item));

  const compliant =
    tableExists &&
    functionExists &&
    canExecute &&
    tableInfo?.owner === "dhoip_owner" &&
    Boolean(tableInfo?.relrowsecurity) &&
    Boolean(tableInfo?.relforcerowsecurity) &&
    triggerNames.has("maintenance_audit_events_no_update_delete") &&
    triggerNames.has("maintenance_audit_events_no_truncate") &&
    triggerNames.has("maintenance_audit_events_reference_check") &&
    policyRows.length === 1 &&
    policyRows[0].policyname === "maintenance_audit_events_owner_provision" &&
    policyRows[0].permissive === "PERMISSIVE" &&
    policyRows[0].roles === "{dhoip_owner}" &&
    policyRows[0].cmd === "ALL" &&
    fn?.owner === "dhoip_owner" &&
    fn?.prosecdef === true &&
    functionSearchPath &&
    runtimeTableGrants.length === 0 &&
    runtimeFunctionGrants.length === 0 &&
    publicGrantRows.length === 0 &&
    principalNoWrite;

  return {
    tableExists,
    functionExists,
    canExecute,
    compliant,
    mode: auditCapability({
      tableExists,
      functionExists,
      canExecute,
      compliant,
    }),
    details: {
      tableOwner: tableInfo?.owner ?? null,
      rowSecurity: Boolean(tableInfo?.relrowsecurity),
      forceRowSecurity: Boolean(tableInfo?.relforcerowsecurity),
      triggers: [...triggerNames].sort(),
      policies: policyRows.map((row) => ({
        name: row.policyname,
        permissive: row.permissive,
        roles: row.roles,
        cmd: row.cmd,
      })),
      publicGrantRows,
      principalNoWrite,
      functionOwner: fn?.owner ?? null,
      securityDefiner: Boolean(fn?.prosecdef),
      functionSearchPath,
      runtimeTableGrants,
      runtimeFunctionGrants,
    },
  };
}

async function readCanonicalState(tx, mapping) {
  const [row] = await tx`
    with target as (
      select id, employee_number, email, status,
             session_invalid_before, sessions_revoked_at
      from dhoip.employees
      where employee_number = ${TARGET_EMPLOYEE_NUMBER}
        and status = 'active'
    ),
    roles as (
      select r.key, r.active
      from dhoip.employee_roles er
      join dhoip.roles r on r.id = er.role_id
      join target t on t.id = er.employee_id
      where er.revoked_at is null
    ),
    permissions as (
      select distinct rp.permission_key
      from dhoip.employee_roles er
      join dhoip.roles r
        on r.id = er.role_id
       and r.active = true
      join dhoip.role_permissions rp
        on rp.role_id = r.id
      join dhoip.permissions p
        on p.key = rp.permission_key
      join target t on t.id = er.employee_id
      where er.revoked_at is null
    ),
    departments as (
      select ed.department_id::text as department_id
      from dhoip.employee_departments ed
      join target t on t.id = ed.employee_id
      where ed.revoked_at is null
    ),
    canonical as (
      select jsonb_build_object(
        'v', 1,
        'employee_id', (select id::text from target),
        'employee_number', (select employee_number from target),
        'email', (select email from target),
        'status', (select status from target),
        'clerk_user_id', ${mapping},
        'session_invalid_before', (select session_invalid_before from target),
        'sessions_revoked_at', (select sessions_revoked_at from target),
        'roles', coalesce((
          select jsonb_agg(
            jsonb_build_object('key', key, 'active', active)
            order by key
          )
          from roles
        ), '[]'::jsonb),
        'permissions', coalesce((
          select jsonb_agg(permission_key order by permission_key)
          from permissions
        ), '[]'::jsonb),
        'departments', coalesce((
          select jsonb_agg(department_id order by department_id)
          from departments
        ), '[]'::jsonb)
      ) as state
    )
    select
      state,
      encode(
        pg_catalog.sha256(convert_to(state::text, 'UTF8')),
        'hex'
      ) as hash
    from canonical
  `;
  assert(row, "Canonical state query returned no row.");
  return row;
}

async function deriveAuthorization(tx, options = {}) {
  const { forUpdate = false } = options;
  const employee = forUpdate
    ? (
        await tx`
          select id, employee_number, email, status, clerk_user_id,
                 session_invalid_before, sessions_revoked_at
          from dhoip.employees
          where employee_number = ${TARGET_EMPLOYEE_NUMBER}
            and status = 'active'
          for update
        `
      )[0]
    : (
        await tx`
          select id, employee_number, email, status, clerk_user_id,
                 session_invalid_before, sessions_revoked_at
          from dhoip.employees
          where employee_number = ${TARGET_EMPLOYEE_NUMBER}
            and status = 'active'
        `
      )[0];

  assert(employee, "Target employee is missing or inactive.");

  const roleRows = await tx`
    select r.key, r.active
    from dhoip.employee_roles er
    join dhoip.roles r on r.id = er.role_id
    where er.employee_id = ${employee.id}
      and er.revoked_at is null
    order by r.key
  `;

  const permissionRows = await tx`
    select distinct rp.permission_key
    from dhoip.employee_roles er
    join dhoip.roles r
      on r.id = er.role_id
     and r.active = true
    join dhoip.role_permissions rp
      on rp.role_id = r.id
    join dhoip.permissions p
      on p.key = rp.permission_key
    where er.employee_id = ${employee.id}
      and er.revoked_at is null
    order by rp.permission_key
  `;

  const departmentRows = await tx`
    select ed.department_id::text as department_id
    from dhoip.employee_departments ed
    where ed.employee_id = ${employee.id}
      and ed.revoked_at is null
    order by ed.department_id
  `;

  return {
    employee,
    roles: roleRows,
    effectivePermissions: permissionRows.map((row) => row.permission_key),
    departmentIds: departmentRows.map((row) => row.department_id),
  };
}

function stateWithHash(row) {
  return { ...row.state, hash: row.hash };
}

async function countActiveTargets(sql) {
  const [row] = await sql`
    select count(*)::int as count
    from dhoip.employees
    where employee_number = ${TARGET_EMPLOYEE_NUMBER}
      and status = 'active'
  `;
  return row.count;
}

async function countProductionMappings(sql, productionClerkId, excludeId = null) {
  const [row] = excludeId
    ? await sql`
        select count(*)::int as count
        from dhoip.employees
        where clerk_user_id = ${productionClerkId}
          and id <> ${excludeId}
      `
    : await sql`
        select count(*)::int as count
        from dhoip.employees
        where clerk_user_id = ${productionClerkId}
      `;
  return row.count;
}

async function determineOutcome(sql, productionClerkId) {
  const [target] = await sql`
    select id, clerk_user_id
    from dhoip.employees
    where employee_number = ${TARGET_EMPLOYEE_NUMBER}
  `;
  if (!target) return "UNCERTAIN";
  const mappings = await countProductionMappings(sql, productionClerkId);
  if (target.clerk_user_id === productionClerkId && mappings === 1) return "APPLIED";
  if (target.clerk_user_id !== productionClerkId && mappings === 0) return "NOT_APPLIED";
  return "UNCERTAIN";
}

async function runPreflight(sql, extra = {}) {
  const inputs = validateExecutionInputs(process.env, {
    requireDatabase: true,
    requireSecureTls: extra.requireSecureTls !== false,
  });
  const identity = await identityOf(sql);
  const audit = await getAuditCapability(sql);
  const activeTargets = await countActiveTargets(sql);
  const productionClerkId = inputs.values.productionClerkUserId;
  const canUseProduction = isValidClerkUserId(productionClerkId);

  const [privileges] = await sql`
    select
      has_table_privilege(current_user, 'dhoip.employees', 'UPDATE') as employee_update,
      has_table_privilege(current_user, 'dhoip.employee_roles', 'UPDATE') as employee_roles_update,
      has_table_privilege(current_user, 'dhoip.employee_departments', 'UPDATE') as employee_departments_update,
      has_table_privilege(current_user, 'dhoip.roles', 'SELECT') as roles_select,
      has_table_privilege(current_user, 'dhoip.permissions', 'SELECT') as permissions_select,
      has_table_privilege(current_user, 'dhoip.role_permissions', 'SELECT') as role_permissions_select
  `;
  const allowedPrincipals = (process.env.DHOIP_ALLOWED_MAINTENANCE_PRINCIPALS || "postgres")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const checks = {
    ...inputs.checks,
    connectionPrincipalApproved: allowedPrincipals.includes(identity.sessionUser),
    notSuperuser: identity.isSuperuser === "off",
    bypassRlsAccepted:
      !identity.bypassRls || process.env.DHOIP_ACCEPT_BYPASSRLS === "yes",
    employeeUpdatePrivilege: Boolean(privileges?.employee_update),
    assignmentLockPrivilege: Boolean(
      privileges?.employee_roles_update && privileges?.employee_departments_update,
    ),
    relationshipReadPrivilege: Boolean(
      privileges?.roles_select &&
        privileges?.permissions_select &&
        privileges?.role_permissions_select,
    ),
    singleActiveTarget: activeTargets === 1,
    auditAtomicAvailable:
      audit.mode === "atomic" || extra.allowExternalAudit === true,
  };

  let beforeHash = null;
  let baselineFailures = [];

  if (activeTargets === 1) {
    const [target] = await sql`
      select id, employee_number, status, clerk_user_id
      from dhoip.employees
      where employee_number = ${TARGET_EMPLOYEE_NUMBER}
        and status = 'active'
    `;
    checks.oldMappingPresent = Boolean(target?.clerk_user_id);
    if (canUseProduction) {
      checks.oldMappingDiffersFromProduction =
        Boolean(target?.clerk_user_id) && target.clerk_user_id !== productionClerkId;
      checks.productionCollisionAbsent =
        (await countProductionMappings(sql, productionClerkId, target.id)) === 0;
    }
    if (target?.clerk_user_id) {
      const before = await readCanonicalState(sql, target.clerk_user_id);
      beforeHash = before.hash;
      checks.beforeHashValid = isSha256Hex(before.hash);
      checks.beforeHashMatchesApproved =
        before.hash === inputs.values.expectedBeforeHash;
      baselineFailures = validateBaseline(stateWithHash(before));
      checks.baselinePreserved = baselineFailures.length === 0;
    }
  }

  if (extra.requireAuthorization) {
    checks.executionAuthorized = inputs.checks.executionAuthorized === true;
  }

  const result = overallResult(checks);
  const payload = {
    mode: "preflight",
    timestamp: new Date().toISOString(),
    targetEmployeeNumber: TARGET_EMPLOYEE_NUMBER,
    expectedBeforeStateHash: inputs.values.expectedBeforeHash,
    observedBeforeStateHash: beforeHash,
    audit,
    auditDetails: audit.details,
    database: identity,
    checks,
    baselineFailures,
    result,
  };

  if (extra.print !== false) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  }

  return { ...payload, beforeHash, identity, audit, inputs };
}

async function appendAudit(sql, params) {
  const record = {
    change_reference: params.changeReference,
    event_type: params.eventType,
    approval_reference: params.approvalReference,
    reason: params.reason,
    recovery_point_reference: params.recoveryPointReference,
    target_employee_number: TARGET_EMPLOYEE_NUMBER,
    before_state_hash: params.beforeStateHash,
    after_state_hash: params.afterStateHash,
    result: params.result,
    operator_reference: params.operatorReference ?? null,
    operator_verification_status: params.operatorVerificationStatus,
    primary_event_id: params.primaryEventId ?? null,
    evidence: params.evidence ?? {},
  };
  const validation = validateAuditEvent(record);
  assert(
    validation.ok,
    `Audit event rejected before writing: ${validation.failures.join(" ")}`,
  );

  const [row] = await sql`
    select dhoip.append_maintenance_audit_event(
      ${record.change_reference},
      ${record.event_type},
      ${record.approval_reference},
      ${record.reason},
      ${record.recovery_point_reference},
      ${params.targetEmployeeId}::uuid,
      ${record.target_employee_number},
      ${record.before_state_hash},
      ${record.after_state_hash},
      ${record.result},
      ${record.operator_reference}::text,
      ${record.operator_verification_status},
      ${record.primary_event_id}::uuid,
      ${EXECUTION_SOURCE},
      ${JSON.stringify(record.evidence)}::jsonb
    ) as id
  `;
  assert(row?.id, "Maintenance audit append did not return an identifier.");
  return row.id;
}

async function runPostCommitVerification(sql, ctx) {
  const checks = {};
  const info = {};

  const activeTargets = await countActiveTargets(sql);
  checks.singleActiveTarget = activeTargets === 1;

  const [target] = await sql`
    select id, clerk_user_id
    from dhoip.employees
    where employee_number = ${TARGET_EMPLOYEE_NUMBER}
  `;
  checks.targetExists = Boolean(target);
  checks.employeeIdStable = Boolean(target && target.id === ctx.targetId);

  const productionMappings = await countProductionMappings(
    sql,
    ctx.productionClerkId,
  );
  checks.productionMappingUnique = productionMappings === 1;

  const [targetProduction] = await sql`
    select count(*)::int as count
    from dhoip.employees
    where employee_number = ${TARGET_EMPLOYEE_NUMBER}
      and clerk_user_id = ${ctx.productionClerkId}
  `;
  checks.productionMappingIsTarget = targetProduction.count === 1;

  if (ctx.oldClerkId) {
    const [oldOnTarget] = await sql`
      select count(*)::int as count
      from dhoip.employees
      where employee_number = ${TARGET_EMPLOYEE_NUMBER}
        and clerk_user_id = ${ctx.oldClerkId}
    `;
    checks.oldMappingAbsent = oldOnTarget.count === 0;
  } else {
    info.oldMappingCheck = "not_available_without_old_identity";
  }

  const [other] = await sql`
    select count(*)::int as count
    from dhoip.employees
    where clerk_user_id = ${ctx.productionClerkId}
      and employee_number <> ${TARGET_EMPLOYEE_NUMBER}
  `;
  checks.noOtherEmployee = other.count === 0;

  const after = await readCanonicalState(sql, ctx.productionClerkId);
  checks.afterHashValid = isSha256Hex(after.hash);
  checks.afterHashMatchesCommitted = after.hash === ctx.afterHash;
  const baselineFailures = validateBaseline(stateWithHash(after));
  checks.baselinePreserved = baselineFailures.length === 0;

  if (ctx.audit.mode === "atomic") {
    const [primary] = await sql`
      select count(*)::int as count
      from dhoip.maintenance_audit_events
      where change_reference = ${ctx.changeReference}
        and event_type = ${PRIMARY_EVENT}
    `;
    checks.primaryAuditRecorded = primary.count === 1;
    const freshAudit = await getAuditCapability(sql);
    checks.maintenanceAuditCompliant = freshAudit.mode === "atomic";
  }

  const roleRows = await sql`
    select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper
    from pg_roles
    where rolname in ('dhoip_app', 'dhoip_owner', 'dhoip_migrator')
  `;
  const roles = Object.fromEntries(roleRows.map((row) => [row.rolname, row]));
  checks.dhoipAppUnchanged = Boolean(
    roles.dhoip_app &&
      roles.dhoip_app.rolcanlogin &&
      !roles.dhoip_app.rolinherit &&
      !roles.dhoip_app.rolbypassrls &&
      !roles.dhoip_app.rolsuper,
  );
  checks.dhoipOwnerUnchanged = Boolean(
    roles.dhoip_owner &&
      !roles.dhoip_owner.rolcanlogin &&
      !roles.dhoip_owner.rolbypassrls &&
      !roles.dhoip_owner.rolsuper,
  );
  checks.dhoipMigratorDisabled = Boolean(
    roles.dhoip_migrator && !roles.dhoip_migrator.rolcanlogin,
  );

  const rlsRows = await sql`
    select c.relname, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'dhoip'
      and c.relname in (
        'employees',
        'employee_roles',
        'employee_departments',
        'roles',
        'permissions',
        'role_permissions'
      )
  `;
  checks.rlsPreserved =
    rlsRows.length === 6 &&
    rlsRows.every((row) => row.relrowsecurity && row.relforcerowsecurity);

  if (ctx.audit.tableExists) {
    const [maintenance] = await sql`
      select c.relrowsecurity, c.relforcerowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'dhoip'
        and c.relname = 'maintenance_audit_events'
    `;
    checks.maintenanceAuditRlsPreserved = Boolean(
      maintenance && maintenance.relrowsecurity && maintenance.relforcerowsecurity,
    );
  }

  return {
    result: overallResult(checks),
    checks,
    info,
    baselineFailures,
  };
}

function resolveStateDir() {
  const override = process.env.DHOIP_MAINTENANCE_STATE_DIR;
  if (override && override.trim().length > 0) return path.resolve(override);
  if (process.platform === "win32") {
    return path.join(os.homedir(), "Documents", "DHOIP-Operations", "maintenance");
  }
  return path.join(os.homedir(), ".local", "state", "dhoip", "maintenance");
}

function stateFilePath(changeReference) {
  return path.join(resolveStateDir(), `${changeReference}.json`);
}

function writeExternalRecord(record) {
  const file = stateFilePath(record.changeReference);
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.renameSync(temp, file);
  return file;
}

function readExternalRecord(changeReference) {
  const file = stateFilePath(changeReference);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

async function runStatus(sql, changeReference) {
  const inputs = validateExecutionInputs(process.env, { requireDatabase: true });
  const identity = await identityOf(sql);
  const audit = await getAuditCapability(sql);
  const productionClerkId = inputs.values.productionClerkUserId;
  const canUseProduction = isValidClerkUserId(productionClerkId);

  const [target] = await sql`
    select id, employee_number, status, clerk_user_id
    from dhoip.employees
    where employee_number = ${TARGET_EMPLOYEE_NUMBER}
  `;

  let productionMappingIsTarget = null;
  let productionCollisionAbsent = null;
  if (target && canUseProduction) {
    productionMappingIsTarget = target.clerk_user_id === productionClerkId;
    productionCollisionAbsent =
      (await countProductionMappings(sql, productionClerkId, target.id)) === 0;
  }

  const auditEvents = audit.tableExists
    ? await sql`
        select event_type, count(*)::int as count
        from dhoip.maintenance_audit_events
        where change_reference = ${changeReference}
        group by event_type
        order by event_type
      `
    : [];

  const record = readExternalRecord(changeReference);

  const payload = {
    mode: "status",
    timestamp: new Date().toISOString(),
    targetEmployeeNumber: TARGET_EMPLOYEE_NUMBER,
    targetExists: Boolean(target),
    targetActive: target?.status === "active",
    productionMappingChecked: canUseProduction && Boolean(target),
    productionMappingIsTarget,
    productionCollisionAbsent,
    oldMappingPresent: Boolean(target?.clerk_user_id),
    audit,
    database: identity,
    auditEvents,
    externalRecordStatus: record?.status ?? null,
    externalRecordPath: stateFilePath(changeReference),
    result: "INFO",
  };

  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  return 0;
}

async function runPreflightMode(sql, changeReference) {
  const pre = await runPreflight(sql);
  return pre.result === "PASS" ? 0 : 1;
}

async function runApply(sql, changeReference, flags) {
  const inputs = validateExecutionInputs(process.env, {
    requireDatabase: true,
    requireAuthorization: true,
    requireSecureTls: true,
  });
  if (!inputs.ok) {
    process.stdout.write(
      `${JSON.stringify(
        {
          mode: "apply",
          result: "FAIL",
          checks: inputs.checks,
          message: "Execution prerequisites are incomplete; no transaction was opened.",
        },
        null,
        2,
      )}\n`,
    );
    return 1;
  }

  const audit = await getAuditCapability(sql);
  const allowExternal =
    flags.has("--allow-nonatomic-external-audit") &&
    process.env.DHOIP_ACCEPT_NONATOMIC_EXTERNAL_AUDIT === "yes";

  if (audit.mode !== "atomic" && !allowExternal) {
    throw new MaintenanceError(
      "Atomic maintenance audit is unavailable. Apply the approved maintenance-audit DDL, or explicitly accept non-atomic external audit with --allow-nonatomic-external-audit and DHOIP_ACCEPT_NONATOMIC_EXTERNAL_AUDIT=yes.",
    );
  }

  const pre = await runPreflight(sql, {
    print: false,
    allowExternalAudit: allowExternal,
  });
  if (pre.result !== "PASS") {
    process.stdout.write(
      `${JSON.stringify(
        {
          mode: "apply",
          result: "FAIL",
          stage: "preflight",
          checks: pre.checks,
          baselineFailures: pre.baselineFailures,
        },
        null,
        2,
      )}\n`,
    );
    return 1;
  }

  const effectiveAuditMode = audit.mode === "atomic" ? "atomic" : "external";
  let record = buildExternalRecord({
    changeReference,
    approvalReference: inputs.values.approvalReference,
    operatorReference: inputs.values.operatorReference,
    recoveryPointReference: inputs.values.recoveryPointReference,
    beforeStateHash: pre.beforeHash,
    auditMode: effectiveAuditMode,
    database: pre.identity,
    status: "PREPARED",
  });
  writeExternalRecord(record);

  record = advanceExternalRecord(record, "EXECUTING");
  writeExternalRecord(record);

  let committed = null;
  let primaryEventId = null;

  try {
    committed = await sql.begin(async (tx) => {
      await tx.unsafe("set transaction isolation level serializable");
      await tx.unsafe(`select pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`);
      await tx.unsafe(`
        lock table
          dhoip.employees,
          dhoip.employee_roles,
          dhoip.employee_departments
        in share row exclusive mode
      `);

      const txIdentity = await identityOf(tx);
      const allowedPrincipals = (
        process.env.DHOIP_ALLOWED_MAINTENANCE_PRINCIPALS || "postgres"
      )
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
      assert(
        allowedPrincipals.includes(txIdentity.sessionUser),
        "Unexpected maintenance principal.",
      );
      assert(txIdentity.isSuperuser === "off", "Superuser connection is not permitted.");
      assert(
        !txIdentity.bypassRls || process.env.DHOIP_ACCEPT_BYPASSRLS === "yes",
        "BYPASSRLS connection was not explicitly accepted.",
      );

      const [txPrivileges] = await tx`
        select
          has_table_privilege(current_user, 'dhoip.employees', 'UPDATE') as employee_update,
          has_table_privilege(current_user, 'dhoip.employee_roles', 'UPDATE') as employee_roles_update,
          has_table_privilege(current_user, 'dhoip.employee_departments', 'UPDATE') as employee_departments_update,
          has_table_privilege(current_user, 'dhoip.roles', 'SELECT') as roles_select,
          has_table_privilege(current_user, 'dhoip.permissions', 'SELECT') as permissions_select,
          has_table_privilege(current_user, 'dhoip.role_permissions', 'SELECT') as role_permissions_select
      `;
      assert(
        txPrivileges.employee_update &&
          txPrivileges.employee_roles_update &&
          txPrivileges.employee_departments_update &&
          txPrivileges.roles_select &&
          txPrivileges.permissions_select &&
          txPrivileges.role_permissions_select,
        "Required maintenance privileges are missing.",
      );

      const activeTargets = await countActiveTargets(tx);
      assert(
        activeTargets === 1,
        "Expected exactly one active target employee; aborting.",
      );

      const auth = await deriveAuthorization(tx, { forUpdate: true });
      const oldClerkId = auth.employee.clerk_user_id;

      assert(
        auth.employee.employee_number === TARGET_EMPLOYEE_NUMBER,
        "Unexpected employee number.",
      );
      assert(auth.employee.status === "active", "Employee is not active.");
      assert(
        oldClerkId && oldClerkId !== inputs.values.productionClerkUserId,
        "Existing mapping is missing or already matches Production.",
      );
      assert(
        auth.roles.some(
          (role) => role.key === "system_admin" && role.active === true,
        ),
        "Expected active system_admin role is missing.",
      );

      const before = await readCanonicalState(tx, oldClerkId);
      const beforeState = stateWithHash(before);
      const baselineFailures = validateBaseline(beforeState);
      assert(
        baselineFailures.length === 0,
        `Baseline differs: ${baselineFailures.join(" ")}`,
      );
      assert(
        before.hash === inputs.values.expectedBeforeHash,
        "Before-state hash differs from the approved preflight baseline.",
      );

      const collision = await countProductionMappings(
        tx,
        inputs.values.productionClerkUserId,
        auth.employee.id,
      );
      assert(collision === 0, "Production identity is already mapped.");

      const updated = await tx`
        update dhoip.employees
        set
          clerk_user_id = ${inputs.values.productionClerkUserId},
          updated_at = now()
        where id = ${auth.employee.id}
          and clerk_user_id = ${oldClerkId}
        returning id
      `;
      assert(updated.length === 1, "Expected exactly one employee update.");

      const afterAuth = await deriveAuthorization(tx);
      const after = await readCanonicalState(
        tx,
        inputs.values.productionClerkUserId,
      );
      const afterState = stateWithHash(after);

      const validation = validateForApply({
        before: beforeState,
        after: afterState,
        oldClerkId,
        productionClerkId: inputs.values.productionClerkUserId,
        collisionCount: collision,
        updateCount: updated.length,
        approvedBeforeHash: inputs.values.expectedBeforeHash,
      });
      assert(
        validation.ok,
        `Post-update verification failed: ${validation.failures.join(" ")}`,
      );

      const [oldMapping] = await tx`
        select count(*)::int as count
        from dhoip.employees
        where id = ${auth.employee.id}
          and clerk_user_id = ${oldClerkId}
      `;
      assert(oldMapping.count === 0, "Old mapping still resolves.");

      const collisionAfter = await countProductionMappings(
        tx,
        inputs.values.productionClerkUserId,
        auth.employee.id,
      );
      assert(
        collisionAfter === 0,
        "Production collision appeared during the transaction.",
      );
      assert(
        afterAuth.employee.clerk_user_id ===
          inputs.values.productionClerkUserId,
        "Production mapping was not written.",
      );

      const evidence = {
        target_employee_number: TARGET_EMPLOYEE_NUMBER,
        target_active: afterAuth.employee.status === "active",
        system_admin_role: afterAuth.roles.some(
          (role) => role.key === "system_admin" && role.active === true,
        ),
        permission_count: afterAuth.effectivePermissions.length,
        department_count: afterAuth.departmentIds.length,
        collision_count: collisionAfter,
        row_update_count: updated.length,
        protected_state_unchanged: validation.ok,
      };

      let eventId = null;
      if (effectiveAuditMode === "atomic") {
        eventId = await appendAudit(tx, {
          changeReference,
          eventType: PRIMARY_EVENT,
          approvalReference: inputs.values.approvalReference,
          reason: REASON,
          recoveryPointReference: inputs.values.recoveryPointReference,
          targetEmployeeId: auth.employee.id,
          beforeStateHash: before.hash,
          afterStateHash: after.hash,
          result: "succeeded",
          operatorReference: null,
          operatorVerificationStatus: "pending_external_log_verification",
          primaryEventId: null,
          evidence,
        });
        const [auditCount] = await tx`
          select count(*)::int as count
          from dhoip.maintenance_audit_events
          where change_reference = ${changeReference}
            and event_type = ${PRIMARY_EVENT}
        `;
        assert(auditCount.count === 1, "Primary maintenance audit row is missing.");
      }

      return {
        targetId: auth.employee.id,
        oldClerkId,
        beforeHash: before.hash,
        afterHash: after.hash,
        primaryEventId: eventId,
        transactionResult: "committed",
      };
    });
    primaryEventId = committed.primaryEventId;
  } catch (error) {
    let outcome = "UNCERTAIN";
    try {
      outcome = await determineOutcome(
        sql,
        inputs.values.productionClerkUserId,
      );
    } catch {
      outcome = "UNCERTAIN";
    }

    try {
      if (outcome === "NOT_APPLIED") {
        record = advanceExternalRecord(record, "ROLLED_BACK", {
          transactionResult: "rolled_back",
          postCommitVerification: "not_run",
        });
      } else if (outcome === "APPLIED") {
        let afterHash = record.afterStateHash;
        try {
          const after = await readCanonicalState(
            sql,
            inputs.values.productionClerkUserId,
          );
          afterHash = after.hash;
        } catch {
          afterHash = record.afterStateHash;
        }
        record = advanceExternalRecord(record, "COMMITTED", {
          beforeStateHash: record.beforeStateHash ?? pre.beforeHash,
          afterStateHash: afterHash,
          transactionResult: "committed_after_client_error",
        });
        record = advanceExternalRecord(record, "VERIFICATION_PENDING");
      } else {
        record = advanceExternalRecord(record, "FAILED", {
          transactionResult: "unknown",
        });
      }
      writeExternalRecord(record);
    } catch {
      // The original error remains authoritative.
    }

    if (outcome === "APPLIED") {
      const safe = safeError(error);
      throw new MaintenanceError(
        `Client error after the transaction committed. The change may be applied and was not automatically reversed. Run --reconcile, preserve evidence, and obtain separate approval before any corrective write. Original error: ${safe.message}`,
      );
    }
    throw error;
  }

  record = advanceExternalRecord(record, "COMMITTED", {
    beforeStateHash: committed.beforeHash,
    afterStateHash: committed.afterHash,
    primaryEventId: committed.primaryEventId,
    transactionResult: "committed",
    protectedStateUnchanged: true,
    audit: {
      mode: effectiveAuditMode,
      primaryEventId: committed.primaryEventId,
      verificationEventId: null,
    },
  });
  writeExternalRecord(record);

  record = advanceExternalRecord(record, "VERIFICATION_PENDING");
  writeExternalRecord(record);

  const verification = await runPostCommitVerification(sql, {
    targetId: committed.targetId,
    productionClerkId: inputs.values.productionClerkUserId,
    oldClerkId: committed.oldClerkId,
    beforeHash: committed.beforeHash,
    afterHash: committed.afterHash,
    changeReference,
    audit,
  });

  let verificationEventId = null;
  if (effectiveAuditMode === "atomic") {
    verificationEventId = await appendAudit(sql, {
      changeReference,
      eventType: VERIFICATION_EVENT,
      approvalReference: inputs.values.approvalReference,
      reason: REASON,
      recoveryPointReference: inputs.values.recoveryPointReference,
      targetEmployeeId: committed.targetId,
      beforeStateHash: committed.beforeHash,
      afterStateHash: committed.afterHash,
      result: verification.result === "PASS" ? "verified" : "failed",
      operatorReference: null,
      operatorVerificationStatus: "pending_external_log_verification",
      primaryEventId: committed.primaryEventId,
      evidence: {
        verification: "post_commit",
        result: verification.result,
        checks: verification.checks,
      },
    });
  }

  if (verification.result !== "PASS") {
    record = advanceExternalRecord(record, "VERIFICATION_FAILED", {
      postCommitVerification: "failed",
      audit: {
        mode: effectiveAuditMode,
        primaryEventId: committed.primaryEventId,
        verificationEventId,
      },
    });
    writeExternalRecord(record);
    process.stdout.write(
      `${JSON.stringify(
        {
          mode: "apply",
          result: "FAIL",
          stage: "post_commit_verification",
          transaction: "committed",
          applied: true,
          automaticallyReversed: false,
          nextAction:
            "Run --reconcile, preserve evidence, and obtain separate approval before any corrective write.",
          changeReference,
          auditMode: effectiveAuditMode,
          beforeStateHash: committed.beforeHash,
          afterStateHash: committed.afterHash,
          checks: verification.checks,
          externalRecordStatus: record.status,
          externalRecordPath: stateFilePath(changeReference),
        },
        null,
        2,
      )}\n`,
    );
    return 2;
  }

  record = advanceExternalRecord(record, "VERIFIED", {
    postCommitVerification: "verified",
    audit: {
      mode: effectiveAuditMode,
      primaryEventId: committed.primaryEventId,
      verificationEventId,
    },
  });
  writeExternalRecord(record);

  process.stdout.write(
    `${JSON.stringify(
      {
        mode: "apply",
        result: "PASS",
        stage: "complete",
        transaction: "committed",
        changeReference,
        targetEmployeeNumber: TARGET_EMPLOYEE_NUMBER,
        auditMode: effectiveAuditMode,
        beforeStateHash: committed.beforeHash,
        afterStateHash: committed.afterHash,
        primaryAuditRecorded: committed.primaryEventId !== null,
        verificationAuditRecorded: verificationEventId !== null,
        checks: verification.checks,
        externalRecordStatus: record.status,
        externalRecordPath: stateFilePath(changeReference),
      },
      null,
      2,
    )}\n`,
  );
  return 0;
}

async function runVerify(sql, changeReference) {
  const inputs = validateExecutionInputs(process.env, {
    requireDatabase: true,
    requireSecureTls: true,
  });
  if (!inputs.ok) {
    process.stdout.write(
      `${JSON.stringify({ mode: "verify", result: "FAIL", checks: inputs.checks }, null, 2)}\n`,
    );
    return 1;
  }

  const record = readExternalRecord(changeReference);
  if (!record?.afterStateHash) {
    throw new MaintenanceError(
      "External execution record with an after-state hash is required; run --reconcile to establish the authoritative state.",
    );
  }

  await assertApprovedPrincipal(sql);
  const audit = await getAuditCapability(sql);
  const [target] = await sql`
    select id
    from dhoip.employees
    where employee_number = ${TARGET_EMPLOYEE_NUMBER}
  `;
  if (!target) throw new MaintenanceError("Target employee is missing.");

  const verification = await runPostCommitVerification(sql, {
    targetId: target.id,
    productionClerkId: inputs.values.productionClerkUserId,
    oldClerkId: null,
    beforeHash: record.beforeStateHash,
    afterHash: record.afterStateHash,
    changeReference,
    audit,
  });

  process.stdout.write(
    `${JSON.stringify(
      {
        mode: "verify",
        timestamp: new Date().toISOString(),
        changeReference,
        result: verification.result,
        checks: verification.checks,
        info: verification.info,
        externalRecordStatus: record.status,
      },
      null,
      2,
    )}\n`,
  );
  return verification.result === "PASS" ? 0 : 2;
}

async function runReconcile(sql, changeReference) {
  const inputs = validateExecutionInputs(process.env, {
    requireDatabase: true,
    requireSecureTls: true,
  });
  if (!inputs.ok) {
    process.stdout.write(
      `${JSON.stringify({ mode: "reconcile", result: "FAIL", checks: inputs.checks }, null, 2)}\n`,
    );
    return 1;
  }

  const identity = await assertApprovedPrincipal(sql);
  const audit = await getAuditCapability(sql);
  const outcome = await determineOutcome(
    sql,
    inputs.values.productionClerkUserId,
  );
  const [target] = await sql`
    select id
    from dhoip.employees
    where employee_number = ${TARGET_EMPLOYEE_NUMBER}
  `;
  const record = readExternalRecord(changeReference);

  const payload = {
    mode: "reconcile",
    timestamp: new Date().toISOString(),
    changeReference,
    outcome,
    targetEmployeeNumber: TARGET_EMPLOYEE_NUMBER,
    audit,
    database: identity,
    externalRecordStatus: record?.status ?? null,
    result: "INFO",
  };

  if (
    record &&
    outcome === "APPLIED" &&
    ["COMMITTED", "VERIFICATION_PENDING", "VERIFICATION_FAILED"].includes(
      record.status,
    )
  ) {
    let afterHash = record.afterStateHash;
    if (!afterHash) {
      const after = await readCanonicalState(
        sql,
        inputs.values.productionClerkUserId,
      );
      afterHash = after.hash;
    }

    let primaryEventId = record.audit?.primaryEventId ?? null;
    if (audit.mode === "atomic" && audit.tableExists && !primaryEventId) {
      const [primary] = await sql`
        select id
        from dhoip.maintenance_audit_events
        where change_reference = ${changeReference}
          and event_type = ${PRIMARY_EVENT}
      `;
      primaryEventId = primary?.id ?? null;
    }

    const verification = await runPostCommitVerification(sql, {
      targetId: target.id,
      productionClerkId: inputs.values.productionClerkUserId,
      oldClerkId: null,
      beforeHash: record.beforeStateHash,
      afterHash,
      changeReference,
      audit,
    });
    payload.verification = verification;

    let verificationEventId = record.audit?.verificationEventId ?? null;
    if (audit.mode === "atomic" && target) {
      const [existing] = await sql`
        select id
        from dhoip.maintenance_audit_events
        where change_reference = ${changeReference}
          and event_type = ${VERIFICATION_EVENT}
      `;
      if (existing) {
        verificationEventId = existing.id;
      } else if (primaryEventId) {
        verificationEventId = await appendAudit(sql, {
          changeReference,
          eventType: VERIFICATION_EVENT,
          approvalReference: record.approvalReference,
          reason: REASON,
          recoveryPointReference: record.recoveryPointReference,
          targetEmployeeId: target.id,
          beforeStateHash: record.beforeStateHash,
          afterStateHash: afterHash,
          result: verification.result === "PASS" ? "verified" : "failed",
          operatorReference: null,
          operatorVerificationStatus: "pending_external_log_verification",
          primaryEventId,
          evidence: {
            verification: "reconciliation",
            result: verification.result,
            checks: verification.checks,
          },
        });
      }
    }

    let next = record;
    if (next.status === "COMMITTED") {
      next = advanceExternalRecord(next, "VERIFICATION_PENDING");
    }
    if (verification.result === "PASS") {
      const verifiedPatch = {
        postCommitVerification: "verified",
        afterStateHash: afterHash,
        audit: {
          mode: record.audit?.mode ?? audit.mode,
          primaryEventId,
          verificationEventId,
        },
      };
      next =
        next.status === "VERIFICATION_FAILED"
          ? advanceExternalRecord(next, "RECONCILED", verifiedPatch)
          : advanceExternalRecord(next, "VERIFIED", verifiedPatch);
    } else if (next.status === "VERIFICATION_PENDING") {
      next = advanceExternalRecord(next, "VERIFICATION_FAILED", {
        postCommitVerification: "failed",
      });
    }
    writeExternalRecord(next);
    payload.externalRecordStatus = next.status;
    payload.result = verification.result;
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return verification.result === "PASS" ? 0 : 2;
  }

  if (
    record &&
    outcome === "NOT_APPLIED" &&
    ["PREPARED", "EXECUTING"].includes(record.status)
  ) {
    let next = record;
    next =
      next.status === "EXECUTING"
        ? advanceExternalRecord(next, "ROLLED_BACK", {
            transactionResult: "rolled_back",
          })
        : advanceExternalRecord(next, "FAILED", {
            transactionResult: "not_applied",
          });
    writeExternalRecord(next);
    payload.externalRecordStatus = next.status;
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return 0;
  }

  payload.result = outcome === "UNCERTAIN" ? "FAIL" : "PASS";
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  return outcome === "UNCERTAIN" ? 2 : 0;
}

async function main() {
  const { mode, flags } = parseArgs(process.argv.slice(2));
  const changeReference = process.env.DHOIP_CHANGE_REFERENCE || "DHOIP-CLERK-PROD-RELINK-2026-12-05-001";

  if (mode === "--status" || mode === "--preflight" || mode === "--verify" || mode === "--reconcile") {
    const inputs = validateExecutionInputs(process.env, {
      requireDatabase: true,
      requireSecureTls: mode !== "--status",
    });
    if (!inputs.ok && mode !== "--status") {
      process.stdout.write(
        `${JSON.stringify(
          {
            mode: mode.replace(/^--/, ""),
            result: "FAIL",
            checks: inputs.checks,
            message: "Required inputs are missing; no database connection was opened.",
          },
          null,
          2,
        )}\n`,
      );
      process.exitCode = 1;
      return;
    }
  }

  const sql = makeSql();
  try {
    let code = 0;
    if (mode === "--status") code = await runStatus(sql, changeReference);
    if (mode === "--preflight") code = await runPreflightMode(sql, changeReference);
    if (mode === "--apply") code = await runApply(sql, changeReference, flags);
    if (mode === "--verify") code = await runVerify(sql, changeReference);
    if (mode === "--reconcile") code = await runReconcile(sql, changeReference);
    process.exitCode = code;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  process.stderr.write(
    `${JSON.stringify(
      {
        result: "FAIL",
        error: safeError(error),
      },
      null,
      2,
    )}\n`,
  );
  process.exitCode = 1;
});
