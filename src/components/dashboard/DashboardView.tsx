import Link from "next/link";
import { getWorkspaceContext } from "@/lib/workspace-context";
import type { DashboardSummary } from "@/modules/operations/server/dashboard";
import { StatCard } from "./StatCard";
import styles from "./DashboardView.module.css";

function metricValue(value: number | null): string {
  return value === null ? "Restricted" : String(value);
}

export function DashboardView({ summary }: Readonly<{ summary: DashboardSummary }>) {
  const context = getWorkspaceContext("/");

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>{context.breadcrumb}</p>
          <h1 className={styles.title}>{context.title}</h1>
          <p className={styles.description}>
            Welcome, {summary.displayName}. These counts come from the hospital
            database and are scoped to your active employee permissions.
          </p>
        </div>
        <div className={styles.headerMeta}>
          <span>V1.0</span>
          <span>{summary.roleKeys.length > 0 ? summary.roleKeys.join(" / ") : "No active roles"}</span>
        </div>
      </header>

      <div className={styles.notice} role="note">
        <strong>Live operational data</strong>
        <span>
          No demonstration records are shown. If a count is restricted, your
          role does not currently include that permission.
        </span>
      </div>

      <section aria-labelledby="summary-heading">
        <h2 id="summary-heading" className="sr-only">
          Operational summary
        </h2>
        <div className={styles.stats}>
          <StatCard
            label="Patient records"
            value={metricValue(summary.patientCount)}
            detail="Visible to patient read permissions"
            tone="teal"
          />
          <StatCard
            label="My open encounters"
            value={metricValue(summary.openEncounterCount)}
            detail="Assigned to your clinician account"
            tone="slate"
          />
          <StatCard
            label="Departments"
            value={metricValue(summary.departmentCount)}
            detail="Within your administration scope"
            tone="amber"
          />
          <StatCard
            label="Active roles"
            value={String(summary.roleKeys.length)}
            detail={summary.roleKeys.join(", ") || "No role assigned"}
            tone="crimson"
          />
        </div>
      </section>

      <section className={styles.mainGrid} aria-labelledby="workspaces-heading">
        <div>
          <h2 id="workspaces-heading" className={styles.sectionTitle}>
            Workspaces
          </h2>
          <div className={styles.workspaceGrid}>
            {summary.canViewRegistry ? (
              <Link className={styles.workspaceCard} href="/patients">
                <span className={styles.workspaceCardTitle}>Patient Registry</span>
                <span className={styles.workspaceCardText}>
                  Search and register patients, review duplicate candidates, and
                  open longitudinal records.
                </span>
                <span className={styles.workspaceCardAction}>Open Registry</span>
              </Link>
            ) : null}
            {summary.canViewDoctor ? (
              <Link className={styles.workspaceCard} href="/doctor">
                <span className={styles.workspaceCardTitle}>Doctor Consultation</span>
                <span className={styles.workspaceCardText}>
                  Find a patient, start an encounter, save a draft, and finalize
                  clinical documentation.
                </span>
                <span className={styles.workspaceCardAction}>Open Doctor workspace</span>
              </Link>
            ) : null}
            {summary.canViewDepartments ? (
              <Link className={styles.workspaceCard} href="/departments">
                <span className={styles.workspaceCardTitle}>Department Administration</span>
                <span className={styles.workspaceCardText}>
                  View authorized departments, staff rosters, and department-level
                  configuration.
                </span>
                <span className={styles.workspaceCardAction}>Open Departments</span>
              </Link>
            ) : null}
            {summary.canViewStaff ? (
              <Link className={styles.workspaceCard} href="/staff">
                <span className={styles.workspaceCardTitle}>Staff Provisioning</span>
                <span className={styles.workspaceCardText}>
                  Link verified Clerk identities, assign roles and departments,
                  and manage employee access.
                </span>
                <span className={styles.workspaceCardAction}>Open Staff workspace</span>
              </Link>
            ) : null}
          </div>
        </div>

        <div>
          <h2 className={styles.sectionTitle}>Access context</h2>
          <div className={styles.notice}>
            <strong>Server-enforced permissions</strong>
            <span>
              Every protected read and mutation is checked against your active
              employee, roles, permissions, and department scope.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
