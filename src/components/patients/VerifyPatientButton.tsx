"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { verifyPatientIdentityAction } from "@/modules/patient-registry/server/actions";
import styles from "./Patients.module.css";

export function VerifyPatientButton({ patientId }: Readonly<{ patientId: string }>) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className={styles.stack}>
      {message ? <p className={styles.error}>{message}</p> : null}
      <button
        type="button"
        className={`${styles.button} ${styles.primary}`}
        disabled={pending}
        onClick={() => {
          setMessage(null);
          startTransition(async () => {
            const result = await verifyPatientIdentityAction(patientId);
            if (result.status === "ok") {
              router.refresh();
              return;
            }
            if (result.status === "denied") {
              setMessage(result.message);
              return;
            }
            if (result.status === "invalid") {
              setMessage(Object.values(result.errors).join(" "));
              return;
            }
            setMessage("The patient could not be verified.");
          });
        }}
      >
        {pending ? "Verifying..." : "Verify registration"}
      </button>
    </div>
  );
}
