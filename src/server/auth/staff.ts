import { and, eq, isNull, sql } from "drizzle-orm";
import {
  departments,
  employeeDepartments,
  employeeRoles,
  employees,
  permissions,
  rolePermissions,
  roles,
} from "@/server/db/schema/staff";
import {
  withAuthenticatedTransaction,
  type DbTransaction,
} from "@/server/db/transaction";
import {
  getVerifiedClerkSubject,
  type VerifiedClerkSubject,
} from "./clerk";
import { PERMISSIONS } from "./permissions";

export type CurrentEmployee = {
  id: string;
  clerkUserId: string;
  employeeNumber: string | null;
  displayName: string;
  status: "active";
  roleKeys: string[];
  permissionKeys: string[];
  departmentIds: string[];
  departmentNames: string[];
  activeDepartmentIds: string[];
};

export class StaffAccessDeniedError extends Error {
  constructor() {
    super("An active employee account is required.");
    this.name = "StaffAccessDeniedError";
  }
}

export class StaffPermissionDeniedError extends Error {
  constructor(permission: string) {
    super(`Permission denied: ${permission}.`);
    this.name = "StaffPermissionDeniedError";
  }
}

function displayName(firstName: string, lastName: string): string {
  return [firstName, lastName].map((part) => part.trim()).filter(Boolean).join(" ");
}

export async function findCurrentEmployee(
  tx: DbTransaction,
  subject: VerifiedClerkSubject,
): Promise<CurrentEmployee | null> {
  const [employee] = await tx
    .select({
      id: employees.id,
      clerkUserId: employees.clerkUserId,
      employeeNumber: employees.employeeNumber,
      firstName: employees.firstName,
      lastName: employees.lastName,
      status: employees.status,
    })
    .from(employees)
    .where(eq(employees.clerkUserId, subject.sub))
    .limit(1);

  if (!employee || employee.status !== "active") {
    return null;
  }

  await tx.execute(
    sql`select set_config('request.dhoip.employee_id', ${employee.id}, true)`,
  );

  const roleRows = await tx
    .select({ key: roles.key })
    .from(employeeRoles)
    .innerJoin(roles, eq(employeeRoles.roleId, roles.id))
    .where(
      and(
        eq(employeeRoles.employeeId, employee.id),
        isNull(employeeRoles.revokedAt),
        eq(roles.active, true),
      ),
    );

  const permissionRows = await tx
    .select({ key: permissions.key })
    .from(employeeRoles)
    .innerJoin(roles, eq(employeeRoles.roleId, roles.id))
    .innerJoin(rolePermissions, eq(employeeRoles.roleId, rolePermissions.roleId))
    .innerJoin(permissions, eq(rolePermissions.permissionKey, permissions.key))
    .where(
      and(
        eq(employeeRoles.employeeId, employee.id),
        isNull(employeeRoles.revokedAt),
        eq(roles.active, true),
      ),
    );

  const departmentRows = await tx
    .select({
      id: departments.id,
      name: departments.name,
      active: departments.active,
    })
    .from(employeeDepartments)
    .innerJoin(
      departments,
      eq(employeeDepartments.departmentId, departments.id),
    )
    .where(
      and(
        eq(employeeDepartments.employeeId, employee.id),
        isNull(employeeDepartments.revokedAt),
      ),
    );

  return {
    id: employee.id,
    clerkUserId: employee.clerkUserId,
    employeeNumber: employee.employeeNumber,
    displayName: displayName(employee.firstName, employee.lastName),
    status: "active",
    roleKeys: [...new Set(roleRows.map((row) => row.key))].sort(),
    permissionKeys: [
      ...new Set(permissionRows.map((row) => row.key)),
    ].sort(),
    departmentIds: departmentRows.map((row) => row.id),
    departmentNames: departmentRows.map((row) => row.name),
    activeDepartmentIds: departmentRows
      .filter((row) => row.active)
      .map((row) => row.id),
  };
}

export async function getCurrentEmployee(): Promise<CurrentEmployee | null> {
  const subject = await getVerifiedClerkSubject();
  return withAuthenticatedTransaction(subject, (tx) =>
    findCurrentEmployee(tx, subject),
  );
}

export async function requireCurrentEmployee(): Promise<CurrentEmployee> {
  const employee = await getCurrentEmployee();
  if (!employee) {
    throw new StaffAccessDeniedError();
  }
  return employee;
}

export function hasPermission(
  employee: CurrentEmployee,
  permission: string,
): boolean {
  return employee.permissionKeys.includes(permission);
}

export function hasActiveDepartment(employee: CurrentEmployee): boolean {
  return employee.activeDepartmentIds.length > 0;
}

/**
 * Department writes are enforced by RLS against the active-department scope
 * (`request.dhoip.department_ids`). Keep the application check identical so a
 * manager of a deactivated department is denied explicitly instead of issuing
 * an UPDATE that RLS silently filters to zero rows.
 */
export function canManageDepartment(
  employee: CurrentEmployee,
  departmentId: string,
): boolean {
  return (
    hasPermission(employee, PERMISSIONS.departmentAdminAll) ||
    hasPermission(employee, PERMISSIONS.systemAdmin) ||
    (hasPermission(employee, PERMISSIONS.departmentManage) &&
      employee.activeDepartmentIds.includes(departmentId))
  );
}

export function requireActiveDepartment(employee: CurrentEmployee): void {
  if (!hasActiveDepartment(employee)) {
    throw new StaffPermissionDeniedError("department.scope");
  }
}

export function requirePermission(
  employee: CurrentEmployee,
  permission: string,
): void {
  if (!hasPermission(employee, permission)) {
    throw new StaffPermissionDeniedError(permission);
  }
}

export async function setEmployeeScope(
  tx: DbTransaction,
  employee: CurrentEmployee,
): Promise<void> {
  const manageAll =
    hasPermission(employee, "department.admin.all") ||
    hasPermission(employee, "system.admin");
  const manageDepartments =
    manageAll || hasPermission(employee, "department.manage");
  const createDepartments =
    hasPermission(employee, "department.create") ||
    hasPermission(employee, "system.admin");
  const manageEmployees =
    hasPermission(employee, "employee.manage") ||
    hasPermission(employee, "system.admin");
  const manageRoles =
    hasPermission(employee, "role.manage") ||
    hasPermission(employee, "system.admin");

  await tx.execute(
    sql`select set_config('request.dhoip.employee_id', ${employee.id}, true)`,
  );
  await tx.execute(
    sql`select set_config('request.dhoip.department_ids', ${employee.activeDepartmentIds.join(",")}, true)`,
  );
  await tx.execute(
    sql`select set_config('request.dhoip.manage_all_departments', ${manageAll ? "true" : "false"}, true)`,
  );
  await tx.execute(
    sql`select set_config('request.dhoip.manage_departments', ${manageDepartments ? "true" : "false"}, true)`,
  );
  await tx.execute(
    sql`select set_config('request.dhoip.create_departments', ${createDepartments ? "true" : "false"}, true)`,
  );
  await tx.execute(
    sql`select set_config('request.dhoip.manage_employees', ${manageEmployees ? "true" : "false"}, true)`,
  );
  await tx.execute(
    sql`select set_config('request.dhoip.manage_roles', ${manageRoles ? "true" : "false"}, true)`,
  );
}

export async function withCurrentEmployee<T>(
  operation: (tx: DbTransaction, employee: CurrentEmployee) => Promise<T>,
): Promise<T> {
  const subject = await getVerifiedClerkSubject();
  return withAuthenticatedTransaction(subject, async (tx) => {
    const employee = await findCurrentEmployee(tx, subject);
    if (!employee) {
      throw new StaffAccessDeniedError();
    }
    await setEmployeeScope(tx, employee);
    return operation(tx, employee);
  });
}
