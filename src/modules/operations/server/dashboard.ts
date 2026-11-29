import { and, count, eq, inArray } from "drizzle-orm";
import { departments } from "@/server/db/schema/staff";
import { encounters } from "@/server/db/schema/clinical";
import { patients } from "@/server/db/schema/patient-registry";
import { hasPermission, withCurrentEmployee } from "@/server/auth/staff";
import { PERMISSIONS } from "@/server/auth/permissions";

export type DashboardSummary = {
  displayName: string;
  roleKeys: string[];
  patientCount: number | null;
  openEncounterCount: number | null;
  departmentCount: number | null;
  canViewRegistry: boolean;
  canViewDoctor: boolean;
  canViewDepartments: boolean;
  canViewStaff: boolean;
};

export async function getDashboardSummary(): Promise<DashboardSummary> {
  return withCurrentEmployee(async (tx, employee) => {
    const canReadPatients = hasPermission(employee, PERMISSIONS.patientRead);
    const canReadEncounters =
      hasPermission(employee, PERMISSIONS.encounterRead) ||
      hasPermission(employee, PERMISSIONS.encounterCreate) ||
      hasPermission(employee, PERMISSIONS.encounterReadAll);
    const canViewDepartments =
      hasPermission(employee, PERMISSIONS.departmentManage) ||
      hasPermission(employee, PERMISSIONS.departmentCreate) ||
      hasPermission(employee, PERMISSIONS.departmentAdminAll) ||
      hasPermission(employee, PERMISSIONS.systemAdmin);

    const patientCount = canReadPatients
      ? Number((await tx.select({ value: count() }).from(patients))[0]?.value ?? 0)
      : null;

    const openEncounterCount = canReadEncounters
      ? Number(
          (
            await tx
              .select({ value: count() })
              .from(encounters)
              .where(
                and(
                  eq(encounters.clinicianId, employee.id),
                  eq(encounters.status, "open"),
                ),
              )
          )[0]?.value ?? 0,
        )
      : null;

    let departmentCount: number | null = null;
    if (canViewDepartments) {
      const manageAll =
        hasPermission(employee, PERMISSIONS.departmentAdminAll) ||
        hasPermission(employee, PERMISSIONS.systemAdmin);
      const rows = manageAll || hasPermission(employee, PERMISSIONS.departmentCreate)
        ? await tx.select({ value: count() }).from(departments)
        : await tx
            .select({ value: count() })
            .from(departments)
            .where(
              employee.departmentIds.length > 0
                ? inArray(departments.id, employee.departmentIds)
                : eq(departments.id, "00000000-0000-0000-0000-000000000000"),
            );
      departmentCount = Number(rows[0]?.value ?? 0);
    }

    return {
      displayName: employee.displayName,
      roleKeys: employee.roleKeys,
      patientCount,
      openEncounterCount,
      departmentCount,
      canViewRegistry:
        hasPermission(employee, PERMISSIONS.patientRead) ||
        hasPermission(employee, PERMISSIONS.patientSearch),
      canViewDoctor: canReadEncounters,
      canViewDepartments,
      canViewStaff: hasPermission(employee, PERMISSIONS.employeeManage),
    };
  });
}
