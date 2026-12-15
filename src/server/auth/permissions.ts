export const ADMINISTRATIVE_PERMISSIONS = [
  "employee.manage",
  "department.manage",
  "department.create",
  "department.admin.all",
  "role.manage",
  "system.admin",
] as const;

export const CLINICAL_PERMISSIONS = [
  "patient.search",
  "patient.read",
  "patient.register",
  "patient.update",
  "patient.duplicate.review",
  "patient.duplicate.override",
  "encounter.read",
  "encounter.create",
  "encounter.read.all",
  "encounter.finalize",
  "consultation.amend",
] as const;

export const FINANCIAL_PERMISSIONS = [] as const;

export const PERMISSIONS = {
  patientSearch: "patient.search",
  patientRead: "patient.read",
  patientRegister: "patient.register",
  patientUpdate: "patient.update",
  patientDuplicateReview: "patient.duplicate.review",
  patientDuplicateOverride: "patient.duplicate.override",
  encounterRead: "encounter.read",
  encounterReadAll: "encounter.read.all",
  encounterCreate: "encounter.create",
  encounterFinalize: "encounter.finalize",
  consultationAmend: "consultation.amend",
  employeeManage: "employee.manage",
  departmentManage: "department.manage",
  departmentCreate: "department.create",
  departmentAdminAll: "department.admin.all",
  roleManage: "role.manage",
  systemAdmin: "system.admin",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
