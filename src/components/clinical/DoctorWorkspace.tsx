"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import {
  addConsultationAddendumAction,
  closeEncounterAction,
  finalizeConsultationAction,
  saveConsultationAction,
  startEncounterAction,
} from "@/modules/clinical/server/actions";
import type {
  ClinicalWorkspace,
  ConsultationRecord,
  SaveConsultationInput,
} from "@/modules/clinical/domain/types";
import type { VitalSigns } from "@/server/db/schema/clinical";
import styles from "./Clinical.module.css";

type ConsultationFormState = {
  presentingComplaint: string;
  historyOfPresentingIllness: string;
  medicalHistory: string;
  surgicalHistory: string;
  allergies: string;
  examination: string;
  assessment: string;
  diagnosis: string;
  treatmentPlan: string;
  followUpInstructions: string;
  vitalSigns: VitalSigns;
};

const EMPTY_FORM: ConsultationFormState = {
  presentingComplaint: "",
  historyOfPresentingIllness: "",
  medicalHistory: "",
  surgicalHistory: "",
  allergies: "",
  examination: "",
  assessment: "",
  diagnosis: "",
  treatmentPlan: "",
  followUpInstructions: "",
  vitalSigns: {},
};

function formFromConsultation(consultation: ConsultationRecord | null): ConsultationFormState {
  if (!consultation) {
    return EMPTY_FORM;
  }
  return {
    presentingComplaint: consultation.presentingComplaint,
    historyOfPresentingIllness: consultation.historyOfPresentingIllness,
    medicalHistory: consultation.medicalHistory,
    surgicalHistory: consultation.surgicalHistory,
    allergies: consultation.allergies,
    examination: consultation.examination,
    assessment: consultation.assessment,
    diagnosis: consultation.diagnosis,
    treatmentPlan: consultation.treatmentPlan,
    followUpInstructions: consultation.followUpInstructions,
    vitalSigns: consultation.vitalSigns ?? {},
  };
}

function ErrorText({
  errors,
  field,
}: Readonly<{ errors: Record<string, string>; field: string }>) {
  return errors[field] ? (
    <p className={styles.error} role="alert">
      {errors[field]}
    </p>
  ) : null;
}

function ReadonlyConsultation({
  consultation,
}: Readonly<{ consultation: ConsultationRecord }>) {
  return (
    <div className={styles.readonly}>
      <dl className={styles.readonlyGrid}>
        {[
          ["Presenting complaint", consultation.presentingComplaint],
          ["History of presenting illness", consultation.historyOfPresentingIllness],
          ["Medical history", consultation.medicalHistory],
          ["Surgical history", consultation.surgicalHistory],
          ["Allergies", consultation.allergies],
          ["Vital signs", Object.entries(consultation.vitalSigns ?? {}).map(([key, value]) => `${key}: ${value}`).join("; ")],
          ["Examination", consultation.examination],
          ["Assessment", consultation.assessment],
          ["Diagnosis", consultation.diagnosis],
          ["Treatment plan", consultation.treatmentPlan],
          ["Follow-up instructions", consultation.followUpInstructions],
        ].map(([term, value]) => (
          <div className={styles.readonlyItem} key={term}>
            <dt className={styles.readonlyTerm}>{term}</dt>
            <dd className={styles.readonlyValue}>{value || "Not recorded"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function EncounterHistory({ workspace }: Readonly<{ workspace: ClinicalWorkspace }>) {
  if (workspace.encounters.length === 0) {
    return <p className={styles.empty}>No encounters recorded for this patient.</p>;
  }

  return (
    <ul className={styles.historyList}>
      {workspace.encounters.map((encounter) => (
        <li className={styles.historyItem} key={encounter.id}>
          <p className={styles.historyTitle}>
            <span>{encounter.departmentName}</span>
            <span className={encounter.status === "open" ? styles.finalBadge : styles.notice}>
              {encounter.status === "open" ? "Open" : "Closed"}
            </span>
          </p>
          <p className={styles.historyMeta}>
            {encounter.encounterType.replace(/_/g, " ")} | {new Intl.DateTimeFormat("en-NG", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Africa/Lagos",
            }).format(new Date(encounter.startedAt))}
            {encounter.closedAt
              ? ` | closed ${new Intl.DateTimeFormat("en-NG", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Africa/Lagos",
                }).format(new Date(encounter.closedAt))}`
              : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}

function StartEncounterPanel({ workspace }: Readonly<{ workspace: ClinicalWorkspace }>) {
  const router = useRouter();
  const [departmentId, setDepartmentId] = useState(workspace.departments[0]?.id ?? "");
  const [encounterType, setEncounterType] = useState("outpatient");
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  if (workspace.departments.length === 0) {
    return (
      <p className={styles.empty}>
        No active departments are available. A department administrator must
        activate a department before an encounter can start.
      </p>
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    setErrors({});
    startTransition(async () => {
      const result = await startEncounterAction({
        patientId: workspace.patient.id,
        departmentId,
        encounterType,
      });
      if (result.status === "ok") {
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      setMessage(result.message);
    });
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="encounter-department">
            Department or service
          </label>
          <select
            id="encounter-department"
            className={styles.select}
            value={departmentId}
            onChange={(event) => setDepartmentId(event.target.value)}
            required
          >
            {workspace.departments.map((department) => (
              <option value={department.id} key={department.id}>
                {department.code} - {department.name}
              </option>
            ))}
          </select>
          <ErrorText errors={errors} field="departmentId" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="encounter-type">
            Encounter type
          </label>
          <select
            id="encounter-type"
            className={styles.select}
            value={encounterType}
            onChange={(event) => setEncounterType(event.target.value)}
          >
            <option value="outpatient">Outpatient</option>
            <option value="follow_up">Follow-up</option>
            <option value="emergency">Emergency</option>
            <option value="inpatient">Inpatient</option>
          </select>
          <ErrorText errors={errors} field="encounterType" />
        </div>
      </div>
      {message ? <p className={styles.error}>{message}</p> : null}
      <div className={styles.actions}>
        <button className={`${styles.button} ${styles.primary}`} disabled={pending}>
          {pending ? "Starting..." : "Start encounter"}
        </button>
      </div>
    </form>
  );
}

function ConsultationEditor({
  workspace,
  consultation,
  onConsultation,
}: Readonly<{
  workspace: ClinicalWorkspace;
  consultation: ConsultationRecord | null;
  onConsultation: (consultation: ConsultationRecord | null) => void;
}>) {
  const router = useRouter();
  const [form, setForm] = useState<ConsultationFormState>(() =>
    formFromConsultation(consultation),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setForm(formFromConsultation(consultation));
  }, [consultation]);

  const encounter = workspace.activeEncounter;
  if (!encounter) {
    return null;
  }

  const update = <K extends keyof ConsultationFormState>(
    key: K,
    value: ConsultationFormState[K],
  ) => setForm((current) => ({ ...current, [key]: value }));

  const updateVital = (key: keyof VitalSigns, value: string) =>
    setForm((current) => ({
      ...current,
      vitalSigns: { ...current.vitalSigns, [key]: value },
    }));

  const save = () => {
    setErrors({});
    setMessage(null);
    setSuccess(null);
    const input: SaveConsultationInput = {
      encounterId: encounter.id,
      ...form,
    };
    startTransition(async () => {
      const result = await saveConsultationAction(input);
      if (result.status === "ok") {
        onConsultation(result.consultation);
        setSuccess("Draft saved.");
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      setMessage(result.message);
    });
  };

  const finalize = () => {
    setErrors({});
    setMessage(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await finalizeConsultationAction({ encounterId: encounter.id });
      if (result.status === "ok") {
        onConsultation(result.consultation);
        setSuccess("Consultation finalized.");
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      setMessage(result.message);
    });
  };

  const finalized = consultation?.status === "final";

  return (
    <div className={styles.form}>
      {message ? <p className={styles.error}>{message}</p> : null}
      {success ? <p className={styles.success}>{success}</p> : null}
      {finalized ? <p className={styles.finalBadge}>Finalized clinical record</p> : null}

      <div className={styles.fieldGrid}>
        <div className={`${styles.field} ${styles.full}`}>
          <label className={styles.label} htmlFor="presentingComplaint">
            Presenting complaint
          </label>
          <textarea
            id="presentingComplaint"
            className={styles.textarea}
            value={form.presentingComplaint}
            onChange={(event) => update("presentingComplaint", event.target.value)}
            disabled={finalized}
            maxLength={5000}
          />
          <ErrorText errors={errors} field="presentingComplaint" />
        </div>
        <div className={`${styles.field} ${styles.full}`}>
          <label className={styles.label} htmlFor="historyOfPresentingIllness">
            History of presenting illness
          </label>
          <textarea
            id="historyOfPresentingIllness"
            className={styles.textarea}
            value={form.historyOfPresentingIllness}
            onChange={(event) =>
              update("historyOfPresentingIllness", event.target.value)
            }
            disabled={finalized}
            maxLength={5000}
          />
          <ErrorText errors={errors} field="historyOfPresentingIllness" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="medicalHistory">
            Relevant medical history
          </label>
          <textarea
            id="medicalHistory"
            className={styles.textarea}
            value={form.medicalHistory}
            onChange={(event) => update("medicalHistory", event.target.value)}
            disabled={finalized}
            maxLength={5000}
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="surgicalHistory">
            Relevant surgical history
          </label>
          <textarea
            id="surgicalHistory"
            className={styles.textarea}
            value={form.surgicalHistory}
            onChange={(event) => update("surgicalHistory", event.target.value)}
            disabled={finalized}
            maxLength={5000}
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="allergies">
            Allergies
          </label>
          <input
            id="allergies"
            className={styles.input}
            value={form.allergies}
            onChange={(event) => update("allergies", event.target.value)}
            disabled={finalized}
            maxLength={2000}
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="examination">
            Clinical examination
          </label>
          <textarea
            id="examination"
            className={styles.textarea}
            value={form.examination}
            onChange={(event) => update("examination", event.target.value)}
            disabled={finalized}
            maxLength={5000}
          />
        </div>
      </div>

      <fieldset className={styles.field}>
        <legend className={styles.label}>Vital signs</legend>
        <div className={styles.vitals}>
          {[
            ["temperatureC", "Temperature (C)"],
            ["systolic", "Systolic BP"],
            ["diastolic", "Diastolic BP"],
            ["pulse", "Pulse"],
            ["respiratoryRate", "Respiratory rate"],
            ["oxygenSaturation", "Oxygen saturation"],
            ["weightKg", "Weight (kg)"],
          ].map(([key, label]) => (
            <div className={styles.field} key={key}>
              <label className={styles.hint} htmlFor={`vital-${key}`}>
                {label}
              </label>
              <input
                id={`vital-${key}`}
                className={styles.input}
                value={form.vitalSigns[key as keyof VitalSigns] ?? ""}
                onChange={(event) =>
                  updateVital(key as keyof VitalSigns, event.target.value)
                }
                disabled={finalized}
                maxLength={40}
              />
              <ErrorText errors={errors} field={`vitalSigns.${key}`} />
            </div>
          ))}
        </div>
      </fieldset>

      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="assessment">
            Assessment
          </label>
          <textarea
            id="assessment"
            className={styles.textarea}
            value={form.assessment}
            onChange={(event) => update("assessment", event.target.value)}
            disabled={finalized}
            maxLength={5000}
          />
          <ErrorText errors={errors} field="assessment" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="diagnosis">
            Diagnosis
          </label>
          <textarea
            id="diagnosis"
            className={styles.textarea}
            value={form.diagnosis}
            onChange={(event) => update("diagnosis", event.target.value)}
            disabled={finalized}
            maxLength={5000}
          />
          <ErrorText errors={errors} field="diagnosis" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="treatmentPlan">
            Treatment plan
          </label>
          <textarea
            id="treatmentPlan"
            className={styles.textarea}
            value={form.treatmentPlan}
            onChange={(event) => update("treatmentPlan", event.target.value)}
            disabled={finalized}
            maxLength={5000}
          />
          <ErrorText errors={errors} field="treatmentPlan" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="followUpInstructions">
            Follow-up instructions
          </label>
          <textarea
            id="followUpInstructions"
            className={styles.textarea}
            value={form.followUpInstructions}
            onChange={(event) => update("followUpInstructions", event.target.value)}
            disabled={finalized}
            maxLength={3000}
          />
        </div>
      </div>

      {!finalized ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.button} ${styles.secondary}`}
            onClick={save}
            disabled={pending}
          >
            {pending ? "Saving..." : "Save draft"}
          </button>
          {workspace.canFinalize ? (
            <button
              type="button"
              className={`${styles.button} ${styles.primary}`}
              onClick={finalize}
              disabled={pending}
            >
              {pending ? "Finalizing..." : "Finalize consultation"}
            </button>
          ) : null}
        </div>
      ) : (
        <ReadonlyConsultation consultation={consultation} />
      )}
    </div>
  );
}

function CloseEncounterButton({ encounterId }: Readonly<{ encounterId: string }>) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className={styles.actions}>
      {message ? <p className={styles.error}>{message}</p> : null}
      <button
        type="button"
        className={`${styles.button} ${styles.secondary}`}
        disabled={pending}
        onClick={() => {
          setMessage(null);
          startTransition(async () => {
            const result = await closeEncounterAction({ encounterId });
            if (result.status === "ok") {
              router.refresh();
              return;
            }
            setMessage("message" in result ? result.message : "The encounter could not be closed.");
          });
        }}
      >
        {pending ? "Closing..." : "Close encounter"}
      </button>
    </div>
  );
}

function AddendumPanel({
  consultation,
  canAmend,
}: Readonly<{ consultation: ConsultationRecord; canAmend: boolean }>) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [content, setContent] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  if (!canAmend) {
    return null;
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    setSuccess(null);
    setErrors({});
    startTransition(async () => {
      const result = await addConsultationAddendumAction({
        consultationId: consultation.id,
        reason,
        content,
      });
      if (result.status === "ok") {
        setReason("");
        setContent("");
        setSuccess("Addendum recorded.");
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      setMessage(result.message);
    });
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <h3 className={styles.panelTitle}>Add an addendum</h3>
      <p className={styles.hint}>
        Finalized records are immutable. Use an addendum to document a correction
        or late information without overwriting the signed record.
      </p>
      {message ? <p className={styles.error}>{message}</p> : null}
      {success ? <p className={styles.success}>{success}</p> : null}
      <div className={styles.field}>
        <label className={styles.label} htmlFor="addendum-reason">
          Reason
        </label>
        <input
          id="addendum-reason"
          className={styles.input}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={500}
          required
        />
        <ErrorText errors={errors} field="reason" />
      </div>
      <div className={styles.field}>
        <label className={styles.label} htmlFor="addendum-content">
          Addendum
        </label>
        <textarea
          id="addendum-content"
          className={styles.textarea}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          maxLength={5000}
          required
        />
        <ErrorText errors={errors} field="content" />
      </div>
      <div className={styles.actions}>
        <button className={`${styles.button} ${styles.warning}`} disabled={pending}>
          {pending ? "Recording..." : "Record addendum"}
        </button>
      </div>
    </form>
  );
}

export function DoctorWorkspace({ workspace }: Readonly<{ workspace: ClinicalWorkspace }>) {
  const [consultation, setConsultation] = useState<ConsultationRecord | null>(
    workspace.consultation,
  );

  useEffect(() => {
    if (!workspace.activeEncounter) {
      setConsultation(null);
    }
  }, [workspace.activeEncounter]);

  return (
    <div className={styles.layout}>
      <div className={styles.main}>
        <section className={styles.panel} aria-labelledby="clinical-encounter">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="clinical-encounter" className={styles.panelTitle}>
                Current encounter
              </h2>
              <p className={styles.panelText}>
                {workspace.activeEncounter
                  ? `Open ${workspace.activeEncounter.encounterType.replace(/_/g, " ")} encounter in ${workspace.activeEncounter.departmentName}.`
                  : "Start an encounter to document this consultation."}
              </p>
            </div>
            {workspace.activeEncounter ? (
              <span className={styles.finalBadge}>Encounter open</span>
            ) : null}
          </div>
          {workspace.activeEncounter ? (
            <ConsultationEditor
              workspace={workspace}
              consultation={consultation}
              onConsultation={setConsultation}
            />
          ) : workspace.canCreateEncounter ? (
            <StartEncounterPanel workspace={workspace} />
          ) : (
            <p className={styles.empty}>
              Your account cannot start an encounter. Contact a system
              administrator about clinical permissions.
            </p>
          )}
          {consultation?.status === "final" ? (
            <div className={styles.panel} style={{ marginTop: 18 }}>
              <AddendumPanel consultation={consultation} canAmend={workspace.canAmend} />
              {workspace.addenda.filter((a) => a.consultationId === consultation.id).length > 0 ? (
                <ul className={styles.addendumList}>
                  {workspace.addenda.filter((a) => a.consultationId === consultation.id).map((addendum) => (
                    <li className={styles.addendumItem} key={addendum.id}>
                      <p className={styles.historyTitle}>{addendum.reason}</p>
                      <p className={styles.readonlyValue}>{addendum.content}</p>
                      <p className={styles.historyMeta}>
                        {new Intl.DateTimeFormat("en-NG", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Africa/Lagos",
                        }).format(new Date(addendum.createdAt))}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}
              {workspace.activeEncounter ? (
                <CloseEncounterButton encounterId={workspace.activeEncounter.id} />
              ) : null}
            </div>
          ) : null}
        </section>
      </div>

      <aside className={styles.side}>
        <section className={styles.panel} aria-labelledby="previous-consultations">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="previous-consultations" className={styles.panelTitle}>
                Previous consultations
              </h2>
              <p className={styles.panelText}>
                Finalized clinical notes are read-only and preserved.
              </p>
            </div>
          </div>
          {workspace.consultations.length === 0 ? (
            <p className={styles.empty}>No previous consultations recorded.</p>
          ) : (
            <div className={styles.historyList}>
              {workspace.consultations
                .filter((item) => item.id !== consultation?.id)
                .map((item) => (
                <details className={styles.historyItem} key={item.id}>
                  <summary className={styles.historyTitle}>
                    {item.diagnosis || "Consultation"} | {item.status}
                  </summary>
                  <p className={styles.historyMeta}>
                    {new Intl.DateTimeFormat("en-NG", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "Africa/Lagos",
                    }).format(new Date(item.finalizedAt ?? item.updatedAt))}
                  </p>
                  <ReadonlyConsultation consultation={item} />
                  {workspace.addenda.filter((a) => a.consultationId === item.id).length > 0 ? (
                    <ul className={styles.addendumList}>
                      {workspace.addenda
                        .filter((a) => a.consultationId === item.id)
                        .map((addendum) => (
                          <li className={styles.addendumItem} key={addendum.id}>
                            <p className={styles.historyTitle}>{addendum.reason}</p>
                            <p className={styles.readonlyValue}>{addendum.content}</p>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                  {item.status === "final" && workspace.canAmend ? (
                    <AddendumPanel consultation={item} canAmend={workspace.canAmend} />
                  ) : null}
                </details>
              ))}
            </div>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="encounter-history">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="encounter-history" className={styles.panelTitle}>
                Encounter history
              </h2>
              <p className={styles.panelText}>Longitudinal patient encounters.</p>
            </div>
          </div>
          <EncounterHistory workspace={workspace} />
        </section>
      </aside>
    </div>
  );
}
