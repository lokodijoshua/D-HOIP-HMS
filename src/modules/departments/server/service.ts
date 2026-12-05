import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import {
  departments,
  employeeDepartments,
  employees,
} from "@/server/db/schema/staff";
import { departmentAuditEvents } from "@/server/db/schema/clinical";
import type { DbTransaction } from "@/server/db/transaction";
import {
  hasPermission,
  requirePermission,
  StaffPermissionDeniedError,
  withCurrentEmployee,
  type CurrentEmployee,
} from "@/server/auth/staff";
import { PERMISSIONS } from "@/server/auth/permissions";
import type {
  DepartmentDetail,
  DepartmentInput,
  DepartmentRecord,
  DepartmentRosterMember,
} from "../domain/types";

type DepartmentRow = typeof departments.$inferSelect;

function mapDepartment(row: DepartmentRow): DepartmentRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function canViewWorkspace(employee: CurrentEmployee): boolean {
  return (
    hasPermission(employee, PERMISSIONS.departmentManage) ||
    hasPermission(employee, PERMISSIONS.departmentCreate) ||
    hasPermission(employee, PERMISSIONS.departmentAdminAll) ||
    hasPermission(employee, PERMISSIONS.systemAdmin)
  );
}

function canManageAll(employee: CurrentEmployee): boolean {
  return (
    hasPermission(employee, PERMISSIONS.departmentAdminAll) ||
    hasPermission(employee, PERMISSIONS.systemAdmin)
  );
}

function canCreate(employee: CurrentEmployee): boolean {
  return (
    hasPermission(employee, PERMISSIONS.departmentCreate) ||
    hasPermission(employee, PERMISSIONS.systemAdmin)
  );
}

function canManage(employee: CurrentEmployee, departmentId: string): boolean {
  return (
    canManageAll(employee) ||
    (hasPermission(employee, PERMISSIONS.departmentManage) &&
      employee.departmentIds.includes(departmentId))
  );
}

function requireWorkspace(employee: CurrentEmployee): void {
  if (!canViewWorkspace(employee)) {
    requirePermission(employee, PERMISSIONS.departmentManage);
  }
}

async function appendAudit(
  tx: DbTransaction,
  employee: CurrentEmployee,
  departmentId: string,
  action: string,
  detail: string,
): Promise<void> {
  await tx.insert(departmentAuditEvents).values({
    departmentId,
    actorId: employee.id,
    action,
    detail,
  });
}

async function findDepartment(
  tx: DbTransaction,
  departmentId: string,
): Promise<DepartmentRow | null> {
  const [row] = await tx
    .select()
    .from(departments)
    .where(eq(departments.id, departmentId))
    .limit(1);
  return row ?? null;
}

async function listRoster(
  tx: DbTransaction,
  departmentId: string,
): Promise<DepartmentRosterMember[]> {
  const rows = await tx
    .select({
      id: employees.id,
      firstName: employees.firstName,
      lastName: employees.lastName,
      employeeNumber: employees.employeeNumber,
      email: employees.email,
      status: employees.status,
    })
    .from(employees)
    .innerJoin(
      employeeDepartments,
      and(
        eq(employeeDepartments.employeeId, employees.id),
        eq(employeeDepartments.departmentId, departmentId),
        isNull(employeeDepartments.revokedAt),
      ),
    )
    .orderBy(asc(employees.lastName), asc(employees.firstName));

  return rows.map((row) => ({
    id: row.id,
    displayName: `${row.firstName} ${row.lastName}`.trim(),
    employeeNumber: row.employeeNumber,
    email: row.email,
    status: row.status,
  }));
}

async function listAudit(
  tx: DbTransaction,
  departmentId: string,
): Promise<DepartmentDetail["auditEvents"]> {
  const rows = await tx
    .select({
      id: departmentAuditEvents.id,
      action: departmentAuditEvents.action,
      detail: departmentAuditEvents.detail,
      at: departmentAuditEvents.at,
      firstName: employees.firstName,
      lastName: employees.lastName,
    })
    .from(departmentAuditEvents)
    .leftJoin(employees, eq(employees.id, departmentAuditEvents.actorId))
    .where(eq(departmentAuditEvents.departmentId, departmentId))
    .orderBy(asc(departmentAuditEvents.at));

  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    detail: row.detail,
    at: row.at,
    actorName:
      [row.firstName, row.lastName].filter(Boolean).join(" ") || "Staff member",
  }));
}

export async function listDepartments(): Promise<DepartmentRecord[]> {
  return withCurrentEmployee(async (tx, employee) => {
    requireWorkspace(employee);
    const query = tx.select().from(departments).orderBy(asc(departments.name));
    const rows =
      canManageAll(employee) || canCreate(employee)
        ? await query
        : await tx
            .select()
            .from(departments)
            .where(
              employee.departmentIds.length > 0
                ? inArray(departments.id, employee.departmentIds)
                : eq(departments.id, "00000000-0000-0000-0000-000000000000"),
            )
            .orderBy(asc(departments.name));
    return rows.map(mapDepartment);
  });
}

export async function getDepartmentDetail(
  departmentId: string,
): Promise<DepartmentDetail | null> {
  return withCurrentEmployee(async (tx, employee) => {
    requireWorkspace(employee);
    const department = await findDepartment(tx, departmentId);
    if (!department) {
      return null;
    }
    if (!canManageAll(employee) && !employee.departmentIds.includes(departmentId)) {
      if (!canCreate(employee)) {
        throw new StaffPermissionDeniedError("department.scope");
      }
      return { ...mapDepartment(department), roster: [], auditEvents: [] };
    }

    const [roster, auditEvents] = await Promise.all([
      hasPermission(employee, PERMISSIONS.departmentManage) ||
      canManageAll(employee)
        ? listRoster(tx, departmentId)
        : Promise.resolve([]),
      hasPermission(employee, PERMISSIONS.departmentManage) ||
      canManageAll(employee)
        ? listAudit(tx, departmentId)
        : Promise.resolve([]),
    ]);

    return { ...mapDepartment(department), roster, auditEvents };
  });
}

export async function createDepartment(
  input: DepartmentInput,
): Promise<DepartmentRecord> {
  return withCurrentEmployee(async (tx, employee) => {
    if (!canCreate(employee)) {
      requirePermission(employee, PERMISSIONS.departmentCreate);
    }
    const [row] = await tx
      .insert(departments)
      .values({
        code: input.code,
        name: input.name,
        description: input.description,
        active: true,
      })
      .returning();
    if (!row) {
      throw new Error("Department creation did not return a row.");
    }
    await appendAudit(
      tx,
      employee,
      row.id,
      "department.created",
      `Department ${row.code} created.`,
    );
    return mapDepartment(row);
  });
}

export async function updateDepartment(
  departmentId: string,
  input: DepartmentInput,
): Promise<DepartmentRecord> {
  return withCurrentEmployee(async (tx, employee) => {
    if (!canManage(employee, departmentId)) {
      throw new StaffPermissionDeniedError("department.scope");
    }
    const [row] = await tx
      .update(departments)
      .set({
        code: input.code,
        name: input.name,
        description: input.description,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(departments.id, departmentId))
      .returning();
    if (!row) {
      throw new Error("Department update did not return a row.");
    }
    await appendAudit(
      tx,
      employee,
      row.id,
      "department.updated",
      `Department ${row.code} details updated.`,
    );
    return mapDepartment(row);
  });
}

export async function setDepartmentActive(
  departmentId: string,
  active: boolean,
): Promise<DepartmentRecord> {
  return withCurrentEmployee(async (tx, employee) => {
    if (!canManage(employee, departmentId)) {
      throw new StaffPermissionDeniedError("department.scope");
    }
    const [row] = await tx
      .update(departments)
      .set({ active, updatedAt: new Date().toISOString() })
      .where(eq(departments.id, departmentId))
      .returning();
    if (!row) {
      throw new Error("Department status update did not return a row.");
    }
    await appendAudit(
      tx,
      employee,
      row.id,
      active ? "department.activated" : "department.deactivated",
      `Department ${row.code} ${active ? "activated" : "deactivated"}.`,
    );
    return mapDepartment(row);
  });
}
