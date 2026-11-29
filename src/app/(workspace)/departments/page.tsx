import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CreateDepartmentForm } from "@/components/departments/DepartmentForms";
import styles from "@/components/departments/Departments.module.css";
import { listDepartments } from "@/modules/departments/server/service";
import { PERMISSIONS } from "@/server/auth/permissions";
import {
  hasPermission,
  getCurrentEmployee,
  StaffPermissionDeniedError,
} from "@/server/auth/staff";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Departments" };

export default async function DepartmentsPage() {
  const employee = await getCurrentEmployee();
  if (!employee) {
    redirect("/access-denied");
  }

  let departments;
  try {
    departments = await listDepartments();
  } catch (error) {
    if (error instanceof StaffPermissionDeniedError) {
      redirect("/access-denied");
    }
    throw error;
  }

  const canCreate =
    hasPermission(employee, PERMISSIONS.departmentCreate) ||
    hasPermission(employee, PERMISSIONS.systemAdmin);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Administration</p>
          <h1 className={styles.title}>Departments</h1>
          <p className={styles.description}>
            Configure the hospital&apos;s organizational units. Department
            administrators see only their assigned departments. Deactivation
            preserves historical records and staff assignments.
          </p>
        </div>
      </header>

      {departments.length === 0 ? (
        <p className={styles.empty}>
          No departments are available to your account. A system administrator
          must create or assign a department.
        </p>
      ) : (
        <div className={styles.grid}>
          {departments.map((department) => (
            <article className={styles.card} key={department.id}>
              <div className={styles.cardHeader}>
                <div>
                  <span className={styles.code}>{department.code}</span>
                  <h2 className={styles.cardTitle}>{department.name}</h2>
                </div>
                <span
                  className={`${styles.badge} ${
                    department.active ? styles.badgeActive : styles.badgeInactive
                  }`}
                >
                  {department.active ? "Active" : "Inactive"}
                </span>
              </div>
              <p className={styles.cardText}>
                {department.description || "No description recorded."}
              </p>
              <div className={styles.cardFooter}>
                <span className={styles.cardText}>
                  {employee.departmentIds.includes(department.id)
                    ? "Assigned to you"
                    : "Hospital configuration"}
                </span>
                <Link
                  className={`${styles.button} ${styles.secondary}`}
                  href={`/departments/${department.id}`}
                >
                  Open department
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {canCreate ? (
        <section className={styles.panel} aria-labelledby="create-department">
          <CreateDepartmentForm />
        </section>
      ) : null}
    </div>
  );
}
