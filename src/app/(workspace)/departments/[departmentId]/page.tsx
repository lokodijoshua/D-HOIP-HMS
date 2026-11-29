import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DepartmentSettingsForm } from "@/components/departments/DepartmentForms";
import styles from "@/components/departments/Departments.module.css";
import { parseDepartmentId } from "@/modules/departments/domain/validation";
import { getDepartmentDetail } from "@/modules/departments/server/service";
import { PERMISSIONS } from "@/server/auth/permissions";
import {
  getCurrentEmployee,
  hasPermission,
  StaffPermissionDeniedError,
} from "@/server/auth/staff";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Department" };

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

export default async function DepartmentDetailPage({
  params,
}: Readonly<{ params: Promise<{ departmentId: string }> }>) {
  const { departmentId: rawId } = await params;
  const departmentId = parseDepartmentId(rawId);
  if (!departmentId) {
    notFound();
  }

  const employee = await getCurrentEmployee();
  if (!employee) {
    redirect("/access-denied");
  }

  let department;
  try {
    department = await getDepartmentDetail(departmentId);
  } catch (error) {
    if (error instanceof StaffPermissionDeniedError) {
      redirect("/access-denied");
    }
    throw error;
  }
  if (!department) {
    notFound();
  }

  const canManageAll =
    hasPermission(employee, PERMISSIONS.departmentAdminAll) ||
    hasPermission(employee, PERMISSIONS.systemAdmin);
  const canManage =
    canManageAll ||
    (hasPermission(employee, PERMISSIONS.departmentManage) &&
      employee.departmentIds.includes(department.id));

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Administration / Department</p>
          <h1 className={styles.title}>{department.name}</h1>
          <p className={styles.description}>
            {department.description || "No description recorded."}
          </p>
        </div>
        <div className={styles.actions}>
          <Link className={`${styles.button} ${styles.secondary}`} href="/departments">
            Back to departments
          </Link>
        </div>
      </header>

      <section className={styles.panel} aria-labelledby="department-overview">
        <div className={styles.panelHeader}>
          <div>
            <h2 id="department-overview" className={styles.panelTitle}>
              Department record
            </h2>
            <p className={styles.panelText}>
              Stable identifier and operational status. Deactivation is the
              supported lifecycle action; departments are never deleted.
            </p>
          </div>
          <span
            className={`${styles.badge} ${
              department.active ? styles.badgeActive : styles.badgeInactive
            }`}
          >
            {department.active ? "Active" : "Inactive"}
          </span>
        </div>
        <dl className={styles.meta}>
          <div className={styles.metaItem}>
            <dt className={styles.metaTerm}>Code</dt>
            <dd className={styles.metaValue}>
              <span className={styles.code}>{department.code}</span>
            </dd>
          </div>
          <div className={styles.metaItem}>
            <dt className={styles.metaTerm}>Created</dt>
            <dd className={styles.metaValue}>{formatDateTime(department.createdAt)}</dd>
          </div>
          <div className={styles.metaItem}>
            <dt className={styles.metaTerm}>Updated</dt>
            <dd className={styles.metaValue}>{formatDateTime(department.updatedAt)}</dd>
          </div>
        </dl>
      </section>

      {canManage ? (
        <section className={styles.panel} aria-labelledby="department-settings">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="department-settings" className={styles.panelTitle}>
                Department settings
              </h2>
              <p className={styles.panelText}>
                You can edit only departments within your authorized scope.
              </p>
            </div>
          </div>
          <DepartmentSettingsForm department={department} />
        </section>
      ) : null}

      <section className={styles.panel} aria-labelledby="department-roster">
        <div className={styles.panelHeader}>
          <div>
            <h2 id="department-roster" className={styles.panelTitle}>
              Staff roster
            </h2>
            <p className={styles.panelText}>
              Staff provisioning and role assignment remain a system
              administration responsibility. This view is read-only.
            </p>
          </div>
        </div>
        {department.roster.length === 0 ? (
          <p className={styles.empty}>
            No active staff assignments are visible for this department.
          </p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Employee</th>
                  <th scope="col">Employee number</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {department.roster.map((member) => (
                  <tr key={member.id}>
                    <td>{member.displayName}</td>
                    <td>{member.employeeNumber ?? "Not assigned"}</td>
                    <td>{member.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="department-audit">
        <div className={styles.panelHeader}>
          <div>
            <h2 id="department-audit" className={styles.panelTitle}>
              Department activity
            </h2>
            <p className={styles.panelText}>
              Append-only audit records for department configuration.
            </p>
          </div>
        </div>
        {department.auditEvents.length === 0 ? (
          <p className={styles.empty}>No department activity recorded.</p>
        ) : (
          <ul className={styles.auditList}>
            {department.auditEvents.map((event) => (
              <li key={event.id} className={styles.auditItem}>
                <p className={styles.auditAction}>{event.action}</p>
                <p className={styles.auditMeta}>
                  {formatDateTime(event.at)} | {event.actorName}
                </p>
                <p className={styles.cardText}>{event.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
