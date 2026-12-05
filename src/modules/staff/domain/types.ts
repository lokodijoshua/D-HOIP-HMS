export type StaffRoleOption = {
  key: string;
  name: string;
  description: string;
  permissionKeys: string[];
  isSystemAdmin: boolean;
};

export type StaffDepartmentOption = {
  id: string;
  code: string;
  name: string;
  active: boolean;
};

export type StaffEmployeeRecord = {
  id: string;
  clerkUserId: string;
  employeeNumber: string | null;
  displayName: string;
  firstName: string;
  lastName: string;
  email: string;
  status: "active" | "inactive" | "revoked";
  roleKeys: string[];
  departmentIds: string[];
  departmentNames: string[];
  createdAt: string;
  sessionInvalidBefore: string | null;
  sessionsRevokedAt: string | null;
};

export type StaffAuditEvent = {
  id: string;
  employeeId: string;
  action: string;
  detail: string;
  at: string;
  actorName: string;
};

export type StaffWorkspace = {
  employees: StaffEmployeeRecord[];
  roles: StaffRoleOption[];
  departments: StaffDepartmentOption[];
  auditEvents: StaffAuditEvent[];
  currentEmployeeId: string;
  canManageRoles: boolean;
};

export type ProvisionEmployeeInput = {
  clerkUserId: string;
  firstName: string;
  lastName: string;
  employeeNumber: string;
  roleKey: string;
  departmentId: string;
};

export type UpdateEmployeeInput = {
  firstName: string;
  lastName: string;
  employeeNumber: string;
};

export type StaffFieldErrors = Record<string, string>;

export type StaffStatusResult = {
  sessionRevoked: boolean;
  warning?: string;
};

export type StaffActionResult =
  | { status: "ok"; message: string; warning?: string }
  | { status: "invalid"; errors: StaffFieldErrors }
  | { status: "denied"; message: string }
  | { status: "conflict"; message: string }
  | { status: "error"; message: string };
