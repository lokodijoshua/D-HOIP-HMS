import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PatientProfileView } from "@/components/patients/PatientProfileView";
import { VerifyPatientButton } from "@/components/patients/VerifyPatientButton";

import styles from "@/components/patients/Patients.module.css";
import { isUuid } from "@/modules/patient-registry/domain/normalization";

import { getPatientRegistryAccess } from "@/modules/patient-registry/server/access";
import { listPatientEncounters } from "@/modules/clinical/server/service";
import { hasPermission, StaffPermissionDeniedError } from "@/server/auth/staff";
import { PERMISSIONS } from "@/server/auth/permissions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Patient record",
};

export default async function PatientRecordPage({
  params,
}: Readonly<{
  params: Promise<{ patientId: string }>;
}>) {
  const { patientId } = await params;
  if (!isUuid(patientId)) {
    notFound();
  }

  const access = await getPatientRegistryAccess(PERMISSIONS.patientRead).catch(
    (error) => {
      if (error instanceof StaffPermissionDeniedError) {
        notFound();
      }
      throw error;
    },
  );

  const patient = await access.service.getProfile(patientId);
  if (!patient) {
    notFound();
  }

  const encounters = await listPatientEncounters(patientId).catch(() => []);
  const canUpdate = hasPermission(access.employee, PERMISSIONS.patientUpdate);

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>Registry / Patient record</p>
          <h1 className={styles.title}>Patient record</h1>
          <p className={styles.description}>
            The canonical patient identity, registration provenance and
            authorized encounter history. Clinical documentation remains in the
            Doctor workspace.
          </p>
        </div>
        <div className={styles.headerActions}>
          {patient.identityStatus === "pending" && canUpdate ? (
            <VerifyPatientButton patientId={patient.id} />
          ) : null}
          {canUpdate ? (
            <Link
              className={`${styles.button} ${styles.primary}`}
              href={`/patients/${patient.id}/edit`}
            >
              Update details
            </Link>
          ) : null}
          <Link
            className={`${styles.button} ${styles.secondary}`}
            href="/patients"
          >
            Back to patient search
          </Link>
        </div>
      </header>

      <PatientProfileView patient={patient} encounters={encounters} />
    </div>
  );
}
