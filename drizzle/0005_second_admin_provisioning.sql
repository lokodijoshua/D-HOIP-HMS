-- DHOIP-REVIEWED-MIGRATION
CREATE TABLE "dhoip"."deployment_identity" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"instance_id" text NOT NULL,
	"clerk_instance" text NOT NULL,
	"environment" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deployment_identity_singleton_check" CHECK ("dhoip"."deployment_identity"."singleton" = true),
	CONSTRAINT "deployment_identity_nonempty_check" CHECK (length(btrim("dhoip"."deployment_identity"."instance_id")) > 0
          and length(btrim("dhoip"."deployment_identity"."clerk_instance")) > 0
          and length(btrim("dhoip"."deployment_identity"."environment")) > 0)
);
--> statement-breakpoint
ALTER TABLE "dhoip"."deployment_identity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."protected_employees" (
	"employee_id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "protected_employees_reason_check" CHECK (length(btrim("dhoip"."protected_employees"."reason")) > 0)
);
--> statement-breakpoint
ALTER TABLE "dhoip"."protected_employees" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."provisioning_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" text NOT NULL,
	"receipt_id" uuid NOT NULL,
	"employee_id" uuid,
	"actor_type" text NOT NULL,
	"actor_reference" text NOT NULL,
	"database_session_user" text NOT NULL,
	"database_current_user" text NOT NULL,
	"clerk_user_hash" text NOT NULL,
	"email_hash" text NOT NULL,
	"clerk_instance" text NOT NULL,
	"deployment_instance" text NOT NULL,
	"target_database" text NOT NULL,
	"employee_number" text NOT NULL,
	"role_key" text NOT NULL,
	"environment" text NOT NULL,
	"approval_reference" text NOT NULL,
	"before_state_hash" text NOT NULL,
	"after_state_hash" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provisioning_audit_events_event_type_check" CHECK ("dhoip"."provisioning_audit_events"."event_type" in (
          'receipt.issued',
          'receipt.expired',
          'receipt.voided',
          'receipt.redacted',
          'employee.system_admin.provisioned'
        )),
	CONSTRAINT "provisioning_audit_events_actor_type_check" CHECK ("dhoip"."provisioning_audit_events"."actor_type" = 'service'),
	CONSTRAINT "provisioning_audit_events_role_key_check" CHECK ("dhoip"."provisioning_audit_events"."role_key" = 'system_admin'),
	CONSTRAINT "provisioning_audit_events_hash_check" CHECK ("dhoip"."provisioning_audit_events"."clerk_user_hash" ~ '^[0-9a-f]{64}$'
          and "dhoip"."provisioning_audit_events"."email_hash" ~ '^[0-9a-f]{64}$'
          and "dhoip"."provisioning_audit_events"."before_state_hash" ~ '^[0-9a-f]{64}$'
          and "dhoip"."provisioning_audit_events"."after_state_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "provisioning_audit_events_shape_check" CHECK ((
            "dhoip"."provisioning_audit_events"."event_type" in ('receipt.issued', 'receipt.expired', 'receipt.voided')
            and "dhoip"."provisioning_audit_events"."employee_id" is null
            and "dhoip"."provisioning_audit_events"."before_state_hash" = "dhoip"."provisioning_audit_events"."after_state_hash"
          )
          or (
            "dhoip"."provisioning_audit_events"."event_type" = 'receipt.redacted'
            and "dhoip"."provisioning_audit_events"."employee_id" is not null
            and "dhoip"."provisioning_audit_events"."before_state_hash" = "dhoip"."provisioning_audit_events"."after_state_hash"
          )
          or (
            "dhoip"."provisioning_audit_events"."event_type" = 'employee.system_admin.provisioned'
            and "dhoip"."provisioning_audit_events"."employee_id" is not null
            and "dhoip"."provisioning_audit_events"."before_state_hash" <> "dhoip"."provisioning_audit_events"."after_state_hash"
          )),
	CONSTRAINT "provisioning_audit_events_nonempty_check" CHECK (length(btrim("dhoip"."provisioning_audit_events"."actor_reference")) > 0
          and length(btrim("dhoip"."provisioning_audit_events"."database_session_user")) > 0
          and length(btrim("dhoip"."provisioning_audit_events"."database_current_user")) > 0
          and length(btrim("dhoip"."provisioning_audit_events"."clerk_instance")) > 0
          and length(btrim("dhoip"."provisioning_audit_events"."deployment_instance")) > 0
          and length(btrim("dhoip"."provisioning_audit_events"."target_database")) > 0
          and length(btrim("dhoip"."provisioning_audit_events"."employee_number")) > 0
          and length(btrim("dhoip"."provisioning_audit_events"."environment")) > 0
          and length(btrim("dhoip"."provisioning_audit_events"."approval_reference")) > 0),
	CONSTRAINT "provisioning_audit_events_detail_object_check" CHECK (jsonb_typeof("dhoip"."provisioning_audit_events"."detail") = 'object'),
	CONSTRAINT "provisioning_audit_events_detail_no_pii_check" CHECK (not ("dhoip"."provisioning_audit_events"."detail" ? 'clerk_user_id')
          and not ("dhoip"."provisioning_audit_events"."detail" ? 'clerkUserId')
          and not ("dhoip"."provisioning_audit_events"."detail" ? 'email')
          and not ("dhoip"."provisioning_audit_events"."detail" ? 'token')
          and not ("dhoip"."provisioning_audit_events"."detail" ? 'receipt_token')
          and not ("dhoip"."provisioning_audit_events"."detail" ? 'receiptToken')
          and not ("dhoip"."provisioning_audit_events"."detail" ? 'password')
          and not ("dhoip"."provisioning_audit_events"."detail" ? 'database_url')
          and not ("dhoip"."provisioning_audit_events"."detail" ? 'databaseUrl'))
);
--> statement-breakpoint
ALTER TABLE "dhoip"."provisioning_audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."signing_keys" (
	"key_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purpose" text NOT NULL,
	"key_hex" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone,
	CONSTRAINT "signing_keys_purpose_check" CHECK ("dhoip"."signing_keys"."purpose" in ('provisioning-attestation', 'staff-write', 'provisioning-pii')),
	CONSTRAINT "signing_keys_key_check" CHECK ("dhoip"."signing_keys"."key_hex" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "dhoip"."signing_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."staff_write_nonces" (
	"nonce" text PRIMARY KEY NOT NULL,
	"key_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "staff_write_nonces_nonce_check" CHECK ("dhoip"."staff_write_nonces"."nonce" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "dhoip"."staff_write_nonces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."system_admin_provisioning_receipts" (
	"receipt_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_token_sha256" text NOT NULL,
	"target_clerk_user_hash" text NOT NULL,
	"target_email_hash" text NOT NULL,
	"target_clerk_user_id_enc" text,
	"target_email_enc" text,
	"first_name_enc" text,
	"last_name_enc" text,
	"pii_key_id" uuid NOT NULL,
	"clerk_instance" text NOT NULL,
	"deployment_instance" text NOT NULL,
	"target_database" text NOT NULL,
	"employee_number" text NOT NULL,
	"role_key" text NOT NULL,
	"environment" text NOT NULL,
	"approval_reference" text NOT NULL,
	"attestation_key_id" uuid NOT NULL,
	"attestation_nonce" text NOT NULL,
	"attestation_mac" text NOT NULL,
	"attestation_payload_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"consumed_employee_id" uuid,
	"consumed_by_session_user" text,
	"consumed_by_current_user" text,
	"expired_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"voided_reason" text,
	"voided_by_session_user" text,
	"voided_by_current_user" text,
	"redacted_at" timestamp with time zone,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_admin_provisioning_receipts_token_hash_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."receipt_token_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "system_admin_provisioning_receipts_clerk_hash_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."target_clerk_user_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "system_admin_provisioning_receipts_email_hash_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."target_email_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "system_admin_provisioning_receipts_attestation_nonce_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."attestation_nonce" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "system_admin_provisioning_receipts_attestation_mac_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."attestation_mac" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "system_admin_provisioning_receipts_attestation_payload_hash_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."attestation_payload_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "system_admin_provisioning_receipts_role_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."role_key" = 'system_admin'),
	CONSTRAINT "system_admin_provisioning_receipts_employee_number_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."employee_number" ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$'),
	CONSTRAINT "system_admin_provisioning_receipts_nonempty_check" CHECK (length(btrim("dhoip"."system_admin_provisioning_receipts"."clerk_instance")) > 0
          and length(btrim("dhoip"."system_admin_provisioning_receipts"."deployment_instance")) > 0
          and length(btrim("dhoip"."system_admin_provisioning_receipts"."target_database")) > 0
          and length(btrim("dhoip"."system_admin_provisioning_receipts"."environment")) > 0
          and length(btrim("dhoip"."system_admin_provisioning_receipts"."approval_reference")) > 0),
	CONSTRAINT "system_admin_provisioning_receipts_consumed_pair_check" CHECK (("dhoip"."system_admin_provisioning_receipts"."consumed_at" is null) = ("dhoip"."system_admin_provisioning_receipts"."consumed_employee_id" is null)
          and ("dhoip"."system_admin_provisioning_receipts"."consumed_at" is null or (
            length(btrim("dhoip"."system_admin_provisioning_receipts"."consumed_by_session_user")) > 0
            and length(btrim("dhoip"."system_admin_provisioning_receipts"."consumed_by_current_user")) > 0
          ))),
	CONSTRAINT "system_admin_provisioning_receipts_terminal_state_check" CHECK (num_nonnulls("dhoip"."system_admin_provisioning_receipts"."consumed_at", "dhoip"."system_admin_provisioning_receipts"."expired_at", "dhoip"."system_admin_provisioning_receipts"."voided_at") <= 1),
	CONSTRAINT "system_admin_provisioning_receipts_voided_pair_check" CHECK (("dhoip"."system_admin_provisioning_receipts"."voided_at" is null
            and "dhoip"."system_admin_provisioning_receipts"."voided_reason" is null
            and "dhoip"."system_admin_provisioning_receipts"."voided_by_session_user" is null
            and "dhoip"."system_admin_provisioning_receipts"."voided_by_current_user" is null)
          or ("dhoip"."system_admin_provisioning_receipts"."voided_at" is not null
            and length(btrim("dhoip"."system_admin_provisioning_receipts"."voided_reason")) > 0
            and length(btrim("dhoip"."system_admin_provisioning_receipts"."voided_by_session_user")) > 0
            and length(btrim("dhoip"."system_admin_provisioning_receipts"."voided_by_current_user")) > 0)),
	CONSTRAINT "system_admin_provisioning_receipts_redaction_check" CHECK (("dhoip"."system_admin_provisioning_receipts"."redacted_at" is null
            and "dhoip"."system_admin_provisioning_receipts"."target_clerk_user_id_enc" is not null
            and "dhoip"."system_admin_provisioning_receipts"."target_email_enc" is not null
            and "dhoip"."system_admin_provisioning_receipts"."first_name_enc" is not null
            and "dhoip"."system_admin_provisioning_receipts"."last_name_enc" is not null)
          or ("dhoip"."system_admin_provisioning_receipts"."redacted_at" is not null
            and "dhoip"."system_admin_provisioning_receipts"."target_clerk_user_id_enc" is null
            and "dhoip"."system_admin_provisioning_receipts"."target_email_enc" is null
            and "dhoip"."system_admin_provisioning_receipts"."first_name_enc" is null
            and "dhoip"."system_admin_provisioning_receipts"."last_name_enc" is null)),
	CONSTRAINT "system_admin_provisioning_receipts_expiry_check" CHECK ("dhoip"."system_admin_provisioning_receipts"."expires_at" > "dhoip"."system_admin_provisioning_receipts"."created_at"),
	CONSTRAINT "system_admin_provisioning_receipts_evidence_object_check" CHECK (jsonb_typeof("dhoip"."system_admin_provisioning_receipts"."evidence") = 'object')
);
--> statement-breakpoint
ALTER TABLE "dhoip"."system_admin_provisioning_receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."protected_employees" ADD CONSTRAINT "protected_employees_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."provisioning_audit_events" ADD CONSTRAINT "provisioning_audit_events_receipt_id_system_admin_provisioning_receipts_receipt_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "dhoip"."system_admin_provisioning_receipts"("receipt_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."provisioning_audit_events" ADD CONSTRAINT "provisioning_audit_events_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."staff_write_nonces" ADD CONSTRAINT "staff_write_nonces_key_id_signing_keys_key_id_fk" FOREIGN KEY ("key_id") REFERENCES "dhoip"."signing_keys"("key_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."system_admin_provisioning_receipts" ADD CONSTRAINT "system_admin_provisioning_receipts_pii_key_id_signing_keys_key_id_fk" FOREIGN KEY ("pii_key_id") REFERENCES "dhoip"."signing_keys"("key_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."system_admin_provisioning_receipts" ADD CONSTRAINT "system_admin_provisioning_receipts_attestation_key_id_signing_keys_key_id_fk" FOREIGN KEY ("attestation_key_id") REFERENCES "dhoip"."signing_keys"("key_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."system_admin_provisioning_receipts" ADD CONSTRAINT "system_admin_provisioning_receipts_consumed_employee_id_employees_id_fk" FOREIGN KEY ("consumed_employee_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "provisioning_audit_events_receipt_event_key" ON "dhoip"."provisioning_audit_events" USING btree ("receipt_id","event_type");--> statement-breakpoint
CREATE INDEX "provisioning_audit_events_employee_at_idx" ON "dhoip"."provisioning_audit_events" USING btree ("employee_id","created_at");--> statement-breakpoint
CREATE INDEX "signing_keys_purpose_active_idx" ON "dhoip"."signing_keys" USING btree ("purpose","active");--> statement-breakpoint
CREATE INDEX "staff_write_nonces_expires_idx" ON "dhoip"."staff_write_nonces" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "system_admin_provisioning_receipts_token_key" ON "dhoip"."system_admin_provisioning_receipts" USING btree ("receipt_token_sha256");--> statement-breakpoint
CREATE UNIQUE INDEX "system_admin_provisioning_receipts_attestation_nonce_key" ON "dhoip"."system_admin_provisioning_receipts" USING btree ("attestation_nonce");--> statement-breakpoint
CREATE INDEX "system_admin_provisioning_receipts_target_idx" ON "dhoip"."system_admin_provisioning_receipts" USING btree ("target_clerk_user_hash");--> statement-breakpoint
CREATE INDEX "system_admin_provisioning_receipts_employee_number_idx" ON "dhoip"."system_admin_provisioning_receipts" USING btree ("employee_number");--> statement-breakpoint
CREATE UNIQUE INDEX "system_admin_provisioning_receipts_active_target_key" ON "dhoip"."system_admin_provisioning_receipts" USING btree ("target_clerk_user_hash") WHERE "dhoip"."system_admin_provisioning_receipts"."consumed_at" is null and "dhoip"."system_admin_provisioning_receipts"."expired_at" is null and "dhoip"."system_admin_provisioning_receipts"."voided_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "system_admin_provisioning_receipts_active_employee_number_key" ON "dhoip"."system_admin_provisioning_receipts" USING btree ("employee_number") WHERE "dhoip"."system_admin_provisioning_receipts"."consumed_at" is null and "dhoip"."system_admin_provisioning_receipts"."expired_at" is null and "dhoip"."system_admin_provisioning_receipts"."voided_at" is null;--> statement-breakpoint
CREATE POLICY "deployment_identity_owner_provision" ON "dhoip"."deployment_identity" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "protected_employees_owner_provision" ON "dhoip"."protected_employees" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "provisioning_audit_events_owner_provision" ON "dhoip"."provisioning_audit_events" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "signing_keys_owner_provision" ON "dhoip"."signing_keys" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "staff_write_nonces_owner_provision" ON "dhoip"."staff_write_nonces" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "system_admin_provisioning_receipts_owner_provision" ON "dhoip"."system_admin_provisioning_receipts" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "dhoip"."deployment_identity" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dhoip"."protected_employees" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dhoip"."signing_keys" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dhoip"."staff_write_nonces" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dhoip"."system_admin_provisioning_receipts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dhoip"."provisioning_audit_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE FUNCTION dhoip.hmac_sha256(p_data bytea, p_key_hex text)
RETURNS bytea
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_result bytea;
BEGIN
  IF p_key_hex IS NULL OR p_key_hex !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid HMAC key.';
  END IF;
  IF to_regprocedure('extensions.hmac(bytea,bytea,text)') IS NOT NULL THEN
    EXECUTE 'select extensions.hmac($1, decode($2, ''hex''), ''sha256'')'
      INTO v_result USING p_data, p_key_hex;
  ELSIF to_regprocedure('public.hmac(bytea,bytea,text)') IS NOT NULL THEN
    EXECUTE 'select public.hmac($1, decode($2, ''hex''), ''sha256'')'
      INTO v_result USING p_data, p_key_hex;
  ELSE
    RAISE EXCEPTION USING errcode = '55000',
      message = 'pgcrypto hmac is required; install pgcrypto in the extensions schema.';
  END IF;
  RETURN v_result;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.pgp_encrypt(p_text text, p_key_hex text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_result text;
BEGIN
  IF p_text IS NULL OR p_key_hex IS NULL OR p_key_hex !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid PII encryption input.';
  END IF;
  IF to_regprocedure('extensions.pgp_sym_encrypt(text,text)') IS NOT NULL THEN
    EXECUTE 'select encode(extensions.pgp_sym_encrypt($1, $2), ''base64'')'
      INTO v_result USING p_text, p_key_hex;
  ELSIF to_regprocedure('public.pgp_sym_encrypt(text,text)') IS NOT NULL THEN
    EXECUTE 'select encode(public.pgp_sym_encrypt($1, $2), ''base64'')'
      INTO v_result USING p_text, p_key_hex;
  ELSE
    RAISE EXCEPTION USING errcode = '55000',
      message = 'pgcrypto symmetric encryption is required; install pgcrypto in the extensions schema.';
  END IF;
  RETURN v_result;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.pgp_decrypt(p_text text, p_key_hex text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_result text;
BEGIN
  IF p_text IS NULL OR p_key_hex IS NULL OR p_key_hex !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid PII decryption input.';
  END IF;
  IF to_regprocedure('extensions.pgp_sym_decrypt(bytea,text)') IS NOT NULL THEN
    EXECUTE 'select extensions.pgp_sym_decrypt(decode($1, ''base64''), $2)'
      INTO v_result USING p_text, p_key_hex;
  ELSIF to_regprocedure('public.pgp_sym_decrypt(bytea,text)') IS NOT NULL THEN
    EXECUTE 'select public.pgp_sym_decrypt(decode($1, ''base64''), $2)'
      INTO v_result USING p_text, p_key_hex;
  ELSE
    RAISE EXCEPTION USING errcode = '55000',
      message = 'pgcrypto symmetric decryption is required; install pgcrypto in the extensions schema.';
  END IF;
  RETURN v_result;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.ensure_signing_key(
  p_key_id uuid,
  p_purpose text,
  p_key_hex text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_existing dhoip.signing_keys%ROWTYPE;
BEGIN
  IF p_key_id IS NULL
     OR p_purpose NOT IN ('provisioning-attestation', 'provisioning-pii', 'staff-write')
     OR p_key_hex IS NULL
     OR p_key_hex !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid signing key initialization.';
  END IF;

  SELECT * INTO v_existing
  FROM dhoip.signing_keys
  WHERE key_id = p_key_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.purpose IS DISTINCT FROM p_purpose
       OR v_existing.key_hex IS DISTINCT FROM p_key_hex
       OR NOT v_existing.active THEN
      RAISE EXCEPTION USING errcode = '22023',
        message = 'Signing key already exists with conflicting purpose, material, or state.';
    END IF;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM dhoip.signing_keys k
    WHERE k.key_hex = p_key_hex
      AND k.key_id <> p_key_id
  ) THEN
    RAISE EXCEPTION USING errcode = '22023',
      message = 'Signing key material must be unique per purpose.';
  END IF;

  BEGIN
    INSERT INTO dhoip.signing_keys (key_id, purpose, key_hex, active)
    VALUES (p_key_id, p_purpose, p_key_hex, true);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION USING errcode = '22023',
      message = 'Signing key initialization conflicted with another insert.';
  END;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.verify_signed_payload(
  p_payload text,
  p_mac text,
  p_purpose text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_payload jsonb;
  v_key dhoip.signing_keys%ROWTYPE;
  v_expected text;
BEGIN
  IF p_payload IS NULL
     OR length(p_payload) > 32768
     OR p_mac IS NULL
     OR p_mac !~ '^[0-9a-f]{64}$'
     OR p_purpose IS NULL THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid signed payload.';
  END IF;
  BEGIN
    v_payload := p_payload::jsonb;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Signed payload is not valid JSON.';
  END;
  IF (v_payload->>'purpose') IS DISTINCT FROM p_purpose THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Signed payload purpose mismatch.';
  END IF;
  BEGIN
    SELECT * INTO v_key
    FROM dhoip.signing_keys k
    WHERE k.key_id = (v_payload->>'key_id')::uuid
      AND k.purpose = p_purpose
      AND k.active = true;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Signed payload key identifier is invalid.';
  END;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'Signing key is unknown, inactive or has the wrong purpose.';
  END IF;
  v_expected := pg_catalog.encode(
    dhoip.hmac_sha256(pg_catalog.convert_to(p_payload, 'UTF8'), v_key.key_hex),
    'hex'
  );
  IF pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(lower(p_mac), 'UTF8')), 'hex')
     <> pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_expected, 'UTF8')), 'hex') THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'Signed payload verification failed.';
  END IF;
  RETURN v_payload;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.employee_has_permission(p_employee_id uuid, p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM dhoip.employees e
    JOIN dhoip.employee_roles er
      ON er.employee_id = e.id
     AND er.revoked_at IS NULL
    JOIN dhoip.roles r
      ON r.id = er.role_id
     AND r.active = true
    JOIN dhoip.role_permissions rp
      ON rp.role_id = r.id
    WHERE e.id = p_employee_id
      AND e.status = 'active'
      AND rp.permission_key = p_permission
  );
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.is_protected_employee(p_employee_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM dhoip.protected_employees p WHERE p.employee_id = p_employee_id
  );
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.employee_has_active_system_admin(p_employee_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM dhoip.employee_roles er
    JOIN dhoip.roles r ON r.id = er.role_id
    WHERE er.employee_id = p_employee_id
      AND er.revoked_at IS NULL
      AND r.key = 'system_admin'
      AND r.active = true
  );
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.append_provisioning_audit(
  p_event_type text,
  p_receipt_id uuid,
  p_employee_id uuid,
  p_actor_reference text,
  p_clerk_hash text,
  p_email_hash text,
  p_clerk_instance text,
  p_deployment_instance text,
  p_target_database text,
  p_employee_number text,
  p_environment text,
  p_approval_reference text,
  p_before_hash text,
  p_after_hash text,
  p_detail jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO dhoip.provisioning_audit_events (
    event_type,
    receipt_id,
    employee_id,
    actor_type,
    actor_reference,
    database_session_user,
    database_current_user,
    clerk_user_hash,
    email_hash,
    clerk_instance,
    deployment_instance,
    target_database,
    employee_number,
    role_key,
    environment,
    approval_reference,
    before_state_hash,
    after_state_hash,
    detail
  ) VALUES (
    p_event_type,
    p_receipt_id,
    p_employee_id,
    'service',
    p_actor_reference,
    session_user::text,
    current_user::text,
    p_clerk_hash,
    p_email_hash,
    p_clerk_instance,
    p_deployment_instance,
    p_target_database,
    p_employee_number,
    'system_admin',
    p_environment,
    p_approval_reference,
    p_before_hash,
    p_after_hash,
    coalesce(p_detail, '{}'::jsonb)
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.expire_matching_receipts(
  p_target_hash text,
  p_employee_number text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_rec dhoip.system_admin_provisioning_receipts%ROWTYPE;
  v_hash text;
BEGIN
  FOR v_rec IN
    SELECT *
    FROM dhoip.system_admin_provisioning_receipts r
    WHERE r.consumed_at IS NULL
      AND r.expired_at IS NULL
      AND r.voided_at IS NULL
      AND r.expires_at <= clock_timestamp()
      AND (r.target_clerk_user_hash = p_target_hash OR r.employee_number = p_employee_number)
    FOR UPDATE
  LOOP
    UPDATE dhoip.system_admin_provisioning_receipts
    SET expired_at = clock_timestamp()
    WHERE receipt_id = v_rec.receipt_id
      AND consumed_at IS NULL
      AND expired_at IS NULL
      AND voided_at IS NULL;
    v_hash := pg_catalog.encode(
      pg_catalog.sha256(pg_catalog.convert_to('expired:' || v_rec.receipt_id::text, 'UTF8')),
      'hex'
    );
    PERFORM dhoip.append_provisioning_audit(
      'receipt.expired',
      v_rec.receipt_id,
      NULL,
      v_rec.approval_reference,
      v_rec.target_clerk_user_hash,
      v_rec.target_email_hash,
      v_rec.clerk_instance,
      v_rec.deployment_instance,
      v_rec.target_database,
      v_rec.employee_number,
      v_rec.environment,
      v_rec.approval_reference,
      v_hash,
      v_hash,
      jsonb_build_object('receipt_id', v_rec.receipt_id, 'reason', 'expired')
    );
  END LOOP;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.enforce_privileged_employee_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
BEGIN
  IF current_user = 'dhoip_owner' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION USING errcode = '42501',
    message = 'Direct staff table writes are not permitted; use the controlled staff write path.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER employees_controlled_write_guard
BEFORE INSERT OR UPDATE OR DELETE ON dhoip.employees
FOR EACH ROW EXECUTE FUNCTION dhoip.enforce_privileged_employee_write();
--> statement-breakpoint
CREATE TRIGGER employee_roles_controlled_write_guard
BEFORE INSERT OR UPDATE OR DELETE ON dhoip.employee_roles
FOR EACH ROW EXECUTE FUNCTION dhoip.enforce_privileged_employee_write();
--> statement-breakpoint
CREATE TRIGGER employee_departments_controlled_write_guard
BEFORE INSERT OR UPDATE OR DELETE ON dhoip.employee_departments
FOR EACH ROW EXECUTE FUNCTION dhoip.enforce_privileged_employee_write();
--> statement-breakpoint
CREATE TRIGGER protected_employees_controlled_write_guard
BEFORE INSERT OR UPDATE OR DELETE ON dhoip.protected_employees
FOR EACH ROW EXECUTE FUNCTION dhoip.enforce_privileged_employee_write();
--> statement-breakpoint
CREATE FUNCTION dhoip.block_provisioning_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION USING errcode = '55000', message = 'provisioning_audit_events is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER provisioning_audit_events_no_update_delete
BEFORE UPDATE OR DELETE ON dhoip.provisioning_audit_events
FOR EACH ROW EXECUTE FUNCTION dhoip.block_provisioning_audit_mutation();
--> statement-breakpoint
CREATE TRIGGER provisioning_audit_events_no_truncate
BEFORE TRUNCATE ON dhoip.provisioning_audit_events
FOR EACH STATEMENT EXECUTE FUNCTION dhoip.block_provisioning_audit_mutation();
--> statement-breakpoint
CREATE FUNCTION dhoip.enforce_receipt_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
BEGIN
  IF OLD.consumed_at IS NOT NULL OR OLD.expired_at IS NOT NULL OR OLD.voided_at IS NOT NULL THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Terminal provisioning receipts are immutable.';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.receipt_token_sha256,
    NEW.target_clerk_user_hash,
    NEW.target_email_hash,
    NEW.pii_key_id,
    NEW.clerk_instance,
    NEW.deployment_instance,
    NEW.target_database,
    NEW.employee_number,
    NEW.role_key,
    NEW.environment,
    NEW.approval_reference,
    NEW.attestation_key_id,
    NEW.attestation_nonce,
    NEW.attestation_mac,
    NEW.attestation_payload_hash,
    NEW.expires_at,
    NEW.created_at,
    NEW.evidence
  ) IS DISTINCT FROM ROW(
    OLD.receipt_token_sha256,
    OLD.target_clerk_user_hash,
    OLD.target_email_hash,
    OLD.pii_key_id,
    OLD.clerk_instance,
    OLD.deployment_instance,
    OLD.target_database,
    OLD.employee_number,
    OLD.role_key,
    OLD.environment,
    OLD.approval_reference,
    OLD.attestation_key_id,
    OLD.attestation_nonce,
    OLD.attestation_mac,
    OLD.attestation_payload_hash,
    OLD.expires_at,
    OLD.created_at,
    OLD.evidence
  ) THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning receipt binding is immutable.';
  END IF;

  IF NEW.consumed_at IS NOT NULL THEN
    IF NEW.expired_at IS NOT NULL
       OR NEW.voided_at IS NOT NULL
       OR NEW.consumed_employee_id IS NULL
       OR NEW.consumed_by_session_user IS NULL
       OR NEW.consumed_by_current_user IS NULL THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Invalid receipt consumption transition.';
    END IF;
    IF NEW.redacted_at IS NOT NULL THEN
      IF NEW.target_clerk_user_id_enc IS NOT NULL
         OR NEW.target_email_enc IS NOT NULL
         OR NEW.first_name_enc IS NOT NULL
         OR NEW.last_name_enc IS NOT NULL THEN
        RAISE EXCEPTION USING errcode = '55000', message = 'Redacted receipts must not retain encrypted PII.';
      END IF;
    ELSE
      IF NEW.target_clerk_user_id_enc IS DISTINCT FROM OLD.target_clerk_user_id_enc
         OR NEW.target_email_enc IS DISTINCT FROM OLD.target_email_enc
         OR NEW.first_name_enc IS DISTINCT FROM OLD.first_name_enc
         OR NEW.last_name_enc IS DISTINCT FROM OLD.last_name_enc THEN
        RAISE EXCEPTION USING errcode = '55000', message = 'Receipt PII is immutable before redaction.';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.expired_at IS NOT NULL THEN
    IF NEW.voided_at IS NOT NULL
       OR NEW.redacted_at IS NOT NULL
       OR NEW.target_clerk_user_id_enc IS DISTINCT FROM OLD.target_clerk_user_id_enc
       OR NEW.target_email_enc IS DISTINCT FROM OLD.target_email_enc
       OR NEW.first_name_enc IS DISTINCT FROM OLD.first_name_enc
       OR NEW.last_name_enc IS DISTINCT FROM OLD.last_name_enc THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Invalid receipt expiry transition.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.voided_at IS NOT NULL THEN
    IF NEW.redacted_at IS NOT NULL
       OR NEW.target_clerk_user_id_enc IS DISTINCT FROM OLD.target_clerk_user_id_enc
       OR NEW.target_email_enc IS DISTINCT FROM OLD.target_email_enc
       OR NEW.first_name_enc IS DISTINCT FROM OLD.first_name_enc
       OR NEW.last_name_enc IS DISTINCT FROM OLD.last_name_enc THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Invalid receipt void transition.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Only receipt lifecycle transitions are permitted.';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER system_admin_provisioning_receipts_lifecycle
BEFORE UPDATE ON dhoip.system_admin_provisioning_receipts
FOR EACH ROW EXECUTE FUNCTION dhoip.enforce_receipt_lifecycle();
--> statement-breakpoint
CREATE FUNCTION dhoip.issue_system_admin_receipt(
  p_payload text,
  p_mac text
)
RETURNS TABLE(out_receipt_id uuid, out_receipt_token text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_payload jsonb;
  v_operation text;
  v_target text;
  v_email text;
  v_first text;
  v_last text;
  v_clerk_instance text;
  v_deployment_instance text;
  v_environment text;
  v_employee_number text;
  v_approval_reference text;
  v_nonce text;
  v_key_id uuid;
  v_issued_at timestamptz;
  v_expires_at timestamptz;
  v_deployment dhoip.deployment_identity%ROWTYPE;
  v_pii_key dhoip.signing_keys%ROWTYPE;
  v_role_id uuid;
  v_clerk_hash text;
  v_email_hash text;
  v_token text;
  v_token_hash text;
  v_receipt_id uuid;
  v_payload_hash text;
  v_clerk_enc text;
  v_email_enc text;
  v_first_enc text;
  v_last_enc text;
BEGIN
  v_payload := dhoip.verify_signed_payload(p_payload, p_mac, 'provisioning-attestation');
  IF (v_payload->>'version') IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Unsupported attestation version.';
  END IF;
  v_operation := v_payload->>'operation';
  IF v_operation IS DISTINCT FROM 'employee.system_admin.provision' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Unsupported provisioning operation.';
  END IF;
  v_target := v_payload->>'target_clerk_user_id';
  v_email := v_payload->>'target_email';
  v_first := v_payload->>'first_name';
  v_last := v_payload->>'last_name';
  v_clerk_instance := v_payload->>'clerk_instance';
  v_deployment_instance := v_payload->>'deployment_instance';
  v_environment := v_payload->>'environment';
  v_employee_number := v_payload->>'employee_number';
  v_approval_reference := v_payload->>'approval_reference';
  v_nonce := v_payload->>'nonce';

  IF v_target IS NULL OR v_target !~ '^user_[A-Za-z0-9_-]{1,128}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid Clerk user identifier.';
  END IF;
  IF v_email IS NULL OR length(btrim(v_email)) = 0 OR position('@' in v_email) = 0 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid verified email.';
  END IF;
  IF v_first IS NULL OR v_last IS NULL
     OR length(btrim(v_first)) + length(btrim(v_last)) = 0 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'A display name is required.';
  END IF;
  IF v_clerk_instance IS NULL OR length(btrim(v_clerk_instance)) = 0
     OR v_deployment_instance IS NULL OR length(btrim(v_deployment_instance)) = 0
     OR v_environment IS NULL OR length(btrim(v_environment)) = 0 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Clerk and deployment bindings are required.';
  END IF;
  IF v_employee_number IS NULL
     OR v_employee_number !~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid employee number.';
  END IF;
  IF v_approval_reference IS NULL OR length(btrim(v_approval_reference)) = 0 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'An approval reference is required.';
  END IF;
  IF v_nonce IS NULL OR v_nonce !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid attestation nonce.';
  END IF;
  BEGIN
    v_key_id := (v_payload->>'key_id')::uuid;
    v_issued_at := (v_payload->>'issued_at')::timestamptz;
    v_expires_at := (v_payload->>'expires_at')::timestamptz;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid attestation timestamp or key.';
  END;
  IF v_issued_at IS NULL OR v_expires_at IS NULL THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Attestation timestamps are required.';
  END IF;
  IF v_issued_at < clock_timestamp() - interval '5 minutes'
     OR v_issued_at > clock_timestamp() + interval '5 minutes' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Attestation is outside the accepted clock window.';
  END IF;
  IF v_expires_at <= clock_timestamp()
     OR v_expires_at > v_issued_at + interval '15 minutes' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Attestation expiry is invalid.';
  END IF;

  SELECT * INTO v_deployment
  FROM dhoip.deployment_identity d
  WHERE d.singleton = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Deployment identity is not configured.';
  END IF;
  IF v_clerk_instance IS DISTINCT FROM v_deployment.clerk_instance
     OR v_deployment_instance IS DISTINCT FROM v_deployment.instance_id
     OR v_environment IS DISTINCT FROM v_deployment.environment THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Attestation does not match this deployment.';
  END IF;

  SELECT * INTO v_pii_key
  FROM dhoip.signing_keys k
  WHERE k.purpose = 'provisioning-pii' AND k.active = true
  ORDER BY k.created_at DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'An active provisioning PII key is required.';
  END IF;

  SELECT r.id INTO v_role_id
  FROM dhoip.roles r
  WHERE r.key = 'system_admin' AND r.active = true
  LIMIT 1;
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'The active system_admin role is missing.';
  END IF;

  v_clerk_hash := pg_catalog.encode(
    dhoip.hmac_sha256(pg_catalog.convert_to(v_target, 'UTF8'), v_pii_key.key_hex),
    'hex'
  );
  v_email_hash := pg_catalog.encode(
    dhoip.hmac_sha256(pg_catalog.convert_to(v_email, 'UTF8'), v_pii_key.key_hex),
    'hex'
  );

  PERFORM pg_advisory_xact_lock(hashtext(v_clerk_hash), hashtext(v_employee_number));
  PERFORM dhoip.expire_matching_receipts(v_clerk_hash, v_employee_number);

  IF EXISTS (
    SELECT 1 FROM dhoip.employees e WHERE e.clerk_user_id = v_target
  ) THEN
    RAISE EXCEPTION USING errcode = '23505', message = 'That Clerk identity is already linked to an employee.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM dhoip.employees e WHERE e.employee_number = v_employee_number
  ) THEN
    RAISE EXCEPTION USING errcode = '23505', message = 'That employee number is already in use.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM dhoip.system_admin_provisioning_receipts r
    WHERE r.consumed_at IS NULL
      AND r.expired_at IS NULL
      AND r.voided_at IS NULL
      AND (r.target_clerk_user_hash = v_clerk_hash OR r.employee_number = v_employee_number)
  ) THEN
    RAISE EXCEPTION USING errcode = '23505', message = 'An active receipt already exists for that target.';
  END IF;

  v_token := replace(gen_random_uuid()::text, '-', '')
    || replace(gen_random_uuid()::text, '-', '');
  v_token_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_token, 'UTF8')),
    'hex'
  );
  v_payload_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(p_payload, 'UTF8')),
    'hex'
  );
  v_clerk_enc := dhoip.pgp_encrypt(v_target, v_pii_key.key_hex);
  v_email_enc := dhoip.pgp_encrypt(v_email, v_pii_key.key_hex);
  v_first_enc := dhoip.pgp_encrypt(v_first, v_pii_key.key_hex);
  v_last_enc := dhoip.pgp_encrypt(v_last, v_pii_key.key_hex);

  INSERT INTO dhoip.system_admin_provisioning_receipts (
    receipt_token_sha256,
    target_clerk_user_hash,
    target_email_hash,
    target_clerk_user_id_enc,
    target_email_enc,
    first_name_enc,
    last_name_enc,
    pii_key_id,
    clerk_instance,
    deployment_instance,
    target_database,
    employee_number,
    role_key,
    environment,
    approval_reference,
    attestation_key_id,
    attestation_nonce,
    attestation_mac,
    attestation_payload_hash,
    expires_at,
    evidence
  ) VALUES (
    v_token_hash,
    v_clerk_hash,
    v_email_hash,
    v_clerk_enc,
    v_email_enc,
    v_first_enc,
    v_last_enc,
    v_pii_key.key_id,
    v_clerk_instance,
    v_deployment_instance,
    current_database(),
    v_employee_number,
    'system_admin',
    v_environment,
    v_approval_reference,
    v_key_id,
    v_nonce,
    lower(p_mac),
    v_payload_hash,
    v_expires_at,
    jsonb_build_object(
      'attestation_verified', true,
      'attestation_key_id', v_key_id,
      'attestation_nonce', v_nonce,
      'payload_hash', v_payload_hash,
      'pii_key_id', v_pii_key.key_id
    )
  )
  RETURNING receipt_id INTO v_receipt_id;

  PERFORM dhoip.append_provisioning_audit(
    'receipt.issued',
    v_receipt_id,
    NULL,
    v_approval_reference,
    v_clerk_hash,
    v_email_hash,
    v_clerk_instance,
    v_deployment_instance,
    current_database(),
    v_employee_number,
    v_environment,
    v_approval_reference,
    v_payload_hash,
    v_payload_hash,
    jsonb_build_object(
      'receipt_id', v_receipt_id,
      'attestation_verified', true,
      'attestation_key_id', v_key_id,
      'attestation_nonce', v_nonce,
      'payload_hash', v_payload_hash,
      'pii_key_id', v_pii_key.key_id,
      'expires_at', v_expires_at
    )
  );

  RETURN QUERY SELECT v_receipt_id, v_token;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.provision_system_admin(p_token_hash text)
RETURNS TABLE(out_employee_id uuid, out_audit_event_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_receipt dhoip.system_admin_provisioning_receipts%ROWTYPE;
  v_deployment dhoip.deployment_identity%ROWTYPE;
  v_pii_key dhoip.signing_keys%ROWTYPE;
  v_role_id uuid;
  v_target text;
  v_email text;
  v_first text;
  v_last text;
  v_employee_id uuid;
  v_audit_id uuid;
  v_rows integer;
  v_before_hash text;
  v_after_hash text;
  v_after_state jsonb;
  v_redacted_hash text;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid receipt token hash.';
  END IF;

  SELECT * INTO v_receipt
  FROM dhoip.system_admin_provisioning_receipts r
  WHERE r.receipt_token_sha256 = p_token_hash
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = 'P0002', message = 'Provisioning receipt not found.';
  END IF;
  IF v_receipt.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning receipt has already been consumed.';
  END IF;
  IF v_receipt.voided_at IS NOT NULL THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning receipt has been voided.';
  END IF;
  IF v_receipt.expired_at IS NOT NULL OR v_receipt.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning receipt has expired.';
  END IF;
  IF v_receipt.role_key IS DISTINCT FROM 'system_admin' THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Receipt role is not system_admin.';
  END IF;

  SELECT * INTO v_deployment
  FROM dhoip.deployment_identity d
  WHERE d.singleton = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Deployment identity is not configured.';
  END IF;
  IF v_receipt.clerk_instance IS DISTINCT FROM v_deployment.clerk_instance
     OR v_receipt.deployment_instance IS DISTINCT FROM v_deployment.instance_id
     OR v_receipt.target_database IS DISTINCT FROM current_database()
     OR v_receipt.environment IS DISTINCT FROM v_deployment.environment THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Receipt does not belong to this deployment.';
  END IF;

  SELECT * INTO v_pii_key
  FROM dhoip.signing_keys k
  WHERE k.key_id = v_receipt.pii_key_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'The receipt PII key is missing.';
  END IF;

  v_target := dhoip.pgp_decrypt(v_receipt.target_clerk_user_id_enc, v_pii_key.key_hex);
  v_email := dhoip.pgp_decrypt(v_receipt.target_email_enc, v_pii_key.key_hex);
  v_first := dhoip.pgp_decrypt(v_receipt.first_name_enc, v_pii_key.key_hex);
  v_last := dhoip.pgp_decrypt(v_receipt.last_name_enc, v_pii_key.key_hex);

  IF pg_catalog.encode(dhoip.hmac_sha256(pg_catalog.convert_to(v_target, 'UTF8'), v_pii_key.key_hex), 'hex')
       IS DISTINCT FROM v_receipt.target_clerk_user_hash
     OR pg_catalog.encode(dhoip.hmac_sha256(pg_catalog.convert_to(v_email, 'UTF8'), v_pii_key.key_hex), 'hex')
       IS DISTINCT FROM v_receipt.target_email_hash THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Receipt PII integrity check failed.';
  END IF;

  SELECT r.id INTO v_role_id
  FROM dhoip.roles r
  WHERE r.key = 'system_admin' AND r.active = true
  LIMIT 1;
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'The active system_admin role is missing.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM dhoip.employees e WHERE e.clerk_user_id = v_target
  ) THEN
    RAISE EXCEPTION USING errcode = '23505', message = 'That Clerk identity is already linked to an employee.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM dhoip.employees e WHERE e.employee_number = v_receipt.employee_number
  ) THEN
    RAISE EXCEPTION USING errcode = '23505', message = 'That employee number is already in use.';
  END IF;

  v_before_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(
      jsonb_build_object('state', 'absent', 'employee_number', v_receipt.employee_number)::text,
      'UTF8'
    )),
    'hex'
  );

  INSERT INTO dhoip.employees (
    clerk_user_id,
    employee_number,
    first_name,
    last_name,
    email,
    status
  ) VALUES (
    v_target,
    v_receipt.employee_number,
    v_first,
    v_last,
    v_email,
    'active'
  )
  RETURNING id INTO v_employee_id;

  INSERT INTO dhoip.employee_roles (employee_id, role_id)
  VALUES (v_employee_id, v_role_id);

  v_after_state := jsonb_build_object(
    'employee_id', v_employee_id,
    'employee_number', v_receipt.employee_number,
    'clerk_user_hash', v_receipt.target_clerk_user_hash,
    'status', 'active',
    'roles', jsonb_build_array(jsonb_build_object('key', 'system_admin', 'active', true))
  );
  v_after_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_after_state::text, 'UTF8')),
    'hex'
  );

  v_audit_id := dhoip.append_provisioning_audit(
    'employee.system_admin.provisioned',
    v_receipt.receipt_id,
    v_employee_id,
    v_receipt.approval_reference,
    v_receipt.target_clerk_user_hash,
    v_receipt.target_email_hash,
    v_receipt.clerk_instance,
    v_receipt.deployment_instance,
    current_database(),
    v_receipt.employee_number,
    v_receipt.environment,
    v_receipt.approval_reference,
    v_before_hash,
    v_after_hash,
    jsonb_build_object(
      'receipt_id', v_receipt.receipt_id,
      'employee_id', v_employee_id,
      'role_key', 'system_admin',
      'attestation_key_id', v_receipt.attestation_key_id,
      'attestation_nonce', v_receipt.attestation_nonce,
      'attestation_verified', true
    )
  );

  UPDATE dhoip.system_admin_provisioning_receipts
  SET consumed_at = clock_timestamp(),
      consumed_employee_id = v_employee_id,
      consumed_by_session_user = session_user::text,
      consumed_by_current_user = current_user::text,
      redacted_at = clock_timestamp(),
      target_clerk_user_id_enc = NULL,
      target_email_enc = NULL,
      first_name_enc = NULL,
      last_name_enc = NULL
  WHERE receipt_id = v_receipt.receipt_id
    AND consumed_at IS NULL
    AND expired_at IS NULL
    AND voided_at IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Receipt consumption did not update exactly one row.';
  END IF;

  v_redacted_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to('redacted:' || v_receipt.receipt_id::text, 'UTF8')),
    'hex'
  );
  PERFORM dhoip.append_provisioning_audit(
    'receipt.redacted',
    v_receipt.receipt_id,
    v_employee_id,
    v_receipt.approval_reference,
    v_receipt.target_clerk_user_hash,
    v_receipt.target_email_hash,
    v_receipt.clerk_instance,
    v_receipt.deployment_instance,
    current_database(),
    v_receipt.employee_number,
    v_receipt.environment,
    v_receipt.approval_reference,
    v_redacted_hash,
    v_redacted_hash,
    jsonb_build_object(
      'receipt_id', v_receipt.receipt_id,
      'employee_id', v_employee_id,
      'reason', 'consumed'
    )
  );

  RETURN QUERY SELECT v_employee_id, v_audit_id;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.void_system_admin_receipt(
  p_token_hash text,
  p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_receipt dhoip.system_admin_provisioning_receipts%ROWTYPE;
  v_hash text;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid receipt token hash.';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 OR length(p_reason) > 500 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'A void reason is required.';
  END IF;

  SELECT * INTO v_receipt
  FROM dhoip.system_admin_provisioning_receipts r
  WHERE r.receipt_token_sha256 = p_token_hash
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = 'P0002', message = 'Provisioning receipt not found.';
  END IF;
  IF v_receipt.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'A consumed receipt cannot be voided.';
  END IF;
  IF v_receipt.voided_at IS NOT NULL THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'The receipt is already voided.';
  END IF;
  IF v_receipt.expired_at IS NOT NULL OR v_receipt.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'An expired receipt is not voidable; re-issue to mark it expired.';
  END IF;

  UPDATE dhoip.system_admin_provisioning_receipts
  SET voided_at = clock_timestamp(),
      voided_reason = p_reason,
      voided_by_session_user = session_user::text,
      voided_by_current_user = current_user::text
  WHERE receipt_id = v_receipt.receipt_id
    AND consumed_at IS NULL
    AND expired_at IS NULL
    AND voided_at IS NULL;

  v_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to('voided:' || v_receipt.receipt_id::text, 'UTF8')),
    'hex'
  );
  PERFORM dhoip.append_provisioning_audit(
    'receipt.voided',
    v_receipt.receipt_id,
    NULL,
    v_receipt.approval_reference,
    v_receipt.target_clerk_user_hash,
    v_receipt.target_email_hash,
    v_receipt.clerk_instance,
    v_receipt.deployment_instance,
    v_receipt.target_database,
    v_receipt.employee_number,
    v_receipt.environment,
    v_receipt.approval_reference,
    v_hash,
    v_hash,
    jsonb_build_object('receipt_id', v_receipt.receipt_id, 'reason', p_reason)
  );
  RETURN v_receipt.receipt_id;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.provisioning_receipt_status(p_token_hash text)
RETURNS TABLE(out_found boolean, out_state text, out_receipt_id uuid, out_employee_number text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_receipt dhoip.system_admin_provisioning_receipts%ROWTYPE;
  v_deployment dhoip.deployment_identity%ROWTYPE;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid receipt token hash.';
  END IF;
  SELECT * INTO v_receipt
  FROM dhoip.system_admin_provisioning_receipts r
  WHERE r.receipt_token_sha256 = p_token_hash;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'unknown', NULL::uuid, NULL::text;
    RETURN;
  END IF;
  SELECT * INTO v_deployment
  FROM dhoip.deployment_identity d
  WHERE d.singleton = true;
  IF NOT FOUND
     OR v_receipt.clerk_instance IS DISTINCT FROM v_deployment.clerk_instance
     OR v_receipt.deployment_instance IS DISTINCT FROM v_deployment.instance_id
     OR v_receipt.environment IS DISTINCT FROM v_deployment.environment
     OR v_receipt.target_database IS DISTINCT FROM current_database() THEN
    RETURN QUERY SELECT false, 'unknown', NULL::uuid, NULL::text;
    RETURN;
  END IF;
  RETURN QUERY SELECT
    true,
    CASE
      WHEN v_receipt.voided_at IS NOT NULL THEN 'voided'
      WHEN v_receipt.consumed_at IS NOT NULL THEN 'consumed'
      WHEN v_receipt.expired_at IS NOT NULL
        OR v_receipt.expires_at <= clock_timestamp() THEN 'expired'
      ELSE 'issued'
    END,
    v_receipt.receipt_id,
    v_receipt.employee_number;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION dhoip.staff_write(p_payload text, p_mac text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_payload jsonb;
  v_operation text;
  v_key_id uuid;
  v_nonce text;
  v_issued_at timestamptz;
  v_expires_at timestamptz;
  v_actor_id uuid;
  v_actor_sub text;
  v_actor_status text;
  v_target_id uuid;
  v_target_status text;
  v_target_clerk text;
  v_target_email text;
  v_target_first text;
  v_target_last text;
  v_target_number text;
  v_role_key text;
  v_role_id uuid;
  v_department_id uuid;
  v_department_active boolean;
  v_new_status text;
  v_target_sessions_revoked timestamptz;
  v_succeeded boolean;
  v_detail text;
  v_action text;
  v_employee_id uuid;
BEGIN
  v_payload := dhoip.verify_signed_payload(p_payload, p_mac, 'staff-write');
  IF (v_payload->>'version') IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Unsupported staff-write version.';
  END IF;
  v_operation := v_payload->>'operation';
  v_nonce := v_payload->>'nonce';
  IF v_nonce IS NULL OR v_nonce !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid staff-write nonce.';
  END IF;
  BEGIN
    v_key_id := (v_payload->>'key_id')::uuid;
    v_issued_at := (v_payload->>'issued_at')::timestamptz;
    v_expires_at := (v_payload->>'expires_at')::timestamptz;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid staff-write timestamp or key.';
  END;
  IF v_issued_at IS NULL OR v_expires_at IS NULL THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Staff-write timestamps are required.';
  END IF;
  IF v_issued_at < clock_timestamp() - interval '2 minutes'
     OR v_issued_at > clock_timestamp() + interval '2 minutes'
     OR v_expires_at <= clock_timestamp()
     OR v_expires_at > v_issued_at + interval '5 minutes' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Staff-write assertion is outside the accepted window.';
  END IF;
  DELETE FROM dhoip.staff_write_nonces WHERE expires_at < clock_timestamp();
  BEGIN
    INSERT INTO dhoip.staff_write_nonces (nonce, key_id, expires_at)
    VALUES (v_nonce, v_key_id, v_expires_at);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Staff-write assertion has already been used.';
  END;

  BEGIN
    v_actor_id := (v_payload->>'actor_employee_id')::uuid;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Invalid staff-write actor.';
  END;
  v_actor_sub := v_payload->>'actor_clerk_sub';
  SELECT e.status INTO v_actor_status
  FROM dhoip.employees e
  WHERE e.id = v_actor_id
    AND e.clerk_user_id = v_actor_sub;
  IF NOT FOUND OR v_actor_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'The staff-write actor is not an active employee.';
  END IF;
  IF current_setting('request.jwt.claim.sub', true) IS DISTINCT FROM v_actor_sub THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'The staff-write actor does not match the authenticated subject.';
  END IF;
  IF v_payload ? 'target_employee_id' AND nullif(v_payload->>'target_employee_id','') IS NOT NULL THEN
    BEGIN
      v_target_id := (v_payload->>'target_employee_id')::uuid;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'Invalid target employee identifier.';
    END;
  END IF;
  IF v_target_id IS NOT NULL THEN
    SELECT e.status, e.clerk_user_id, e.sessions_revoked_at
      INTO v_target_status, v_target_clerk, v_target_sessions_revoked
    FROM dhoip.employees e
    WHERE e.id = v_target_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING errcode = 'P0002', message = 'The target employee was not found.';
    END IF;
  END IF;
  IF v_operation IN (
    'employee.update',
    'employee.set_status',
    'employee.reactivate',
    'employee.record_session_revocation',
    'employee.assign_role',
    'employee.revoke_role',
    'employee.assign_department',
    'employee.revoke_department'
  ) AND v_target_id IS NULL THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'A target employee is required.';
  END IF;

  IF v_operation = 'employee.provision' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'employee.manage')
       OR NOT dhoip.employee_has_permission(v_actor_id, 'role.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Employee and role management permission is required.';
    END IF;
    v_target_clerk := v_payload->>'clerk_user_id';
    v_target_email := v_payload->>'email';
    v_target_first := v_payload->>'first_name';
    v_target_last := v_payload->>'last_name';
    v_target_number := v_payload->>'employee_number';
    v_role_key := v_payload->>'role_key';
    v_department_id := NULLIF(v_payload->>'department_id', '')::uuid;
    IF v_target_clerk IS NULL OR v_target_clerk !~ '^user_[A-Za-z0-9_-]{1,128}$'
       OR v_target_email IS NULL OR position('@' in v_target_email) = 0
       OR v_target_first IS NULL OR v_target_last IS NULL
       OR length(btrim(v_target_first)) + length(btrim(v_target_last)) = 0
       OR v_target_number IS NULL OR v_target_number !~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$'
       OR v_role_key IS NULL OR length(btrim(v_role_key)) = 0 THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'Invalid employee provisioning fields.';
    END IF;
    IF v_role_key = 'system_admin' THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'System administrator provisioning requires the controlled provisioning path.';
    END IF;
    SELECT r.id INTO v_role_id FROM dhoip.roles r WHERE r.key = v_role_key AND r.active = true;
    IF v_role_id IS NULL THEN
      RAISE EXCEPTION USING errcode = 'P0002', message = 'The selected role is not active.';
    END IF;
    IF v_department_id IS NOT NULL THEN
      SELECT d.active INTO v_department_active FROM dhoip.departments d WHERE d.id = v_department_id;
      IF NOT FOUND OR v_department_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION USING errcode = 'P0002', message = 'The selected department is not active.';
      END IF;
    END IF;
    IF v_role_key = 'doctor' AND v_department_id IS NULL THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'A doctor must be assigned to an active department.';
    END IF;
    IF EXISTS (SELECT 1 FROM dhoip.employees e WHERE e.clerk_user_id = v_target_clerk) THEN
      RAISE EXCEPTION USING errcode = '23505', message = 'That Clerk identity is already linked to an employee.';
    END IF;
    IF EXISTS (SELECT 1 FROM dhoip.employees e WHERE e.employee_number = v_target_number) THEN
      RAISE EXCEPTION USING errcode = '23505', message = 'That employee number is already in use.';
    END IF;
    INSERT INTO dhoip.employees (
      clerk_user_id, employee_number, first_name, last_name, email, status
    ) VALUES (
      v_target_clerk, v_target_number, v_target_first, v_target_last, v_target_email, 'active'
    ) RETURNING id INTO v_employee_id;
    INSERT INTO dhoip.employee_roles (employee_id, role_id)
    VALUES (v_employee_id, v_role_id);
    IF v_department_id IS NOT NULL THEN
      INSERT INTO dhoip.employee_departments (employee_id, department_id)
      VALUES (v_employee_id, v_department_id);
    END IF;
    INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
    VALUES (
      v_employee_id,
      v_actor_id,
      'employee.created',
      concat('Employee linked to verified Clerk identity and assigned role ', v_role_key, '.')
    );
    RETURN jsonb_build_object('employeeId', v_employee_id);
  END IF;

  IF v_operation = 'employee.update' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'employee.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Employee management permission is required.';
    END IF;
    IF dhoip.is_protected_employee(v_target_id) OR dhoip.employee_has_active_system_admin(v_target_id) THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Active administrators are owner-managed.';
    END IF;
    v_target_first := v_payload->>'first_name';
    v_target_last := v_payload->>'last_name';
    v_target_number := v_payload->>'employee_number';
    IF v_target_first IS NULL OR v_target_last IS NULL OR v_target_number IS NULL
       OR v_target_number !~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$' THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'Invalid employee update fields.';
    END IF;
    UPDATE dhoip.employees
    SET first_name = v_target_first,
        last_name = v_target_last,
        employee_number = v_target_number,
        updated_at = now()
    WHERE id = v_target_id;
    INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
    VALUES (v_target_id, v_actor_id, 'employee.updated', 'Employee details updated.');
    RETURN jsonb_build_object('employeeId', v_target_id);
  END IF;

  IF v_operation = 'employee.set_status' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'employee.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Employee management permission is required.';
    END IF;
    v_new_status := v_payload->>'status';
    IF v_new_status IS NULL OR v_new_status NOT IN ('active', 'inactive') THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'Invalid employee status.';
    END IF;
    IF v_target_id = v_actor_id AND v_new_status = 'inactive' THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Self deactivation is not permitted.';
    END IF;
    IF v_target_status = 'revoked' THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'A revoked employee cannot be reactivated through this workflow.';
    END IF;
    IF dhoip.is_protected_employee(v_target_id) OR dhoip.employee_has_active_system_admin(v_target_id) THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Active administrators are owner-managed.';
    END IF;
    IF v_new_status = 'inactive' THEN
      IF v_target_status = 'inactive' THEN
        RETURN jsonb_build_object('action', 'noop', 'clerkUserId', v_target_clerk);
      END IF;
      UPDATE dhoip.employees
      SET status = 'inactive',
          session_invalid_before = now(),
          sessions_revoked_at = NULL,
          updated_at = now()
      WHERE id = v_target_id;
      INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
      VALUES (v_target_id, v_actor_id, 'employee.deactivated',
        'Employee deactivated; application access denied and session revocation requested.');
      RETURN jsonb_build_object('action', 'deactivated', 'clerkUserId', v_target_clerk);
    END IF;
    IF v_target_status = 'active' THEN
      RETURN jsonb_build_object('action', 'noop', 'clerkUserId', v_target_clerk);
    END IF;
    RETURN jsonb_build_object('action', 'reactivate', 'clerkUserId', v_target_clerk);
  END IF;

  IF v_operation = 'employee.reactivate' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'employee.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Employee management permission is required.';
    END IF;
    IF v_target_status IS DISTINCT FROM 'inactive' THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Session revocation is only required for an inactive employee.';
    END IF;
    IF dhoip.is_protected_employee(v_target_id) OR dhoip.employee_has_active_system_admin(v_target_id) THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Active administrators are owner-managed.';
    END IF;
    IF v_target_sessions_revoked IS NULL THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Session revocation must be recorded before reactivation.';
    END IF;
    UPDATE dhoip.employees
    SET status = 'active',
        session_invalid_before = coalesce(session_invalid_before, sessions_revoked_at),
        sessions_revoked_at = sessions_revoked_at,
        updated_at = now()
    WHERE id = v_target_id;
    INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
    VALUES (v_target_id, v_actor_id, 'employee.reactivated',
      'Employee reactivated after session revocation confirmation.');
    RETURN jsonb_build_object('employeeId', v_target_id);
  END IF;

  IF v_operation = 'employee.record_session_revocation' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'employee.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Employee management permission is required.';
    END IF;
    IF dhoip.is_protected_employee(v_target_id) OR dhoip.employee_has_active_system_admin(v_target_id) THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Active administrators are owner-managed.';
    END IF;
    BEGIN
      v_succeeded := (v_payload->>'succeeded')::boolean;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'Invalid session revocation result.';
    END;
    v_detail := coalesce(nullif(v_payload->>'detail',''), 'Clerk session revocation result recorded.');
    IF v_succeeded THEN
      UPDATE dhoip.employees
      SET sessions_revoked_at = now(),
          session_invalid_before = coalesce(session_invalid_before, now()),
          updated_at = now()
      WHERE id = v_target_id;
      INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
      VALUES (v_target_id, v_actor_id, 'employee.session_revocation.succeeded', v_detail);
    ELSE
      INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
      VALUES (v_target_id, v_actor_id, 'employee.session_revocation.failed', v_detail);
    END IF;
    RETURN jsonb_build_object('employeeId', v_target_id, 'succeeded', v_succeeded);
  END IF;

  IF v_operation = 'employee.assign_role' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'role.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Role management permission is required.';
    END IF;
    IF v_target_id = v_actor_id THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Self role changes are not permitted.';
    END IF;
    IF dhoip.is_protected_employee(v_target_id) OR dhoip.employee_has_active_system_admin(v_target_id) THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Active administrators are owner-managed.';
    END IF;
    v_role_key := v_payload->>'role_key';
    IF v_role_key = 'system_admin' THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'System administrator role changes require the controlled provisioning path.';
    END IF;
    SELECT r.id INTO v_role_id FROM dhoip.roles r WHERE r.key = v_role_key AND r.active = true;
    IF v_role_id IS NULL THEN
      RAISE EXCEPTION USING errcode = 'P0002', message = 'The selected role is not active.';
    END IF;
    IF v_role_key = 'doctor' AND NOT EXISTS (
      SELECT 1 FROM dhoip.employee_departments ed
      WHERE ed.employee_id = v_target_id AND ed.revoked_at IS NULL
    ) THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'Assign an active department before assigning the Doctor role.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM dhoip.employee_roles er
      WHERE er.employee_id = v_target_id AND er.role_id = v_role_id AND er.revoked_at IS NULL
    ) THEN
      INSERT INTO dhoip.employee_roles (employee_id, role_id) VALUES (v_target_id, v_role_id);
    END IF;
    INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
    VALUES (v_target_id, v_actor_id, 'employee.role.assigned', concat('Role ', v_role_key, ' assigned.'));
    RETURN jsonb_build_object('employeeId', v_target_id, 'roleKey', v_role_key);
  END IF;

  IF v_operation = 'employee.revoke_role' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'role.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Role management permission is required.';
    END IF;
    IF v_target_id = v_actor_id THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Self role changes are not permitted.';
    END IF;
    IF dhoip.is_protected_employee(v_target_id) OR dhoip.employee_has_active_system_admin(v_target_id) THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Active administrators are owner-managed.';
    END IF;
    v_role_key := v_payload->>'role_key';
    IF v_role_key = 'system_admin' THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'System administrator role changes require the controlled provisioning path.';
    END IF;
    SELECT r.id INTO v_role_id FROM dhoip.roles r WHERE r.key = v_role_key;
    IF v_role_id IS NULL THEN
      RAISE EXCEPTION USING errcode = 'P0002', message = 'The selected role was not found.';
    END IF;
    UPDATE dhoip.employee_roles
    SET revoked_at = now()
    WHERE employee_id = v_target_id AND role_id = v_role_id AND revoked_at IS NULL;
    INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
    VALUES (v_target_id, v_actor_id, 'employee.role.revoked', concat('Role ', v_role_key, ' revoked.'));
    RETURN jsonb_build_object('employeeId', v_target_id, 'roleKey', v_role_key);
  END IF;

  IF v_operation = 'employee.assign_department' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'employee.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Employee management permission is required.';
    END IF;
    IF v_target_id = v_actor_id THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Self department changes are not permitted.';
    END IF;
    IF dhoip.is_protected_employee(v_target_id) OR dhoip.employee_has_active_system_admin(v_target_id) THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Active administrators are owner-managed.';
    END IF;
    v_department_id := NULLIF(v_payload->>'department_id','')::uuid;
    SELECT d.active INTO v_department_active FROM dhoip.departments d WHERE d.id = v_department_id;
    IF NOT FOUND OR v_department_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION USING errcode = 'P0002', message = 'The selected department is not active.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM dhoip.employee_departments ed
      WHERE ed.employee_id = v_target_id AND ed.department_id = v_department_id AND ed.revoked_at IS NULL
    ) THEN
      INSERT INTO dhoip.employee_departments (employee_id, department_id)
      VALUES (v_target_id, v_department_id);
    END IF;
    INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
    VALUES (v_target_id, v_actor_id, 'employee.department.assigned', concat('Department ', v_department_id::text, ' assigned.'));
    RETURN jsonb_build_object('employeeId', v_target_id, 'departmentId', v_department_id);
  END IF;

  IF v_operation = 'employee.revoke_department' THEN
    IF NOT dhoip.employee_has_permission(v_actor_id, 'employee.manage') THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Employee management permission is required.';
    END IF;
    IF v_target_id = v_actor_id THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Self department changes are not permitted.';
    END IF;
    IF dhoip.is_protected_employee(v_target_id) OR dhoip.employee_has_active_system_admin(v_target_id) THEN
      RAISE EXCEPTION USING errcode = '42501', message = 'Active administrators are owner-managed.';
    END IF;
    v_department_id := NULLIF(v_payload->>'department_id','')::uuid;
    UPDATE dhoip.employee_departments
    SET revoked_at = now()
    WHERE employee_id = v_target_id AND department_id = v_department_id AND revoked_at IS NULL;
    INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
    VALUES (v_target_id, v_actor_id, 'employee.department.revoked', concat('Department ', v_department_id::text, ' assignment revoked.'));
    RETURN jsonb_build_object('employeeId', v_target_id, 'departmentId', v_department_id);
  END IF;

  RAISE EXCEPTION USING errcode = '22023', message = 'Unsupported staff-write operation.';
END;
$$;
--> statement-breakpoint
ALTER FUNCTION dhoip.hmac_sha256(bytea, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.pgp_encrypt(text, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.pgp_decrypt(text, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.ensure_signing_key(uuid, text, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.verify_signed_payload(text, text, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.employee_has_permission(uuid, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.is_protected_employee(uuid) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.employee_has_active_system_admin(uuid) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.append_provisioning_audit(text, uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, jsonb) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.expire_matching_receipts(text, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.enforce_privileged_employee_write() OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.block_provisioning_audit_mutation() OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.enforce_receipt_lifecycle() OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.issue_system_admin_receipt(text, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.provision_system_admin(text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.void_system_admin_receipt(text, text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.provisioning_receipt_status(text) OWNER TO dhoip_owner;
ALTER FUNCTION dhoip.staff_write(text, text) OWNER TO dhoip_owner;
--> statement-breakpoint
REVOKE ALL ON FUNCTION dhoip.hmac_sha256(bytea, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.pgp_encrypt(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.pgp_decrypt(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.ensure_signing_key(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.verify_signed_payload(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.employee_has_permission(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.is_protected_employee(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.employee_has_active_system_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.append_provisioning_audit(text, uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.expire_matching_receipts(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.enforce_privileged_employee_write() FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.block_provisioning_audit_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.enforce_receipt_lifecycle() FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.issue_system_admin_receipt(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.provision_system_admin(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.void_system_admin_receipt(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.provisioning_receipt_status(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION dhoip.staff_write(text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE
  v_role text;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated', 'dhoip_app', 'service_role']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE dhoip.deployment_identity FROM %I', v_role);
      EXECUTE format('REVOKE ALL ON TABLE dhoip.protected_employees FROM %I', v_role);
      EXECUTE format('REVOKE ALL ON TABLE dhoip.signing_keys FROM %I', v_role);
      EXECUTE format('REVOKE ALL ON TABLE dhoip.staff_write_nonces FROM %I', v_role);
      EXECUTE format('REVOKE ALL ON TABLE dhoip.system_admin_provisioning_receipts FROM %I', v_role);
      EXECUTE format('REVOKE ALL ON TABLE dhoip.provisioning_audit_events FROM %I', v_role);
    END IF;
  END LOOP;
  REVOKE INSERT, UPDATE ON TABLE dhoip.employees FROM authenticated;
  REVOKE INSERT, UPDATE ON TABLE dhoip.employee_roles FROM authenticated;
  REVOKE INSERT, UPDATE ON TABLE dhoip.employee_departments FROM authenticated;
  REVOKE INSERT ON TABLE dhoip.employee_audit_events FROM authenticated;
END;
$$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dhoip_provisioning_issuer')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dhoip_provisioner') THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'dhoip_provisioning_issuer and dhoip_provisioner must be created before migration 0005; see database/12-second-admin-provisioning/00-provisioning-roles.sql';
  END IF;
END;
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA dhoip TO dhoip_provisioning_issuer;
GRANT USAGE ON SCHEMA dhoip TO dhoip_provisioner;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION dhoip.issue_system_admin_receipt(text, text) TO dhoip_provisioning_issuer;
GRANT EXECUTE ON FUNCTION dhoip.void_system_admin_receipt(text, text) TO dhoip_provisioning_issuer;
GRANT EXECUTE ON FUNCTION dhoip.provision_system_admin(text) TO dhoip_provisioner;
GRANT EXECUTE ON FUNCTION dhoip.provisioning_receipt_status(text) TO dhoip_provisioner;
GRANT EXECUTE ON FUNCTION dhoip.staff_write(text, text) TO authenticated;
--> statement-breakpoint
DO $$
DECLARE
  v_role record;
  v_count integer;
  v_rel record;
  v_fn record;
BEGIN
  PERFORM dhoip.hmac_sha256(pg_catalog.convert_to('pgcrypto-check', 'UTF8'), repeat('a', 64));

  SELECT rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreatedb, rolcreaterole
    INTO v_role FROM pg_roles WHERE rolname = 'dhoip_provisioning_issuer';
  IF NOT FOUND OR NOT v_role.rolcanlogin OR v_role.rolinherit OR v_role.rolbypassrls
     OR v_role.rolsuper OR v_role.rolcreatedb OR v_role.rolcreaterole THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'dhoip_provisioning_issuer has unexpected role attributes.';
  END IF;
  SELECT rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreatedb, rolcreaterole
    INTO v_role FROM pg_roles WHERE rolname = 'dhoip_provisioner';
  IF NOT FOUND OR NOT v_role.rolcanlogin OR v_role.rolinherit OR v_role.rolbypassrls
     OR v_role.rolsuper OR v_role.rolcreatedb OR v_role.rolcreaterole THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'dhoip_provisioner has unexpected role attributes.';
  END IF;
  SELECT count(*) INTO v_count
  FROM pg_auth_members m
  JOIN pg_roles member ON member.oid = m.member
  WHERE member.rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner');
  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning roles must have no role memberships.';
  END IF;
  SELECT count(*) INTO v_count
  FROM pg_auth_members m
  JOIN pg_roles member ON member.oid = m.member
  JOIN pg_roles granted ON granted.oid = m.roleid
  WHERE granted.rolname = 'dhoip_owner'
    AND member.rolname IN ('dhoip_app', 'authenticated', 'anon', 'service_role', 'authenticator');
  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Runtime roles must not have dhoip_owner membership.';
  END IF;
  IF NOT has_schema_privilege('dhoip_provisioning_issuer', 'dhoip', 'USAGE')
     OR NOT has_schema_privilege('dhoip_provisioner', 'dhoip', 'USAGE') THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning roles require schema USAGE.';
  END IF;
  IF has_function_privilege('authenticated', 'dhoip.provision_system_admin(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'dhoip.issue_system_admin_receipt(text, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'dhoip.void_system_admin_receipt(text, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'dhoip.provisioning_receipt_status(text)', 'EXECUTE') THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Runtime roles must not execute provisioning functions.';
  END IF;
  IF NOT has_function_privilege('dhoip_provisioner', 'dhoip.provision_system_admin(text)', 'EXECUTE')
     OR NOT has_function_privilege('dhoip_provisioning_issuer', 'dhoip.issue_system_admin_receipt(text, text)', 'EXECUTE')
     OR NOT has_function_privilege('dhoip_provisioning_issuer', 'dhoip.void_system_admin_receipt(text, text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'dhoip.staff_write(text, text)', 'EXECUTE') THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Controlled write function grants are incomplete.';
  END IF;
  IF has_table_privilege('authenticated', 'dhoip.employees', 'INSERT')
     OR has_table_privilege('authenticated', 'dhoip.employees', 'UPDATE')
     OR has_table_privilege('authenticated', 'dhoip.employee_roles', 'INSERT')
     OR has_table_privilege('authenticated', 'dhoip.employee_roles', 'UPDATE')
     OR has_table_privilege('authenticated', 'dhoip.employee_departments', 'INSERT')
     OR has_table_privilege('authenticated', 'dhoip.employee_departments', 'UPDATE')
     OR has_table_privilege('authenticated', 'dhoip.employee_audit_events', 'INSERT') THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Direct runtime staff write grants must be revoked.';
  END IF;
  IF NOT has_table_privilege('authenticated', 'dhoip.employees', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'dhoip.employee_roles', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'dhoip.employee_departments', 'SELECT') THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Authorized staff reads must remain available.';
  END IF;
  IF has_table_privilege('dhoip_provisioner', 'dhoip.system_admin_provisioning_receipts', 'SELECT')
     OR has_table_privilege('dhoip_provisioner', 'dhoip.provisioning_audit_events', 'SELECT')
     OR has_table_privilege('dhoip_provisioning_issuer', 'dhoip.system_admin_provisioning_receipts', 'SELECT')
     OR has_table_privilege('dhoip_provisioning_issuer', 'dhoip.provisioning_audit_events', 'SELECT') THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning roles must not have direct table access.';
  END IF;
  FOR v_rel IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'dhoip'
      AND c.relname IN (
        'deployment_identity',
        'protected_employees',
        'signing_keys',
        'staff_write_nonces',
        'system_admin_provisioning_receipts',
        'provisioning_audit_events'
      )
  LOOP
    IF NOT v_rel.relrowsecurity OR NOT v_rel.relforcerowsecurity THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning tables must have ENABLE and FORCE row level security.';
    END IF;
  END LOOP;
  FOR v_fn IN
    SELECT p.proname, p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner) AS owner
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'dhoip'
      AND p.proname IN (
        'issue_system_admin_receipt',
        'provision_system_admin',
        'void_system_admin_receipt',
        'provisioning_receipt_status',
        'staff_write',
        'verify_signed_payload',
        'hmac_sha256',
        'pgp_encrypt',
        'pgp_decrypt',
        'ensure_signing_key'
      )
  LOOP
    IF v_fn.owner IS DISTINCT FROM 'dhoip_owner' OR NOT v_fn.prosecdef THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning functions must be owned by dhoip_owner and SECURITY DEFINER.';
    END IF;
    IF v_fn.proconfig IS NULL
       OR NOT (v_fn.proconfig @> ARRAY['search_path=pg_catalog, dhoip, pg_temp']) THEN
      RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning functions must pin search_path.';
    END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'dhoip'
      AND c.relname = 'provisioning_audit_events'
      AND t.tgname = 'provisioning_audit_events_no_update_delete'
      AND NOT t.tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'dhoip'
      AND c.relname = 'provisioning_audit_events'
      AND t.tgname = 'provisioning_audit_events_no_truncate'
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION USING errcode = '55000', message = 'Provisioning audit append-only triggers are missing.';
  END IF;
END;
$$;
