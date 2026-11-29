import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgPolicy,
  pgSchema,
  primaryKey,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const dhoip = pgSchema("dhoip");

export const departments = dhoip
  .table(
    "departments",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      code: text("code").notNull(),
      name: text("name").notNull(),
      description: text("description").notNull().default(""),
      active: boolean("active").notNull().default(true),
      createdAt: timestamp("created_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
      updatedAt: timestamp("updated_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      uniqueIndex("departments_code_key").on(table.code),
      index("departments_name_idx").on(table.name),
      check("departments_code_check", sql`length(trim(${table.code})) > 0`),
      check("departments_name_check", sql`length(trim(${table.name})) > 0`),
      pgPolicy("departments_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
      pgPolicy("departments_select_authenticated", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`true`,
      }),
      pgPolicy("departments_insert_authorized", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`current_setting('request.dhoip.create_departments', true) = 'true'`,
      }),
      pgPolicy("departments_update_managed", {
        as: "permissive",
        for: "update",
        to: "authenticated",
        using: sql`current_setting('request.dhoip.manage_all_departments', true) = 'true'
          or (current_setting('request.dhoip.manage_departments', true) = 'true'
            and departments.id::text = any(
              string_to_array(current_setting('request.dhoip.department_ids', true), ',')
            ))`,
        withCheck: sql`current_setting('request.dhoip.manage_all_departments', true) = 'true'
          or (current_setting('request.dhoip.manage_departments', true) = 'true'
            and departments.id::text = any(
              string_to_array(current_setting('request.dhoip.department_ids', true), ',')
            ))`,
      }),
    ],
  )
  .enableRLS();

export const roles = dhoip
  .table(
    "roles",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      key: text("key").notNull(),
      name: text("name").notNull(),
      description: text("description").notNull().default(""),
      active: boolean("active").notNull().default(true),
      createdAt: timestamp("created_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
      updatedAt: timestamp("updated_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      uniqueIndex("roles_key_key").on(table.key),
      index("roles_name_idx").on(table.name),
      check("roles_key_check", sql`length(trim(${table.key})) > 0`),
      check("roles_name_check", sql`length(trim(${table.name})) > 0`),
      pgPolicy("roles_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
      pgPolicy("roles_select_authenticated", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`true`,
      }),
    ],
  )
  .enableRLS();

export const permissions = dhoip
  .table(
    "permissions",
    {
      key: text("key").primaryKey(),
      description: text("description").notNull(),
    },
    (table) => [
      check("permissions_key_check", sql`length(trim(${table.key})) > 0`),
      pgPolicy("permissions_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
      pgPolicy("permissions_select_authenticated", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`true`,
      }),
    ],
  )
  .enableRLS();

export const rolePermissions = dhoip
  .table(
    "role_permissions",
    {
      roleId: uuid("role_id")
        .notNull()
        .references(() => roles.id, { onDelete: "restrict" }),
      permissionKey: text("permission_key")
        .notNull()
        .references(() => permissions.key, { onDelete: "restrict" }),
    },
    (table) => [
      primaryKey({
        name: "role_permissions_pk",
        columns: [table.roleId, table.permissionKey],
      }),
      index("role_permissions_permission_idx").on(table.permissionKey),
      pgPolicy("role_permissions_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
      pgPolicy("role_permissions_select_authenticated", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`true`,
      }),
    ],
  )
  .enableRLS();

export const employees = dhoip
  .table(
    "employees",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      clerkUserId: text("clerk_user_id").notNull(),
      employeeNumber: text("employee_number"),
      firstName: text("first_name").notNull(),
      lastName: text("last_name").notNull(),
      email: text("email").notNull().default(""),
      sessionInvalidBefore: timestamp("session_invalid_before", {
        withTimezone: true,
        mode: "string",
      }),
      sessionsRevokedAt: timestamp("sessions_revoked_at", {
        withTimezone: true,
        mode: "string",
      }),
      status: text("status")
        .$type<"active" | "inactive" | "revoked">()
        .notNull()
        .default("active"),
      createdAt: timestamp("created_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
      updatedAt: timestamp("updated_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      uniqueIndex("employees_clerk_user_id_key").on(table.clerkUserId),
      uniqueIndex("employees_employee_number_key").on(table.employeeNumber),
      index("employees_name_idx").on(table.lastName, table.firstName),
      check(
        "employees_status_check",
        sql`${table.status} in ('active', 'inactive', 'revoked')`,
      ),
      pgPolicy("employees_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
      pgPolicy("employees_select_own", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`${table.clerkUserId} = current_setting('request.jwt.claim.sub', true)`,
      }),
      pgPolicy("employees_select_managed_department", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`current_setting('request.dhoip.manage_departments', true) = 'true'
          and exists (
            select 1 from dhoip.employee_departments ed
            where ed.employee_id = employees.id
              and ed.revoked_at is null
              and (
                current_setting('request.dhoip.manage_all_departments', true) = 'true'
                or ed.department_id::text = any(
                  string_to_array(current_setting('request.dhoip.department_ids', true), ',')
                )
              )
          )`,
      }),
    ],
  )
  .enableRLS();

export const employeeRoles = dhoip
  .table(
    "employee_roles",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      employeeId: uuid("employee_id")
        .notNull()
        .references(() => employees.id, { onDelete: "restrict" }),
      roleId: uuid("role_id")
        .notNull()
        .references(() => roles.id, { onDelete: "restrict" }),
      assignedAt: timestamp("assigned_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
      revokedAt: timestamp("revoked_at", {
        withTimezone: true,
        mode: "string",
      }),
    },
    (table) => [
      index("employee_roles_employee_idx").on(table.employeeId),
      index("employee_roles_role_idx").on(table.roleId),
      pgPolicy("employee_roles_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
      pgPolicy("employee_roles_select_own", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`${table.employeeId} = (
          select id from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
        )`,
      }),
    ],
  )
  .enableRLS();

export const employeeDepartments = dhoip
  .table(
    "employee_departments",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      employeeId: uuid("employee_id")
        .notNull()
        .references(() => employees.id, { onDelete: "restrict" }),
      departmentId: uuid("department_id")
        .notNull()
        .references(() => departments.id, { onDelete: "restrict" }),
      assignedAt: timestamp("assigned_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
      revokedAt: timestamp("revoked_at", {
        withTimezone: true,
        mode: "string",
      }),
    },
    (table) => [
      index("employee_departments_employee_idx").on(table.employeeId),
      index("employee_departments_department_idx").on(table.departmentId),
      pgPolicy("employee_departments_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
      pgPolicy("employee_departments_select_own", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`${table.employeeId}::text = current_setting('request.dhoip.employee_id', true)`,
      }),
      pgPolicy("employee_departments_select_managed", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`current_setting('request.dhoip.manage_departments', true) = 'true'
          and (
            current_setting('request.dhoip.manage_all_departments', true) = 'true'
            or ${table.departmentId}::text = any(
              string_to_array(current_setting('request.dhoip.department_ids', true), ',')
            )
          )`,
      }),
    ],
  )
  .enableRLS();




export const employeeAuditEvents = dhoip
  .table(
    "employee_audit_events",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      employeeId: uuid("employee_id")
        .notNull()
        .references(() => employees.id, { onDelete: "restrict" }),
      actorId: uuid("actor_id")
        .notNull()
        .references(() => employees.id, { onDelete: "restrict" }),
      action: text("action").notNull(),
      detail: text("detail").notNull(),
      at: timestamp("at", { withTimezone: true, mode: "string" })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index("employee_audit_events_employee_at_idx").on(
        table.employeeId,
        table.at,
      ),
      pgPolicy("employee_audit_events_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
      pgPolicy("employee_audit_events_select_admin", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`current_setting('request.dhoip.manage_employees', true) = 'true'`,
      }),
      pgPolicy("employee_audit_events_insert_admin", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`current_setting('request.dhoip.manage_employees', true) = 'true'
          and employee_audit_events.actor_id::text = current_setting('request.dhoip.employee_id', true)`,
      }),
    ],
  )
  .enableRLS();
