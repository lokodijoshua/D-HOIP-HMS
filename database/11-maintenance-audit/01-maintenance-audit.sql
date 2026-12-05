-- D-HOIP one-time maintenance audit store.
--
-- STATE-CHANGING. NOT APPLIED BY THIS REPOSITORY TASK.
-- Apply only through the separately approved owner-capable migration process.
--
-- Ownership: dhoip_owner.
-- RLS: ENABLED and FORCED. Owner policy only.
-- Runtime roles (anon, authenticated, dhoip_app, service_role): NO privileges.
-- Append-only: UPDATE, DELETE, and TRUNCATE are rejected by trigger.
--
-- The only non-owner capabilities granted here are SELECT on the table and
-- EXECUTE on the constrained append function to the platform "postgres" role,
-- so the already-authorized direct maintenance connection can record and
-- independently verify the audit row atomically. postgres receives no INSERT,
-- UPDATE, or DELETE table privilege; writes go only through the append
-- function. Remove these grants if execution uses an owner-capable SET ROLE
-- dhoip_owner context instead.

create table dhoip.maintenance_audit_events (
  id uuid primary key default gen_random_uuid(),

  change_reference text not null,
  event_type text not null,
  approval_reference text not null,
  reason text not null,
  recovery_point_reference text not null,

  target_employee_id uuid not null
    references dhoip.employees(id) on delete restrict,
  target_employee_number text not null,

  database_session_user text not null,
  database_current_user text not null,
  execution_source text not null,

  operator_reference text,
  operator_verification_status text not null,
  result text not null,

  before_state_hash text not null,
  after_state_hash text not null,
  primary_event_id uuid
    references dhoip.maintenance_audit_events(id) on delete restrict,
  evidence jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),

  constraint maintenance_audit_events_nonempty_check
    check (
      length(btrim(change_reference)) > 0
      and length(btrim(event_type)) > 0
      and length(btrim(approval_reference)) > 0
      and length(btrim(reason)) > 0
      and length(btrim(recovery_point_reference)) > 0
      and length(btrim(target_employee_number)) > 0
      and length(btrim(database_session_user)) > 0
      and length(btrim(database_current_user)) > 0
      and length(btrim(execution_source)) > 0
    ),

  constraint maintenance_audit_events_event_type_check
    check (event_type in (
      'employee.clerk_identity.relink',
      'maintenance.post_commit.verification',
      'maintenance.operator.provenance.verified',
      'maintenance.reconciliation'
    )),

  constraint maintenance_audit_events_operator_status_check
    check (operator_verification_status in (
      'pending_external_log_verification',
      'verified',
      'unverified'
    )),

  constraint maintenance_audit_events_result_check
    check (result in ('succeeded', 'verified', 'failed', 'reconciled')),

  constraint maintenance_audit_events_before_hash_check
    check (before_state_hash ~ '^[0-9a-f]{64}$'),

  constraint maintenance_audit_events_after_hash_check
    check (after_state_hash ~ '^[0-9a-f]{64}$'),

  constraint maintenance_audit_events_execution_source_check
    check (execution_source in ('maintenance-script', 'manual-sql', 'application')),

  constraint maintenance_audit_events_evidence_object_check
    check (jsonb_typeof(evidence) = 'object'),

  constraint maintenance_audit_events_shape_check
    check (
      (
        event_type = 'employee.clerk_identity.relink'
        and primary_event_id is null
        and operator_reference is null
        and operator_verification_status = 'pending_external_log_verification'
        and result = 'succeeded'
        and before_state_hash <> after_state_hash
      )
      or
      (
        event_type = 'maintenance.post_commit.verification'
        and primary_event_id is not null
        and result in ('verified', 'failed')
      )
      or
      (
        event_type = 'maintenance.operator.provenance.verified'
        and primary_event_id is not null
        and operator_reference is not null
        and length(btrim(operator_reference)) > 0
        and operator_verification_status = 'verified'
        and result = 'verified'
      )
      or
      (
        event_type = 'maintenance.reconciliation'
        and primary_event_id is not null
        and result in ('reconciled', 'failed')
      )
    )
);

create unique index maintenance_audit_events_primary_change_reference_key
  on dhoip.maintenance_audit_events (change_reference)
  where event_type = 'employee.clerk_identity.relink';

create unique index maintenance_audit_events_support_event_key
  on dhoip.maintenance_audit_events (change_reference, event_type)
  where event_type in (
    'maintenance.post_commit.verification',
    'maintenance.operator.provenance.verified',
    'maintenance.reconciliation'
  );

create index maintenance_audit_events_target_at_idx
  on dhoip.maintenance_audit_events (target_employee_id, created_at);

create function dhoip.block_maintenance_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception using
    errcode = '55000',
    message = 'maintenance_audit_events is append-only';
end;
$$;

create trigger maintenance_audit_events_no_update_delete
  before update or delete on dhoip.maintenance_audit_events
  for each row execute function dhoip.block_maintenance_audit_mutation();

create trigger maintenance_audit_events_no_truncate
  before truncate on dhoip.maintenance_audit_events
  for each statement execute function dhoip.block_maintenance_audit_mutation();

create function dhoip.validate_maintenance_audit_reference()
returns trigger
language plpgsql
as $$
begin
  if new.primary_event_id is not null then
    if not exists (
      select 1
      from dhoip.maintenance_audit_events p
      where p.id = new.primary_event_id
        and p.event_type = 'employee.clerk_identity.relink'
        and p.change_reference = new.change_reference
        and p.target_employee_id = new.target_employee_id
        and p.target_employee_number = new.target_employee_number
        and p.result = 'succeeded'
    ) then
      raise exception using
        errcode = '23514',
        message = 'maintenance audit support event must reference the matching primary relink event';
    end if;
  end if;
  return new;
end;
$$;

create trigger maintenance_audit_events_reference_check
  before insert on dhoip.maintenance_audit_events
  for each row execute function dhoip.validate_maintenance_audit_reference();

alter table dhoip.maintenance_audit_events enable row level security;
alter table dhoip.maintenance_audit_events force row level security;

revoke all on table dhoip.maintenance_audit_events from public;

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated', 'dhoip_app', 'service_role']
  loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format(
        'revoke all on table dhoip.maintenance_audit_events from %I',
        role_name
      );
    end if;
  end loop;
end;
$$;

create policy maintenance_audit_events_owner_provision
  on dhoip.maintenance_audit_events
  as permissive
  for all
  to dhoip_owner
  using (true)
  with check (true);

create function dhoip.append_maintenance_audit_event(
  p_change_reference text,
  p_event_type text,
  p_approval_reference text,
  p_reason text,
  p_recovery_point_reference text,
  p_target_employee_id uuid,
  p_target_employee_number text,
  p_before_state_hash text,
  p_after_state_hash text,
  p_result text,
  p_operator_reference text,
  p_operator_verification_status text,
  p_primary_event_id uuid,
  p_execution_source text,
  p_evidence jsonb
)
returns uuid
language plpgsql
security definer
set search_path = dhoip, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into dhoip.maintenance_audit_events (
    change_reference,
    event_type,
    approval_reference,
    reason,
    recovery_point_reference,
    target_employee_id,
    target_employee_number,
    database_session_user,
    database_current_user,
    execution_source,
    operator_reference,
    operator_verification_status,
    result,
    before_state_hash,
    after_state_hash,
    primary_event_id,
    evidence
  ) values (
    p_change_reference,
    p_event_type,
    p_approval_reference,
    p_reason,
    p_recovery_point_reference,
    p_target_employee_id,
    p_target_employee_number,
    session_user::text,
    current_user::text,
    p_execution_source,
    p_operator_reference,
    p_operator_verification_status,
    p_result,
    p_before_state_hash,
    p_after_state_hash,
    p_primary_event_id,
    coalesce(p_evidence, '{}'::jsonb)
      || jsonb_build_object('function_owner', current_user::text)
  )
  returning id into v_id;

  return v_id;
end;
$$;

alter function dhoip.append_maintenance_audit_event(
  text, text, text, text, text, uuid, text, text, text, text, text, text,
  uuid, text, jsonb
) owner to dhoip_owner;

revoke all on function dhoip.append_maintenance_audit_event(
  text, text, text, text, text, uuid, text, text, text, text, text, text,
  uuid, text, jsonb
) from public;

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated', 'dhoip_app', 'service_role']
  loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format(
        'revoke all on function dhoip.append_maintenance_audit_event(text, text, text, text, text, uuid, text, text, text, text, text, text, uuid, text, jsonb) from %I',
        role_name
      );
    end if;
  end loop;
end;
$$;

revoke all on function dhoip.block_maintenance_audit_mutation() from public;
revoke all on function dhoip.validate_maintenance_audit_reference() from public;

alter table dhoip.maintenance_audit_events owner to dhoip_owner;
alter function dhoip.block_maintenance_audit_mutation() owner to dhoip_owner;
alter function dhoip.validate_maintenance_audit_reference() owner to dhoip_owner;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'postgres') then
    execute 'grant select on table dhoip.maintenance_audit_events to postgres';
    execute 'grant execute on function dhoip.append_maintenance_audit_event(text, text, text, text, text, uuid, text, text, text, text, text, text, uuid, text, jsonb) to postgres';
  end if;
end;
$$;

do $$
declare
  table_owner text;
  append_owner text;
  block_owner text;
  reference_owner text;
begin
  select pg_get_userbyid(c.relowner) into table_owner
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'dhoip' and c.relname = 'maintenance_audit_events';

  select pg_get_userbyid(p.proowner) into append_owner
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'dhoip'
    and p.proname = 'append_maintenance_audit_event'
    and p.pronargs = 15;

  select pg_get_userbyid(p.proowner) into block_owner
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'dhoip'
    and p.proname = 'block_maintenance_audit_mutation'
    and p.pronargs = 0;

  select pg_get_userbyid(p.proowner) into reference_owner
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'dhoip'
    and p.proname = 'validate_maintenance_audit_reference'
    and p.pronargs = 0;

  if table_owner is distinct from 'dhoip_owner'
     or append_owner is distinct from 'dhoip_owner'
     or block_owner is distinct from 'dhoip_owner'
     or reference_owner is distinct from 'dhoip_owner' then
    raise exception using
      errcode = '55000',
      message = 'maintenance audit objects must be owned by dhoip_owner';
  end if;

  if not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'dhoip'
      and c.relname = 'maintenance_audit_events'
      and t.tgname = 'maintenance_audit_events_no_update_delete'
      and not t.tgisinternal
  ) or not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'dhoip'
      and c.relname = 'maintenance_audit_events'
      and t.tgname = 'maintenance_audit_events_no_truncate'
      and not t.tgisinternal
  ) or not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'dhoip'
      and c.relname = 'maintenance_audit_events'
      and t.tgname = 'maintenance_audit_events_reference_check'
      and not t.tgisinternal
  ) then
    raise exception using
      errcode = '55000',
      message = 'maintenance audit append-only/reference triggers are missing';
  end if;
end;
$$;
