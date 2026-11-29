"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { updatePatientAction } from "@/modules/patient-registry/server/actions";
import type { PatientProfile } from "@/modules/patient-registry/domain/types";
import { NIGERIAN_STATES } from "@/modules/patient-registry/domain/nigeria";
import styles from "./Patients.module.css";

type FormState = {
  primaryPhone: string;
  secondaryPhone: string;
  email: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  nextOfKinFullName: string;
  nextOfKinRelationship: string;
  nextOfKinPhone: string;
};

export function PatientUpdateForm({ patient }: Readonly<{ patient: PatientProfile }>) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    primaryPhone: patient.contact.primaryPhone,
    secondaryPhone: patient.contact.secondaryPhone,
    email: patient.contact.email,
    addressLine1: patient.address.line1,
    addressLine2: patient.address.line2,
    city: patient.address.city,
    state: patient.address.state,
    postalCode: patient.address.postalCode,
    nextOfKinFullName: patient.nextOfKin.fullName,
    nextOfKinRelationship: patient.nextOfKin.relationship,
    nextOfKinPhone: patient.nextOfKin.phone,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    setMessage(null);
    startTransition(async () => {
      const result = await updatePatientAction(patient.id, form);
      if (result.status === "ok") {
        router.push(`/patients/${patient.id}`);
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      setMessage(
        result.status === "denied"
          ? result.message
          : "The patient record could not be updated.",
      );
    });
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {Object.keys(errors).length > 0 ? (
        <div className={styles.errorSummary} role="alert">
          <p className={styles.errorSummaryTitle}>Check the patient details</p>
          <ul>
            {Object.entries(errors).map(([key, value]) => (
              <li key={key}>{value}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {message ? <p className={styles.error}>{message}</p> : null}

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Contact</legend>
        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="update-primaryPhone">
              Primary phone
            </label>
            <input id="update-primaryPhone" className={styles.input} value={form.primaryPhone} onChange={(event) => update("primaryPhone", event.target.value)} required />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="update-secondaryPhone">
              Secondary phone
            </label>
            <input id="update-secondaryPhone" className={styles.input} value={form.secondaryPhone} onChange={(event) => update("secondaryPhone", event.target.value)} />
          </div>
          <div className={`${styles.field} ${styles.full}`}>
            <label className={styles.label} htmlFor="update-email">
              Email
            </label>
            <input id="update-email" className={styles.input} type="email" value={form.email} onChange={(event) => update("email", event.target.value)} />
          </div>
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Address</legend>
        <div className={styles.fieldGrid}>
          <div className={`${styles.field} ${styles.full}`}>
            <label className={styles.label} htmlFor="update-addressLine1">
              Address line 1
            </label>
            <input id="update-addressLine1" className={styles.input} value={form.addressLine1} onChange={(event) => update("addressLine1", event.target.value)} required />
          </div>
          <div className={`${styles.field} ${styles.full}`}>
            <label className={styles.label} htmlFor="update-addressLine2">
              Address line 2
            </label>
            <input id="update-addressLine2" className={styles.input} value={form.addressLine2} onChange={(event) => update("addressLine2", event.target.value)} />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="update-city">
              City or town
            </label>
            <input id="update-city" className={styles.input} value={form.city} onChange={(event) => update("city", event.target.value)} required />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="update-state">
              State or FCT
            </label>
            <select id="update-state" className={styles.select} value={form.state} onChange={(event) => update("state", event.target.value)} required>
              <option value="">Select state or FCT</option>
              {NIGERIAN_STATES.map((state) => (
                <option key={state} value={state}>{state}</option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="update-postalCode">
              Postal code
            </label>
            <input id="update-postalCode" className={styles.input} value={form.postalCode} onChange={(event) => update("postalCode", event.target.value)} />
          </div>
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Next of kin</legend>
        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="update-nextOfKinFullName">
              Full name
            </label>
            <input id="update-nextOfKinFullName" className={styles.input} value={form.nextOfKinFullName} onChange={(event) => update("nextOfKinFullName", event.target.value)} required />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="update-nextOfKinRelationship">
              Relationship
            </label>
            <input id="update-nextOfKinRelationship" className={styles.input} value={form.nextOfKinRelationship} onChange={(event) => update("nextOfKinRelationship", event.target.value)} required />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="update-nextOfKinPhone">
              Phone
            </label>
            <input id="update-nextOfKinPhone" className={styles.input} value={form.nextOfKinPhone} onChange={(event) => update("nextOfKinPhone", event.target.value)} required />
          </div>
        </div>
      </fieldset>

      <div className={styles.actions}>
        <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={pending}>
          {pending ? "Saving..." : "Save patient details"}
        </button>
        <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={() => router.push(`/patients/${patient.id}`)} disabled={pending}>
          Cancel
        </button>
      </div>
    </form>
  );
}
