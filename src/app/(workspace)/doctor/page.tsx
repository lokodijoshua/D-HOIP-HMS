import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PatientDirectory } from "@/components/patients/PatientDirectory";
import styles from "@/components/clinical/Clinical.module.css";
import { PERMISSIONS } from "@/server/auth/permissions";
import {
  getCurrentEmployee,
  hasPermission,
} from "@/server/auth/staff";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Doctor workspace" };

export default async function DoctorPage() {
  const employee = await getCurrentEmployee();
  if (!employee) {
    redirect("/access-denied");
  }
  const canRead =
    hasPermission(employee, PERMISSIONS.encounterRead) ||
    hasPermission(employee, PERMISSIONS.encounterCreate) ||
    hasPermission(employee, PERMISSIONS.encounterReadAll);
  const hasClinicalDepartment =
    employee.roleKeys.includes("system_admin") ||
    employee.activeDepartmentIds.length > 0;
  if (!canRead || !hasClinicalDepartment) {
    redirect("/access-denied");
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Clinical</p>
          <h1 className={styles.title}>Doctor workspace</h1>
          <p className={styles.description}>
            Search the patient registry, review longitudinal encounters, and
            document a consultation. Drafts remain editable by the responsible
            doctor; finalized notes are protected and corrected by addendum.
          </p>
        </div>
      </header>

      <PatientDirectory
        recordBasePath="/doctor/patients"
        heading="Find a patient"
        allowRegistration={false}
      />
    </div>
  );
}
