import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PatientDirectory } from "@/components/patients/PatientDirectory";

import styles from "@/components/patients/Patients.module.css";
import { PERMISSIONS } from "@/server/auth/permissions";
import { getCurrentEmployee, hasPermission } from "@/server/auth/staff";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Patient search",
};

export default async function PatientsPage() {
  const employee = await getCurrentEmployee();
  if (
    !employee ||
    !(
      hasPermission(employee, PERMISSIONS.patientSearch) ||
      hasPermission(employee, PERMISSIONS.patientRead)
    ) ||
    employee.activeDepartmentIds.length === 0
  ) {
    redirect("/access-denied");
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>Registry</p>
          <h1 className={styles.title}>Patient search</h1>
          <p className={styles.description}>
            Search the live patient registry before registering a new patient.
            Search by hospital ID, name in any order, phone, or exact date of
            birth. Results come from the hospital database and are scoped to
            your employee permissions.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link
            className={`${styles.button} ${styles.secondary}`}
            href="/patients/new"
          >
            Register patient
          </Link>
        </div>
      </header>

      <PatientDirectory />
    </div>
  );
}
