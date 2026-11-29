"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type {
  StaffActionResult,
  StaffDepartmentOption,
  StaffEmployeeRecord,
  StaffRoleOption,
  StaffWorkspace,
} from "@/modules/staff/domain/types";
import {
  assignDepartmentAction,
  assignRoleAction,
  provisionEmployeeAction,
  revokeDepartmentAction,
  revokeRoleAction,
  retrySessionRevocationAction,
  setEmployeeStatusAction,
  updateEmployeeAction,
} from "@/modules/staff/server/actions";
import styles from "./Staff.module.css";

const EMPTY = {
  clerkUserId: "",
  firstName: "",
  lastName: "",
  employeeNumber: "",
  roleKey: "registry",
  departmentId: "",
};

function messageFor(result: StaffActionResult): string | null {
  if (result.status === "ok") return null;
  if (result.status === "invalid") {
    return Object.values(result.errors).join(" ") || "Check the form values.";
  }
  return result.message;
}

function ProvisionForm({
  roles,
  departments,
  allowedRoles,
}: Readonly<{
  roles: StaffRoleOption[];
  departments: StaffDepartmentOption[];
  allowedRoles: StaffRoleOption[];
}>) {
  const router = useRouter();
  const [form, setForm] = useState({ ...EMPTY, roleKey: allowedRoles[0]?.key ?? "" });
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const update = (key: keyof typeof EMPTY, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  const requiresDepartment = form.roleKey === "doctor";

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    setSuccess(null);
    if (requiresDepartment && !form.departmentId) {
      setMessage("Select an active department for the Doctor role; General Outpatient (OPD) is recommended.");
      return;
    }
    startTransition(async () => {
      const result = await provisionEmployeeAction(form);
      const error = messageFor(result);
      if (error) {
        setMessage(error);
        return;
      }
      setSuccess("Employee provisioned and linked to the verified Clerk identity.");
      setForm({ ...EMPTY, roleKey: allowedRoles[0]?.key ?? "" });
      router.refresh();
    });
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.panelHeader}>
        <div>
          <h2 className={styles.panelTitle}>Provision employee</h2>
          <p className={styles.panelText}>
            The Clerk user must already exist and have a verified primary email.
            The server verifies it with Clerk; the browser never supplies an
            employee identity as proof.
          </p>
        </div>
      </div>
      {message ? <p className={styles.error}>{message}</p> : null}
      {success ? <p className={styles.success}>{success}</p> : null}
      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="clerkUserId">
            Clerk user ID
          </label>
          <input id="clerkUserId" className={styles.input} value={form.clerkUserId} onChange={(event) => update("clerkUserId", event.target.value)} placeholder="user_..." required />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="employeeNumber">
            Employee number
          </label>
          <input id="employeeNumber" className={styles.input} value={form.employeeNumber} onChange={(event) => update("employeeNumber", event.target.value)} maxLength={50} required />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="firstName">
            First name
          </label>
          <input id="firstName" className={styles.input} value={form.firstName} onChange={(event) => update("firstName", event.target.value)} maxLength={100} required />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="lastName">
            Last name
          </label>
          <input id="lastName" className={styles.input} value={form.lastName} onChange={(event) => update("lastName", event.target.value)} maxLength={100} required />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="roleKey">
            Initial role
          </label>
          <select id="roleKey" className={styles.select} value={form.roleKey} onChange={(event) => update("roleKey", event.target.value)} required>
            {allowedRoles.map((role) => (
              <option key={role.key} value={role.key}>{role.name}</option>
            ))}
          </select>
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="departmentId">
            Department{" "}
            {requiresDepartment ? "(required for Doctor)" : "(optional)"}
          </label>
          <select id="departmentId" className={styles.select} value={form.departmentId} onChange={(event) => update("departmentId", event.target.value)} required={requiresDepartment}>
            <option value="">No department</option>
            {departments.filter((department) => department.active).map((department) => (
              <option key={department.id} value={department.id}>{department.code} - {department.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className={styles.actions}>
        <button className={`${styles.button} ${styles.primary}`} disabled={pending}>
          {pending ? "Provisioning..." : "Provision employee"}
        </button>
      </div>
    </form>
  );
}

function EmployeeCard({
  employee,
  roles,
  departments,
  canManageRoles,
  isSelf,
  actorIsSystemAdmin,
}: Readonly<{
  employee: StaffEmployeeRecord;
  roles: StaffRoleOption[];
  departments: StaffDepartmentOption[];
  canManageRoles: boolean;
  isSelf: boolean;
  actorIsSystemAdmin: boolean;
}>) {
  const router = useRouter();
  const [firstName, setFirstName] = useState(employee.firstName);
  const [lastName, setLastName] = useState(employee.lastName);
  const [employeeNumber, setEmployeeNumber] = useState(employee.employeeNumber ?? "");
  const [roleKey, setRoleKey] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<StaffActionResult>, successText: string) => {
    setMessage(null);
    setWarning(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await action();
      const error = messageFor(result);
      if (error) {
        setMessage(error);
        return;
      }
      setSuccess(result.status === "ok" ? result.message : successText);
      if (result.status === "ok" && result.warning) {
        setWarning(result.warning);
      }
      router.refresh();
    });
  };

  const allowedRoles = actorIsSystemAdmin ? roles : roles.filter((role) => !role.isSystemAdmin);
  const pendingSessionRevocation =
    employee.status === "inactive" &&
    (!employee.sessionInvalidBefore ||
      !employee.sessionsRevokedAt ||
      Date.parse(employee.sessionsRevokedAt) <
        Date.parse(employee.sessionInvalidBefore));

  return (
    <article className={styles.employeeCard}>
      <div className={styles.employeeHeader}>
        <div>
          <h3 className={styles.employeeName}>{employee.displayName}</h3>
          <p className={styles.meta}>
            <span>{employee.employeeNumber ?? "No employee number"}</span>
            <span>{employee.email || "No email"}</span>
            <span className={styles.mono}>{employee.clerkUserId}</span>
          </p>
        </div>
        <span className={`${styles.badge} ${styles[employee.status]}`}>{employee.status}</span>
      </div>
      <div className={styles.tags}>
        {employee.roleKeys.map((key) => (
          <span className={styles.tag} key={key}>
            {key}
            {canManageRoles && !isSelf ? (
              <button type="button" onClick={() => run(() => revokeRoleAction(employee.id, key), "Role revoked.")} disabled={pending} aria-label={`Revoke ${key}`}>x</button>
            ) : null}
          </span>
        ))}
        {employee.departmentNames.map((name, index) => (
          <span className={styles.tag} key={`${name}-${index}`}>
            {name}
            {!isSelf ? (
              <button type="button" onClick={() => run(() => revokeDepartmentAction(employee.id, employee.departmentIds[index]), "Department assignment revoked.")} disabled={pending} aria-label={`Remove ${name}`}>x</button>
            ) : null}
          </span>
        ))}
      </div>
      {pendingSessionRevocation ? (
        <div className={styles.notice}>
          Clerk session revocation is pending. The employee is inactive and access is denied, but
          reactivation is blocked until revocation succeeds.
          {!isSelf ? (
            <div className={styles.actions}>
              <button
                type="button"
                className={`${styles.button} ${styles.secondary}`}
                disabled={pending}
                onClick={() => run(() => retrySessionRevocationAction(employee.id), "Clerk sessions revoked.")}
              >
                {pending ? "Retrying..." : "Retry session revocation"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {message ? <p className={styles.error}>{message}</p> : null}
      {warning ? <p className={styles.notice}>{warning}</p> : null}
      {success ? <p className={styles.success}>{success}</p> : null}
      <details className={styles.details}>
        <summary className={styles.panelText}>Manage employee</summary>
        <form className={styles.form} onSubmit={(event) => { event.preventDefault(); run(() => updateEmployeeAction(employee.id, { firstName, lastName, employeeNumber }), "Employee details updated."); }}>
          <div className={styles.fieldGrid}>
            <div className={styles.field}><label className={styles.label}>First name</label><input className={styles.input} value={firstName} onChange={(event) => setFirstName(event.target.value)} /></div>
            <div className={styles.field}><label className={styles.label}>Last name</label><input className={styles.input} value={lastName} onChange={(event) => setLastName(event.target.value)} /></div>
            <div className={styles.field}><label className={styles.label}>Employee number</label><input className={styles.input} value={employeeNumber} onChange={(event) => setEmployeeNumber(event.target.value)} /></div>
          </div>
          <div className={styles.actions}><button className={`${styles.button} ${styles.secondary}`} disabled={pending}>Save details</button></div>
        </form>
        {canManageRoles ? (
          <div className={styles.actions}>
            <select className={styles.select} value={roleKey} onChange={(event) => setRoleKey(event.target.value)} aria-label="Assign role">
              <option value="">Assign role...</option>
              {allowedRoles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
            </select>
            <button type="button" className={`${styles.button} ${styles.secondary}`} disabled={pending || !roleKey || isSelf} onClick={() => run(() => assignRoleAction(employee.id, roleKey), "Role assigned.")}>Assign role</button>
          </div>
        ) : null}
        <div className={styles.actions}>
          <select className={styles.select} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} aria-label="Assign department">
            <option value="">Assign department...</option>
            {departments.filter((department) => department.active).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select>
          <button type="button" className={`${styles.button} ${styles.secondary}`} disabled={pending || !departmentId || isSelf} onClick={() => run(() => assignDepartmentAction(employee.id, departmentId), "Department assignment added.")}>Assign department</button>
        </div>
        <div className={styles.actions}>
          {employee.status === "active" ? (
            <button type="button" className={`${styles.button} ${styles.danger}`} disabled={pending || isSelf} onClick={() => run(() => setEmployeeStatusAction(employee.id, "inactive"), "Employee deactivated.")}>Deactivate</button>
          ) : employee.status === "inactive" ? (
            <button type="button" className={`${styles.button} ${styles.primary}`} disabled={pending} onClick={() => run(() => setEmployeeStatusAction(employee.id, "active"), "Employee reactivated.")}>Reactivate</button>
          ) : null}
          {isSelf ? <span className={styles.panelText}>You cannot change your own role or department here.</span> : null}
        </div>
      </details>
    </article>
  );
}

export function StaffAdmin({ workspace }: Readonly<{ workspace: StaffWorkspace }>) {
  const actor = workspace.employees.find((employee) => employee.id === workspace.currentEmployeeId);
  const actorIsSystemAdmin = actor?.roleKeys.includes("system_admin") ?? false;
  const allowedRoles = actorIsSystemAdmin
    ? workspace.roles
    : workspace.roles.filter((role) => !role.isSystemAdmin);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Administration</p>
          <h1 className={styles.title}>Staff provisioning</h1>
          <p className={styles.description}>
            Link verified Clerk identities to D-HOIP employees, assign approved
            roles and departments, and manage lifecycle access. Clinical and
            audit history is retained when an employee is deactivated.
          </p>
        </div>
      </header>
      <section className={styles.panel}>
        <ProvisionForm roles={workspace.roles} departments={workspace.departments} allowedRoles={allowedRoles} />
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2 className={styles.panelTitle}>Employees</h2>
            <p className={styles.panelText}>Status and access are re-evaluated on every protected request.</p>
          </div>
        </div>
        {workspace.employees.length === 0 ? (
          <p className={styles.empty}>No employee records available.</p>
        ) : (
          <div className={styles.employeeList}>
            {workspace.employees.map((employee) => (
              <EmployeeCard
                key={employee.id}
                employee={employee}
                roles={workspace.roles}
                departments={workspace.departments}
                canManageRoles={workspace.canManageRoles}
                isSelf={employee.id === workspace.currentEmployeeId}
                actorIsSystemAdmin={actorIsSystemAdmin}
              />
            ))}
          </div>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2 className={styles.panelTitle}>Employee activity</h2>
            <p className={styles.panelText}>Append-only lifecycle and assignment audit.</p>
          </div>
        </div>
        {workspace.auditEvents.length === 0 ? (
          <p className={styles.empty}>No employee activity recorded.</p>
        ) : (
          <ul className={styles.auditList}>
            {workspace.auditEvents.map((event) => (
              <li className={styles.auditItem} key={event.id}>
                <p className={styles.auditAction}>{event.action}</p>
                <p className={styles.auditMeta}>{event.actorName} | {new Date(event.at).toLocaleString("en-NG")}</p>
                <p className={styles.panelText}>{event.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
