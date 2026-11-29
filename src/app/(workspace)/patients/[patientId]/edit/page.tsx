import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PatientUpdateForm } from "@/components/patients/PatientUpdateForm";
import styles from "@/components/patients/Patients.module.css";
import { isUuid } from "@/modules/patient-registry/domain/normalization";
import { getPatientRegistryAccess } from "@/modules/patient-registry/server/access";
import { PERMISSIONS } from "@/server/auth/permissions";
import { StaffPermissionDeniedError } from "@/server/auth/staff";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Update patient" };

export default async function EditPatientPage({
  params,
}: Readonly<{ params: Promise<{ patientId: string }> }>) {
  const { patientId } = await params;
  if (!isUuid(patientId)) {
    notFound();
  }

  let access;
  try {
    access = await getPatientRegistryAccess(PERMISSIONS.patientUpdate);
  } catch (error) {
    if (error instanceof StaffPermissionDeniedError) {
      redirect("/access-denied");
    }
    throw error;
  }

  const patient = await access.service.getProfile(patientId);
  if (!patient) {
    notFound();
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>Registry / Patient record</p>
          <h1 className={styles.title}>Update patient details</h1>
          <p className={styles.description}>
            Maintain contact, address and next-of-kin information. Identity and
            clinical authorship are not changed by this form.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link className={`${styles.button} ${styles.secondary}`} href={`/patients/${patient.id}`}>
            Back to patient record
          </Link>
        </div>
      </header>
      <section className={styles.panel}>
        <div className={styles.panelBody}>
          <PatientUpdateForm patient={patient} />
        </div>
      </section>
    </div>
  );
}
