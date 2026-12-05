import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import {
  departments,
  employeeAuditEvents,
  employeeDepartments,
  employeeRoles,
  employees,
  permissions,
  rolePermissions,
  roles,
} from "@/server/db/schema/staff";
import type { DbTransaction } from "@/server/db/transaction";
import {
  hasPermission,
  requirePermission,
  StaffPermissionDeniedError,
  withCurrentEmployee,
  type CurrentEmployee,
} from "@/server/auth/staff";
import { PERMISSIONS } from "@/server/auth/permissions";
import { verifyClerkUser } from "@/server/auth/clerk-admin";
import { revokeAllClerkSessions } from "@/server/auth/clerk-sessions";
import type {
  ProvisionEmployeeInput,
  StaffActionResult,
  StaffAuditEvent,
  StaffDepartmentOption,
  StaffEmployeeRecord,
  StaffRoleOption,
  StaffStatusResult,
  StaffWorkspace,
  UpdateEmployeeInput,
} from "../domain/types";

export class StaffAdminConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaffAdminConflictError";
  }
}

export class StaffAdminNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaffAdminNotFoundError";
  }
}

export class StaffAdminValidationError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = "StaffAdminValidationError";
  }
}

export class LastAdministratorError extends Error {
  constructor() {
    super("The last active System Administrator cannot be deactivated or have that role removed.");
    this.name = "LastAdministratorError";
  }
}

export class SessionRevocationRequiredError extends Error {
  constructor() {
    super(
      "Clerk sessions could not be revoked. Reactivation is blocked until session revocation succeeds.",
    );
    this.name = "SessionRevocationRequiredError";
  }
}

function requireStaffManager(employee: CurrentEmployee): void {
  if (!hasPermission(employee, PERMISSIONS.employeeManage)) {
    requirePermission(employee, PERMISSIONS.employeeManage);
  }
}

function requireRoleManager(employee: CurrentEmployee): void {
  if (!hasPermission(employee, PERMISSIONS.roleManage)) {
    requirePermission(employee, PERMISSIONS.roleManage);
  }
}

async function appendAudit(
  tx: DbTransaction,
  actorId: string,
  employeeId: string,
  action: string,
  detail: string,
): Promise<void> {
  await tx.insert(employeeAuditEvents).values({
    employeeId,
    actorId,
    action,
    detail,
  });
}

async function countActiveSystemAdmins(tx: DbTransaction): Promise<number> {
  const rows = await tx
    .select({ value: count() })
    .from(employeeRoles)
    .innerJoin(roles, eq(roles.id, employeeRoles.roleId))
    .innerJoin(employees, eq(employees.id, employeeRoles.employeeId))
    .where(
      and(
        eq(roles.key, "system_admin"),
        isNull(employeeRoles.revokedAt),
        eq(employees.status, "active"),
      ),
    );
  return Number(rows[0]?.value ?? 0);
}

async function targetEmployee(tx: DbTransaction, employeeId: string) {
  const [row] = await tx
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!row) {
    throw new StaffAdminNotFoundError("The employee record was not found.");
  }
  return row;
}

export async function getStaffWorkspace(): Promise<StaffWorkspace> {
  return withCurrentEmployee(async (tx, employee) => {
    requireStaffManager(employee);

    const employeeRows = await tx
      .select()
      .from(employees)
      .orderBy(asc(employees.lastName), asc(employees.firstName));
    const roleAssignments = await tx
      .select({ employeeId: employeeRoles.employeeId, key: roles.key })
      .from(employeeRoles)
      .innerJoin(roles, eq(roles.id, employeeRoles.roleId))
      .where(isNull(employeeRoles.revokedAt));
    const departmentAssignments = await tx
      .select({
        employeeId: employeeDepartments.employeeId,
        id: departments.id,
        name: departments.name,
      })
      .from(employeeDepartments)
      .innerJoin(departments, eq(departments.id, employeeDepartments.departmentId))
      .where(isNull(employeeDepartments.revokedAt));

    const roleRows = await tx
      .select({
        id: roles.id,
        key: roles.key,
        name: roles.name,
        description: roles.description,
      })
      .from(roles)
      .where(eq(roles.active, true))
      .orderBy(asc(roles.name));
    const rolePermissionRows = await tx
      .select({
        roleId: rolePermissions.roleId,
        permissionKey: rolePermissions.permissionKey,
      })
      .from(rolePermissions)
      .innerJoin(permissions, eq(permissions.key, rolePermissions.permissionKey));

    const departmentRows = await tx
      .select({
        id: departments.id,
        code: departments.code,
        name: departments.name,
        active: departments.active,
      })
      .from(departments)
      .orderBy(asc(departments.name));

    const auditRows = await tx
      .select({
        id: employeeAuditEvents.id,
        employeeId: employeeAuditEvents.employeeId,
        action: employeeAuditEvents.action,
        detail: employeeAuditEvents.detail,
        at: employeeAuditEvents.at,
        firstName: employees.firstName,
        lastName: employees.lastName,
      })
      .from(employeeAuditEvents)
      .leftJoin(employees, eq(employees.id, employeeAuditEvents.actorId))
      .orderBy(asc(employeeAuditEvents.at));

    const roleMap = new Map<string, StaffRoleOption>();
    for (const role of roleRows) {
      roleMap.set(role.key, {
        key: role.key,
        name: role.name,
        description: role.description,
        permissionKeys: rolePermissionRows
          .filter((row) => row.roleId === role.id)
          .map((row) => row.permissionKey)
          .sort(),
        isSystemAdmin: role.key === "system_admin",
      });
    }

    const rolesByEmployee = new Map<string, string[]>();
    for (const assignment of roleAssignments) {
      const current = rolesByEmployee.get(assignment.employeeId) ?? [];
      current.push(assignment.key);
      rolesByEmployee.set(assignment.employeeId, current);
    }
    const departmentsByEmployee = new Map<string, { ids: string[]; names: string[] }>();
    for (const assignment of departmentAssignments) {
      const current = departmentsByEmployee.get(assignment.employeeId) ?? {
        ids: [],
        names: [],
      };
      current.ids.push(assignment.id);
      current.names.push(assignment.name);
      departmentsByEmployee.set(assignment.employeeId, current);
    }

    const records: StaffEmployeeRecord[] = employeeRows.map((row) => {
      const assignedDepartments = departmentsByEmployee.get(row.id) ?? {
        ids: [],
        names: [],
      };
      return {
        id: row.id,
        clerkUserId: row.clerkUserId,
        employeeNumber: row.employeeNumber,
        displayName: `${row.firstName} ${row.lastName}`.trim(),
        firstName: row.firstName,
        lastName: row.lastName,
        email: row.email,
        status: row.status,
        roleKeys: (rolesByEmployee.get(row.id) ?? []).sort(),
        departmentIds: assignedDepartments.ids,
        departmentNames: assignedDepartments.names,
        createdAt: row.createdAt,
        sessionInvalidBefore: row.sessionInvalidBefore,
        sessionsRevokedAt: row.sessionsRevokedAt,
      };
    });

    const auditEvents: StaffAuditEvent[] = auditRows.map((row) => ({
      id: row.id,
      employeeId: row.employeeId,
      action: row.action,
      detail: row.detail,
      at: row.at,
      actorName: [row.firstName, row.lastName].filter(Boolean).join(" ") || "Staff member",
    }));

    return {
      employees: records,
      roles: [...roleMap.values()],
      departments: departmentRows,
      auditEvents,
      currentEmployeeId: employee.id,
      canManageRoles: hasPermission(employee, PERMISSIONS.roleManage),
    };
  });
}

export async function provisionEmployee(input: ProvisionEmployeeInput): Promise<void> {
  return withCurrentEmployee(async (tx, employee) => {
    requireStaffManager(employee);
    requireRoleManager(employee);
    const verified = await verifyClerkUser(input.clerkUserId);

    const [role] = await tx
      .select({ id: roles.id, key: roles.key, active: roles.active })
      .from(roles)
      .where(eq(roles.key, input.roleKey))
      .limit(1);
    if (!role || !role.active) {
      throw new StaffAdminNotFoundError("The selected role is not active.");
    }
    if (role.key === "system_admin" && !hasPermission(employee, PERMISSIONS.systemAdmin)) {
      throw new StaffPermissionDeniedError("system.admin");
    }
    if (role.key === "doctor" && !input.departmentId) {
      throw new StaffAdminValidationError(
        "departmentId",
        "A doctor must be assigned to an active department. General Outpatient (OPD) is recommended.",
      );
    }

    if (input.departmentId) {
      const [department] = await tx
        .select({ id: departments.id, active: departments.active })
        .from(departments)
        .where(eq(departments.id, input.departmentId))
        .limit(1);
      if (!department || !department.active) {
        throw new StaffAdminNotFoundError("The selected department is not active.");
      }
    }

    const [existingClerk] = await tx
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.clerkUserId, verified.userId))
      .limit(1);
    if (existingClerk) {
      throw new StaffAdminConflictError("That Clerk identity is already linked to an employee.");
    }
    const [existingNumber] = await tx
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.employeeNumber, input.employeeNumber))
      .limit(1);
    if (existingNumber) {
      throw new StaffAdminConflictError("That employee number is already in use.");
    }

    let created;
    try {
      [created] = await tx
        .insert(employees)
        .values({
          clerkUserId: verified.userId,
          employeeNumber: input.employeeNumber,
          firstName: input.firstName || verified.firstName,
          lastName: input.lastName || verified.lastName,
          email: verified.email,
          status: "active",
        })
        .returning();
    } catch (error) {
      if (error !== null && typeof error === "object" && (error as { code?: string }).code === "23505") {
        throw new StaffAdminConflictError("The employee number or Clerk identity is already in use.");
      }
      throw error;
    }
    if (!created) {
      throw new Error("Employee creation did not return a row.");
    }

    await tx.insert(employeeRoles).values({ employeeId: created.id, roleId: role.id });
    if (input.departmentId) {
      await tx.insert(employeeDepartments).values({
        employeeId: created.id,
        departmentId: input.departmentId,
      });
    }
    await appendAudit(
      tx,
      employee.id,
      created.id,
      "employee.created",
      `Employee linked to verified Clerk identity and assigned role ${role.key}.`,
    );
  });
}

export async function updateEmployee(
  employeeId: string,
  input: UpdateEmployeeInput,
): Promise<void> {
  return withCurrentEmployee(async (tx, actor) => {
    requireStaffManager(actor);
    await targetEmployee(tx, employeeId);
    try {
      await tx
        .update(employees)
        .set({
          firstName: input.firstName,
          lastName: input.lastName,
          employeeNumber: input.employeeNumber,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(employees.id, employeeId));
    } catch (error) {
      if (error !== null && typeof error === "object" && (error as { code?: string }).code === "23505") {
        throw new StaffAdminConflictError("That employee number is already in use.");
      }
      throw error;
    }
    await appendAudit(tx, actor.id, employeeId, "employee.updated", "Employee details updated.");
  });
}

async function recordSessionRevocationAudit(
  employeeId: string,
  action: string,
  detail: string,
): Promise<void> {
  try {
    await withCurrentEmployee(async (tx, current) => {
      await appendAudit(tx, current.id, employeeId, action, detail);
    });
  } catch {
    return;
  }
}

export async function setEmployeeStatus(
  employeeId: string,
  status: "active" | "inactive",
): Promise<StaffStatusResult> {
  const action = await withCurrentEmployee(async (tx, actor) => {
    requireStaffManager(actor);
    if (employeeId === actor.id && status === "inactive") {
      throw new StaffPermissionDeniedError("employee.manage");
    }
    const target = await targetEmployee(tx, employeeId);
    if (target.status === "revoked") {
      throw new StaffAdminConflictError("A revoked employee cannot be reactivated through this workflow.");
    }

    if (status === "inactive") {
      if (target.status === "inactive") {
        return { kind: "noop" as const };
      }
      const [systemRole] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.key, "system_admin"))
        .limit(1);
      if (systemRole) {
        const [assignment] = await tx
          .select({ id: employeeRoles.id })
          .from(employeeRoles)
          .where(
            and(
              eq(employeeRoles.employeeId, employeeId),
              eq(employeeRoles.roleId, systemRole.id),
              isNull(employeeRoles.revokedAt),
            ),
          )
          .limit(1);
        if (assignment && (await countActiveSystemAdmins(tx)) <= 1) {
          throw new LastAdministratorError();
        }
      }

      const now = new Date().toISOString();
      await tx
        .update(employees)
        .set({
          status: "inactive",
          sessionInvalidBefore: now,
          sessionsRevokedAt: null,
          updatedAt: now,
        })
        .where(eq(employees.id, employeeId));
      await appendAudit(
        tx,
        actor.id,
        employeeId,
        "employee.deactivated",
        "Employee deactivated; application access denied and session revocation requested.",
      );
      return {
        kind: "deactivated" as const,
        clerkUserId: target.clerkUserId,
      };
    }

    if (target.status === "active") {
      return { kind: "noop" as const };
    }

    return {
      kind: "reactivate" as const,
      clerkUserId: target.clerkUserId,
    };
  });

  if (action.kind === "noop") {
    return { sessionRevoked: false };
  }

  if (action.kind === "deactivated") {
    const revocation = await revokeAllClerkSessions(action.clerkUserId);
    if (!revocation.ok) {
      await recordSessionRevocationAudit(
        employeeId,
        "employee.session_revocation.failed",
        "Clerk session revocation failed after deactivation; access remains denied and reactivation is blocked.",
      );
      return {
        sessionRevoked: false,
        warning:
          "Employee deactivated. Clerk sessions could not be revoked; access is denied, but reactivation is blocked until session revocation succeeds.",
      };
    }
    try {
      await withCurrentEmployee(async (tx, actor) => {
        await tx
          .update(employees)
          .set({
            sessionsRevokedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          })
          .where(eq(employees.id, employeeId));
        await appendAudit(
          tx,
          actor.id,
          employeeId,
          "employee.session_revocation.succeeded",
          `${revocation.revokedCount} Clerk session(s) revoked.`,
        );
      });
    } catch {
      return {
        sessionRevoked: false,
        warning:
          "Employee deactivated and Clerk sessions revoked, but the revocation timestamp could not be recorded. Retry the revocation before reactivation.",
      };
    }
    return { sessionRevoked: true };
  }

  if (action.kind === "reactivate") {
    const revocation = await revokeAllClerkSessions(action.clerkUserId);
    if (!revocation.ok) {
      await recordSessionRevocationAudit(
        employeeId,
        "employee.session_revocation.failed",
        "Reactivation blocked because Clerk session revocation failed.",
      );
      throw new SessionRevocationRequiredError();
    }
    await withCurrentEmployee(async (tx, actor) => {
      const now = new Date().toISOString();
      await tx
        .update(employees)
        .set({
          status: "active",
          sessionInvalidBefore: now,
          sessionsRevokedAt: now,
          updatedAt: now,
        })
        .where(eq(employees.id, employeeId));
      await appendAudit(
        tx,
        actor.id,
        employeeId,
        "employee.session_revocation.succeeded",
        `${revocation.revokedCount} Clerk session(s) revoked before reactivation.`,
      );
      await appendAudit(
        tx,
        actor.id,
        employeeId,
        "employee.reactivated",
        "Employee reactivated after session revocation confirmation.",
      );
    });
    return { sessionRevoked: true };
  }
  return { sessionRevoked: false };
}

export async function retrySessionRevocation(
  employeeId: string,
): Promise<StaffStatusResult> {
  const target = await withCurrentEmployee(async (tx, actor) => {
    requireStaffManager(actor);
    const row = await targetEmployee(tx, employeeId);
    if (row.status !== "inactive") {
      throw new StaffAdminConflictError(
        "Session revocation is only required for an inactive employee.",
      );
    }
    return { clerkUserId: row.clerkUserId };
  });

  const revocation = await revokeAllClerkSessions(target.clerkUserId);
  if (!revocation.ok) {
    await recordSessionRevocationAudit(
      employeeId,
      "employee.session_revocation.failed",
      "Administrator retry of Clerk session revocation failed.",
    );
    return {
      sessionRevoked: false,
      warning:
        "Clerk session revocation failed again. The employee remains inactive and reactivation is blocked.",
    };
  }

  await withCurrentEmployee(async (tx, actor) => {
    const now = new Date().toISOString();
    const row = await targetEmployee(tx, employeeId);
    await tx
      .update(employees)
      .set({
        sessionInvalidBefore: row.sessionInvalidBefore ?? now,
        sessionsRevokedAt: now,
        updatedAt: now,
      })
      .where(eq(employees.id, employeeId));
    await appendAudit(
      tx,
      actor.id,
      employeeId,
      "employee.session_revocation.succeeded",
      `${revocation.revokedCount} Clerk session(s) revoked on administrator retry.`,
    );
  });
  return { sessionRevoked: true };
}
export async function assignRole(employeeId: string, roleKey: string): Promise<void> {
  return withCurrentEmployee(async (tx, actor) => {
    requireRoleManager(actor);
    if (employeeId === actor.id) {
      throw new StaffPermissionDeniedError("role.manage");
    }
    await targetEmployee(tx, employeeId);
    const [role] = await tx
      .select({ id: roles.id, key: roles.key, active: roles.active })
      .from(roles)
      .where(eq(roles.key, roleKey))
      .limit(1);
    if (!role || !role.active) {
      throw new StaffAdminNotFoundError("The selected role is not active.");
    }
    if (role.key === "system_admin" && !hasPermission(actor, PERMISSIONS.systemAdmin)) {
      throw new StaffPermissionDeniedError("system.admin");
    }
    if (role.key === "doctor") {
      const [department] = await tx
        .select({ id: employeeDepartments.id })
        .from(employeeDepartments)
        .where(
          and(
            eq(employeeDepartments.employeeId, employeeId),
            isNull(employeeDepartments.revokedAt),
          ),
        )
        .limit(1);
      if (!department) {
        throw new StaffAdminValidationError(
          "roleKey",
          "Assign an active department before assigning the Doctor role.",
        );
      }
    }
    const [existing] = await tx
      .select({ id: employeeRoles.id })
      .from(employeeRoles)
      .where(
        and(
          eq(employeeRoles.employeeId, employeeId),
          eq(employeeRoles.roleId, role.id),
          isNull(employeeRoles.revokedAt),
        ),
      )
      .limit(1);
    if (!existing) {
      await tx.insert(employeeRoles).values({ employeeId, roleId: role.id });
    }
    await appendAudit(tx, actor.id, employeeId, "employee.role.assigned", `Role ${role.key} assigned.`);
  });
}

export async function revokeRole(employeeId: string, roleKey: string): Promise<void> {
  return withCurrentEmployee(async (tx, actor) => {
    requireRoleManager(actor);
    if (employeeId === actor.id) {
      throw new StaffPermissionDeniedError("role.manage");
    }
    await targetEmployee(tx, employeeId);
    const [role] = await tx
      .select({ id: roles.id, key: roles.key })
      .from(roles)
      .where(eq(roles.key, roleKey))
      .limit(1);
    if (!role) {
      throw new StaffAdminNotFoundError("The selected role was not found.");
    }
    if (role.key === "system_admin" && (await countActiveSystemAdmins(tx)) <= 1) {
      throw new LastAdministratorError();
    }
    await tx
      .update(employeeRoles)
      .set({ revokedAt: new Date().toISOString() })
      .where(
        and(
          eq(employeeRoles.employeeId, employeeId),
          eq(employeeRoles.roleId, role.id),
          isNull(employeeRoles.revokedAt),
        ),
      );
    await appendAudit(tx, actor.id, employeeId, "employee.role.revoked", `Role ${role.key} revoked.`);
  });
}

export async function assignDepartment(employeeId: string, departmentId: string): Promise<void> {
  return withCurrentEmployee(async (tx, actor) => {
    requireStaffManager(actor);
    if (employeeId === actor.id) {
      throw new StaffPermissionDeniedError("employee.manage");
    }
    await targetEmployee(tx, employeeId);
    const [department] = await tx
      .select({ id: departments.id, active: departments.active })
      .from(departments)
      .where(eq(departments.id, departmentId))
      .limit(1);
    if (!department || !department.active) {
      throw new StaffAdminNotFoundError("The selected department is not active.");
    }
    const [existing] = await tx
      .select({ id: employeeDepartments.id })
      .from(employeeDepartments)
      .where(
        and(
          eq(employeeDepartments.employeeId, employeeId),
          eq(employeeDepartments.departmentId, departmentId),
          isNull(employeeDepartments.revokedAt),
        ),
      )
      .limit(1);
    if (!existing) {
      await tx.insert(employeeDepartments).values({ employeeId, departmentId });
    }
    await appendAudit(tx, actor.id, employeeId, "employee.department.assigned", `Department ${departmentId} assigned.`);
  });
}

export async function revokeDepartment(employeeId: string, departmentId: string): Promise<void> {
  return withCurrentEmployee(async (tx, actor) => {
    requireStaffManager(actor);
    if (employeeId === actor.id) {
      throw new StaffPermissionDeniedError("employee.manage");
    }
    await targetEmployee(tx, employeeId);
    await tx
      .update(employeeDepartments)
      .set({ revokedAt: new Date().toISOString() })
      .where(
        and(
          eq(employeeDepartments.employeeId, employeeId),
          eq(employeeDepartments.departmentId, departmentId),
          isNull(employeeDepartments.revokedAt),
        ),
      );
    await appendAudit(tx, actor.id, employeeId, "employee.department.revoked", `Department ${departmentId} assignment revoked.`);
  });
}
