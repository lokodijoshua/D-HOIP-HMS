"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import {
  createDepartmentAction,
  setDepartmentActiveAction,
  updateDepartmentAction,
} from "@/modules/departments/server/actions";
import type {
  DepartmentActionResult,
  DepartmentRecord,
} from "@/modules/departments/domain/types";
import styles from "./Departments.module.css";

type FormState = {
  code: string;
  name: string;
  description: string;
};

const EMPTY_FORM: FormState = { code: "", name: "", description: "" };

function FieldErrors({
  errors,
}: Readonly<{ errors: Record<string, string> }>) {
  return Object.keys(errors).length > 0 ? (
    <div className={styles.error} role="alert">
      {Object.entries(errors).map(([key, message]) => (
        <p key={key}>{message}</p>
      ))}
    </div>
  ) : null;
}

function resultMessage(result: DepartmentActionResult): string | null {
  if (result.status === "denied" || result.status === "error") {
    return result.message;
  }
  return null;
}

export function CreateDepartmentForm() {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const update = (key: keyof FormState, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    setMessage(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await createDepartmentAction(form);
      if (result.status === "ok") {
        setForm(EMPTY_FORM);
        setSuccess(`Department ${result.department.code} created.`);
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      setMessage(resultMessage(result));
    });
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.panelHeader}>
        <div>
          <h2 className={styles.panelTitle}>Add a department</h2>
          <p className={styles.panelText}>
            Department configuration is hospital-level. New departments are
            active immediately and can be deactivated without deleting history.
          </p>
        </div>
      </div>
      <FieldErrors errors={errors} />
      {message ? <p className={styles.error}>{message}</p> : null}
      {success ? <p className={styles.success}>{success}</p> : null}
      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="new-department-code">
            Code
          </label>
          <input
            id="new-department-code"
            className={styles.input}
            value={form.code}
            onChange={(event) => update("code", event.target.value)}
            maxLength={30}
            required
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="new-department-name">
            Name
          </label>
          <input
            id="new-department-name"
            className={styles.input}
            value={form.name}
            onChange={(event) => update("name", event.target.value)}
            maxLength={120}
            required
          />
        </div>
        <div className={`${styles.field} ${styles.full}`}>
          <label className={styles.label} htmlFor="new-department-description">
            Description
          </label>
          <textarea
            id="new-department-description"
            className={styles.textarea}
            value={form.description}
            onChange={(event) => update("description", event.target.value)}
            maxLength={500}
          />
        </div>
      </div>
      <div className={styles.actions}>
        <button className={`${styles.button} ${styles.primary}`} disabled={pending}>
          {pending ? "Creating..." : "Create department"}
        </button>
      </div>
    </form>
  );
}

export function DepartmentSettingsForm({
  department,
}: Readonly<{ department: DepartmentRecord }>) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    code: department.code,
    name: department.name,
    description: department.description,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const update = (key: keyof FormState, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    setMessage(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await updateDepartmentAction(department.id, form);
      if (result.status === "ok") {
        setSuccess("Department details updated.");
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      setMessage(resultMessage(result));
    });
  };

  const toggle = () => {
    setMessage(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await setDepartmentActiveAction(
        department.id,
        !department.active,
      );
      if (result.status === "ok") {
        setSuccess(
          result.department.active ? "Department activated." : "Department deactivated.",
        );
        router.refresh();
        return;
      }
      if (result.status === "invalid") {
        setErrors(result.errors);
        return;
      }
      setMessage(resultMessage(result));
    });
  };

  return (
    <form className={styles.form} onSubmit={save} noValidate>
      <FieldErrors errors={errors} />
      {message ? <p className={styles.error}>{message}</p> : null}
      {success ? <p className={styles.success}>{success}</p> : null}
      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="department-code">
            Code
          </label>
          <input
            id="department-code"
            className={styles.input}
            value={form.code}
            onChange={(event) => update("code", event.target.value)}
            maxLength={30}
            required
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="department-name">
            Name
          </label>
          <input
            id="department-name"
            className={styles.input}
            value={form.name}
            onChange={(event) => update("name", event.target.value)}
            maxLength={120}
            required
          />
        </div>
        <div className={`${styles.field} ${styles.full}`}>
          <label className={styles.label} htmlFor="department-description">
            Description
          </label>
          <textarea
            id="department-description"
            className={styles.textarea}
            value={form.description}
            onChange={(event) => update("description", event.target.value)}
            maxLength={500}
          />
        </div>
      </div>
      <div className={styles.actions}>
        <button className={`${styles.button} ${styles.primary}`} disabled={pending}>
          {pending ? "Saving..." : "Save details"}
        </button>
        <button
          type="button"
          className={`${styles.button} ${department.active ? styles.danger : styles.secondary}`}
          onClick={toggle}
          disabled={pending}
        >
          {department.active ? "Deactivate department" : "Activate department"}
        </button>
      </div>
    </form>
  );
}
