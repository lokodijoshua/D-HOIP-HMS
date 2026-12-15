import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgPolicy,
  pgSchema,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { employees } from "./staff";

const dhoip = pgSchema("dhoip");

const timestampTz = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "string" });

export const deploymentIdentity = dhoip
  .table(
    "deployment_identity",
    {
      singleton: boolean("singleton").primaryKey().default(true),
      instanceId: text("instance_id").notNull(),
      clerkInstance: text("clerk_instance").notNull(),
      environment: text("environment").notNull(),
      updatedAt: timestampTz("updated_at").notNull().defaultNow(),
    },
    (table) => [
      check("deployment_identity_singleton_check", sql`${table.singleton} = true`),
      check(
        "deployment_identity_nonempty_check",
        sql`length(btrim(${table.instanceId})) > 0
          and length(btrim(${table.clerkInstance})) > 0
          and length(btrim(${table.environment})) > 0`,
      ),
      pgPolicy("deployment_identity_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();

export const protectedEmployees = dhoip
  .table(
    "protected_employees",
    {
      employeeId: uuid("employee_id")
        .primaryKey()
        .references(() => employees.id, { onDelete: "restrict" }),
      reason: text("reason").notNull(),
      createdAt: timestampTz("created_at").notNull().defaultNow(),
    },
    (table) => [
      check("protected_employees_reason_check", sql`length(btrim(${table.reason})) > 0`),
      pgPolicy("protected_employees_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();

export const signingKeys = dhoip
  .table(
    "signing_keys",
    {
      keyId: uuid("key_id").primaryKey().defaultRandom(),
      purpose: text("purpose").notNull(),
      keyHex: text("key_hex").notNull(),
      active: boolean("active").notNull().default(true),
      createdAt: timestampTz("created_at").notNull().defaultNow(),
      retiredAt: timestampTz("retired_at"),
    },
    (table) => [
      check(
        "signing_keys_purpose_check",
        sql`${table.purpose} in ('provisioning-attestation', 'staff-write', 'provisioning-pii')`,
      ),
      check("signing_keys_key_check", sql`${table.keyHex} ~ '^[0-9a-f]{64}$'`),
      index("signing_keys_purpose_active_idx").on(table.purpose, table.active),
      pgPolicy("signing_keys_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();

export const staffWriteNonces = dhoip
  .table(
    "staff_write_nonces",
    {
      nonce: text("nonce").primaryKey(),
      keyId: uuid("key_id")
        .notNull()
        .references(() => signingKeys.keyId, { onDelete: "restrict" }),
      createdAt: timestampTz("created_at").notNull().defaultNow(),
      expiresAt: timestampTz("expires_at").notNull(),
    },
    (table) => [
      check("staff_write_nonces_nonce_check", sql`${table.nonce} ~ '^[0-9a-f]{64}$'`),
      index("staff_write_nonces_expires_idx").on(table.expiresAt),
      pgPolicy("staff_write_nonces_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();

export const systemAdminProvisioningReceipts = dhoip
  .table(
    "system_admin_provisioning_receipts",
    {
      receiptId: uuid("receipt_id").primaryKey().defaultRandom(),
      receiptTokenSha256: text("receipt_token_sha256").notNull(),
      targetClerkUserHash: text("target_clerk_user_hash").notNull(),
      targetEmailHash: text("target_email_hash").notNull(),
      targetClerkUserIdEnc: text("target_clerk_user_id_enc"),
      targetEmailEnc: text("target_email_enc"),
      firstNameEnc: text("first_name_enc"),
      lastNameEnc: text("last_name_enc"),
      piiKeyId: uuid("pii_key_id")
        .notNull()
        .references(() => signingKeys.keyId, { onDelete: "restrict" }),
      clerkInstance: text("clerk_instance").notNull(),
      deploymentInstance: text("deployment_instance").notNull(),
      targetDatabase: text("target_database").notNull(),
      employeeNumber: text("employee_number").notNull(),
      roleKey: text("role_key").notNull(),
      environment: text("environment").notNull(),
      approvalReference: text("approval_reference").notNull(),
      attestationKeyId: uuid("attestation_key_id")
        .notNull()
        .references(() => signingKeys.keyId, { onDelete: "restrict" }),
      attestationNonce: text("attestation_nonce").notNull(),
      attestationMac: text("attestation_mac").notNull(),
      attestationPayloadHash: text("attestation_payload_hash").notNull(),
      expiresAt: timestampTz("expires_at").notNull(),
      consumedAt: timestampTz("consumed_at"),
      consumedEmployeeId: uuid("consumed_employee_id").references(() => employees.id, {
        onDelete: "restrict",
      }),
      consumedBySessionUser: text("consumed_by_session_user"),
      consumedByCurrentUser: text("consumed_by_current_user"),
      expiredAt: timestampTz("expired_at"),
      voidedAt: timestampTz("voided_at"),
      voidedReason: text("voided_reason"),
      voidedBySessionUser: text("voided_by_session_user"),
      voidedByCurrentUser: text("voided_by_current_user"),
      redactedAt: timestampTz("redacted_at"),
      evidence: jsonb("evidence")
        .$type<Record<string, unknown>>()
        .notNull()
        .default({}),
      createdAt: timestampTz("created_at").notNull().defaultNow(),
    },
    (table) => [
      uniqueIndex("system_admin_provisioning_receipts_token_key").on(
        table.receiptTokenSha256,
      ),
      uniqueIndex("system_admin_provisioning_receipts_attestation_nonce_key").on(
        table.attestationNonce,
      ),
      index("system_admin_provisioning_receipts_target_idx").on(table.targetClerkUserHash),
      index("system_admin_provisioning_receipts_employee_number_idx").on(
        table.employeeNumber,
      ),
      uniqueIndex("system_admin_provisioning_receipts_active_target_key")
        .on(table.targetClerkUserHash)
        .where(
          sql`${table.consumedAt} is null and ${table.expiredAt} is null and ${table.voidedAt} is null`,
        ),
      uniqueIndex("system_admin_provisioning_receipts_active_employee_number_key")
        .on(table.employeeNumber)
        .where(
          sql`${table.consumedAt} is null and ${table.expiredAt} is null and ${table.voidedAt} is null`,
        ),
      check(
        "system_admin_provisioning_receipts_token_hash_check",
        sql`${table.receiptTokenSha256} ~ '^[0-9a-f]{64}$'`,
      ),
      check(
        "system_admin_provisioning_receipts_clerk_hash_check",
        sql`${table.targetClerkUserHash} ~ '^[0-9a-f]{64}$'`,
      ),
      check(
        "system_admin_provisioning_receipts_email_hash_check",
        sql`${table.targetEmailHash} ~ '^[0-9a-f]{64}$'`,
      ),
      check(
        "system_admin_provisioning_receipts_attestation_nonce_check",
        sql`${table.attestationNonce} ~ '^[0-9a-f]{64}$'`,
      ),
      check(
        "system_admin_provisioning_receipts_attestation_mac_check",
        sql`${table.attestationMac} ~ '^[0-9a-f]{64}$'`,
      ),
      check(
        "system_admin_provisioning_receipts_attestation_payload_hash_check",
        sql`${table.attestationPayloadHash} ~ '^[0-9a-f]{64}$'`,
      ),
      check(
        "system_admin_provisioning_receipts_role_check",
        sql`${table.roleKey} = 'system_admin'`,
      ),
      check(
        "system_admin_provisioning_receipts_employee_number_check",
        sql`${table.employeeNumber} ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$'`,
      ),
      check(
        "system_admin_provisioning_receipts_nonempty_check",
        sql`length(btrim(${table.clerkInstance})) > 0
          and length(btrim(${table.deploymentInstance})) > 0
          and length(btrim(${table.targetDatabase})) > 0
          and length(btrim(${table.environment})) > 0
          and length(btrim(${table.approvalReference})) > 0`,
      ),
      check(
        "system_admin_provisioning_receipts_consumed_pair_check",
        sql`(${table.consumedAt} is null) = (${table.consumedEmployeeId} is null)
          and (${table.consumedAt} is null or (
            length(btrim(${table.consumedBySessionUser})) > 0
            and length(btrim(${table.consumedByCurrentUser})) > 0
          ))`,
      ),
      check(
        "system_admin_provisioning_receipts_terminal_state_check",
        sql`num_nonnulls(${table.consumedAt}, ${table.expiredAt}, ${table.voidedAt}) <= 1`,
      ),
      check(
        "system_admin_provisioning_receipts_voided_pair_check",
        sql`(${table.voidedAt} is null
            and ${table.voidedReason} is null
            and ${table.voidedBySessionUser} is null
            and ${table.voidedByCurrentUser} is null)
          or (${table.voidedAt} is not null
            and length(btrim(${table.voidedReason})) > 0
            and length(btrim(${table.voidedBySessionUser})) > 0
            and length(btrim(${table.voidedByCurrentUser})) > 0)`,
      ),
      check(
        "system_admin_provisioning_receipts_redaction_check",
        sql`(${table.redactedAt} is null
            and ${table.targetClerkUserIdEnc} is not null
            and ${table.targetEmailEnc} is not null
            and ${table.firstNameEnc} is not null
            and ${table.lastNameEnc} is not null)
          or (${table.redactedAt} is not null
            and ${table.targetClerkUserIdEnc} is null
            and ${table.targetEmailEnc} is null
            and ${table.firstNameEnc} is null
            and ${table.lastNameEnc} is null)`,
      ),
      check(
        "system_admin_provisioning_receipts_expiry_check",
        sql`${table.expiresAt} > ${table.createdAt}`,
      ),
      check(
        "system_admin_provisioning_receipts_evidence_object_check",
        sql`jsonb_typeof(${table.evidence}) = 'object'`,
      ),
      pgPolicy("system_admin_provisioning_receipts_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();

export const provisioningAuditEvents = dhoip
  .table(
    "provisioning_audit_events",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      eventType: text("event_type").notNull(),
      receiptId: uuid("receipt_id")
        .notNull()
        .references(() => systemAdminProvisioningReceipts.receiptId, {
          onDelete: "restrict",
        }),
      employeeId: uuid("employee_id").references(() => employees.id, {
        onDelete: "restrict",
      }),
      actorType: text("actor_type").notNull(),
      actorReference: text("actor_reference").notNull(),
      databaseSessionUser: text("database_session_user").notNull(),
      databaseCurrentUser: text("database_current_user").notNull(),
      clerkUserHash: text("clerk_user_hash").notNull(),
      emailHash: text("email_hash").notNull(),
      clerkInstance: text("clerk_instance").notNull(),
      deploymentInstance: text("deployment_instance").notNull(),
      targetDatabase: text("target_database").notNull(),
      employeeNumber: text("employee_number").notNull(),
      roleKey: text("role_key").notNull(),
      environment: text("environment").notNull(),
      approvalReference: text("approval_reference").notNull(),
      beforeStateHash: text("before_state_hash").notNull(),
      afterStateHash: text("after_state_hash").notNull(),
      detail: jsonb("detail")
        .$type<Record<string, unknown>>()
        .notNull()
        .default({}),
      createdAt: timestampTz("created_at").notNull().defaultNow(),
    },
    (table) => [
      uniqueIndex("provisioning_audit_events_receipt_event_key").on(
        table.receiptId,
        table.eventType,
      ),
      index("provisioning_audit_events_employee_at_idx").on(
        table.employeeId,
        table.createdAt,
      ),
      check(
        "provisioning_audit_events_event_type_check",
        sql`${table.eventType} in (
          'receipt.issued',
          'receipt.expired',
          'receipt.voided',
          'receipt.redacted',
          'employee.system_admin.provisioned'
        )`,
      ),
      check(
        "provisioning_audit_events_actor_type_check",
        sql`${table.actorType} = 'service'`,
      ),
      check(
        "provisioning_audit_events_role_key_check",
        sql`${table.roleKey} = 'system_admin'`,
      ),
      check(
        "provisioning_audit_events_hash_check",
        sql`${table.clerkUserHash} ~ '^[0-9a-f]{64}$'
          and ${table.emailHash} ~ '^[0-9a-f]{64}$'
          and ${table.beforeStateHash} ~ '^[0-9a-f]{64}$'
          and ${table.afterStateHash} ~ '^[0-9a-f]{64}$'`,
      ),
      check(
        "provisioning_audit_events_shape_check",
        sql`(
            ${table.eventType} in ('receipt.issued', 'receipt.expired', 'receipt.voided')
            and ${table.employeeId} is null
            and ${table.beforeStateHash} = ${table.afterStateHash}
          )
          or (
            ${table.eventType} = 'receipt.redacted'
            and ${table.employeeId} is not null
            and ${table.beforeStateHash} = ${table.afterStateHash}
          )
          or (
            ${table.eventType} = 'employee.system_admin.provisioned'
            and ${table.employeeId} is not null
            and ${table.beforeStateHash} <> ${table.afterStateHash}
          )`,
      ),
      check(
        "provisioning_audit_events_nonempty_check",
        sql`length(btrim(${table.actorReference})) > 0
          and length(btrim(${table.databaseSessionUser})) > 0
          and length(btrim(${table.databaseCurrentUser})) > 0
          and length(btrim(${table.clerkInstance})) > 0
          and length(btrim(${table.deploymentInstance})) > 0
          and length(btrim(${table.targetDatabase})) > 0
          and length(btrim(${table.employeeNumber})) > 0
          and length(btrim(${table.environment})) > 0
          and length(btrim(${table.approvalReference})) > 0`,
      ),
      check(
        "provisioning_audit_events_detail_object_check",
        sql`jsonb_typeof(${table.detail}) = 'object'`,
      ),
      check(
        "provisioning_audit_events_detail_no_pii_check",
        sql`not (${table.detail} ? 'clerk_user_id')
          and not (${table.detail} ? 'clerkUserId')
          and not (${table.detail} ? 'email')
          and not (${table.detail} ? 'token')
          and not (${table.detail} ? 'receipt_token')
          and not (${table.detail} ? 'receiptToken')
          and not (${table.detail} ? 'password')
          and not (${table.detail} ? 'database_url')
          and not (${table.detail} ? 'databaseUrl')`,
      ),
      pgPolicy("provisioning_audit_events_owner_provision", {
        as: "permissive",
        for: "all",
        to: "dhoip_owner",
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();
