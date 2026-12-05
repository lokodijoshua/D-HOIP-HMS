import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DoctorWorkspace } from "@/components/clinical/DoctorWorkspace";
import css from "@/components/clinical/Clinical.module.css";
import { PatientProfileView } from "@/components/patients/PatientProfileView";
import { isUuid } from "@/modules/patient-registry/domain/normalization";
import { getClinicalWorkspace } from "@/modules/clinical/server/service";
import {
  StaffAccessDeniedError,
  StaffPermissionDeniedError,
} from "@/server/auth/staff";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Clinical workspace" };

export default async function DoctorPatientPage({
  params,
}: Readonly<{ params: Promise<{ patientId: string }> }>) {
  const { patientId } = await params;
  if (!isUuid(patientId)) {
    notFound();
  }

  let workspace;
  try {
    workspace = await getClinicalWorkspace(patientId);
  } catch (error) {
    if (
      error instanceof StaffPermissionDeniedError ||
      error instanceof StaffAccessDeniedError
    ) {
      redirect("/access-denied");
    }
    throw error;
  }
  if (!workspace) {
    notFound();
  }

  return (
    <div className={css.page}>
      <header className={css.header}>
        <div>
          <p className={css.eyebrow}>Clinical / Patient workspace</p>
          <h1 className={css.title}>
            {workspace.patient.identity.familyName},{" "}
            {workspace.patient.identity.givenName}
          </h1>
          <p className={css.description}>
            Review the longitudinal record and document the current consultation.
          </p>
        </div>
        <div className={css.actions}>
          <Link className={`${css.button} ${css.secondary}`} href="/doctor">
            Back to patient search
          </Link>
          <Link
            className={`${css.button} ${css.secondary}`}
            href={`/patients/${workspace.patient.id}`}
          >
            Registry record
          </Link>
        </div>
      </header>

      <PatientProfileView
        patient={workspace.patient}
        encounters={workspace.encounters}
      />
      <DoctorWorkspace workspace={workspace} />
    </div>
  );
}
