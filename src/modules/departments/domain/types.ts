export type DepartmentStatus = "active" | "inactive";

export type DepartmentRecord = {
  id: string;
  code: string;
  name: string;
  description: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type DepartmentRosterMember = {
  id: string;
  displayName: string;
  employeeNumber: string | null;
  email: string;
  status: "active" | "inactive" | "revoked";
};

export type DepartmentAuditEvent = {
  id: string;
  action: string;
  detail: string;
  at: string;
  actorName: string;
};

export type DepartmentDetail = DepartmentRecord & {
  roster: DepartmentRosterMember[];
  auditEvents: DepartmentAuditEvent[];
};

export type DepartmentInput = {
  code: string;
  name: string;
  description: string;
};

export type DepartmentFieldErrors = Record<string, string>;

export type DepartmentActionResult =
  | { status: "ok"; department: DepartmentRecord }
  | { status: "invalid"; errors: DepartmentFieldErrors }
  | { status: "denied"; message: string }
  | { status: "error"; message: string };
