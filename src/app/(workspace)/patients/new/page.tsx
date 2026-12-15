import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PatientRegistration } from "@/components/patients/PatientRegistration";

import styles from "@/components/patients/Patients.module.css";
import { PERMISSIONS } from "@/server/auth/permissions";
import { getCurrentEmployee, hasPermission } from "@/server/auth/staff";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Register patient",
};

export default async function RegisterPatientPage() {
  const employee = await getCurrentEmployee();
  if (
    !employee ||
    !hasPermission(employee, PERMISSIONS.patientRegister) ||
    employee.activeDepartmentIds.length === 0
  ) {
    redirect("/access-denied");
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>Registry / Registration</p>
          <h1 className={styles.title}>Register patient</h1>
          <p className={styles.description}>
            Search first, review possible duplicates, then record the approved
            identity, contact and next-of-kin details. The hospital ID is
            allocated by the database only after a successful registration.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link
            className={`${styles.button} ${styles.secondary}`}
            href="/patients"
          >
            Back to patient search
          </Link>
        </div>
      </header>

      <PatientRegistration />
    </div>
  );
}
