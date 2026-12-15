const EXPECTED_FUNCTION_GRANTS = `
  values
    ('dhoip.allocate_hospital_id(integer)', 'authenticated'),
    ('dhoip.staff_write(text,text)', 'authenticated'),
    ('dhoip.issue_system_admin_receipt(text,text)', 'dhoip_provisioning_issuer'),
    ('dhoip.void_system_admin_receipt(text,text)', 'dhoip_provisioning_issuer'),
    ('dhoip.provision_system_admin(text)', 'dhoip_provisioner'),
    ('dhoip.provisioning_receipt_status(text)', 'dhoip_provisioner')
`;

const REQUIRED_FUNCTIONS = `
  values
    ('dhoip.allocate_hospital_id(integer)'),
    ('dhoip.prevent_final_consultation_change()'),
    ('dhoip.enforce_system_admin_permission_separation()'),
    ('dhoip.hmac_sha256(bytea,text)'),
    ('dhoip.pgp_encrypt(text,text)'),
    ('dhoip.pgp_decrypt(text,text)'),
    ('dhoip.ensure_signing_key(uuid,text,text)'),
    ('dhoip.verify_signed_payload(text,text,text)'),
    ('dhoip.employee_has_permission(uuid,text)'),
    ('dhoip.is_protected_employee(uuid)'),
    ('dhoip.employee_has_active_system_admin(uuid)'),
    ('dhoip.append_provisioning_audit(text,uuid,uuid,text,text,text,text,text,text,text,text,text,text,text,jsonb)'),
    ('dhoip.expire_matching_receipts(text,text)'),
    ('dhoip.enforce_privileged_employee_write()'),
    ('dhoip.block_provisioning_audit_mutation()'),
    ('dhoip.enforce_receipt_lifecycle()'),
    ('dhoip.issue_system_admin_receipt(text,text)'),
    ('dhoip.provision_system_admin(text)'),
    ('dhoip.void_system_admin_receipt(text,text)'),
    ('dhoip.provisioning_receipt_status(text)'),
    ('dhoip.staff_write(text,text)')
`;

export const FUNCTION_ACL_AUDIT_SQL = `
  with expected(fn_name, grantee) as (
    ${EXPECTED_FUNCTION_GRANTS}
  ),
  required(fn_name) as (
    ${REQUIRED_FUNCTIONS}
  ),
  actual as (
    select p.oid as function_oid,
           grantee.rolname as grantee
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join lateral aclexplode(
      coalesce(p.proacl, acldefault('f', p.proowner))
    ) a
    join pg_roles grantee on grantee.oid = a.grantee
    where n.nspname = 'dhoip'
      and a.privilege_type = 'EXECUTE'
      and a.grantee <> p.proowner
  )
  select
    (
      select count(*)::int
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      cross join lateral aclexplode(
        coalesce(p.proacl, acldefault('f', p.proowner))
      ) a
      where n.nspname = 'dhoip'
        and a.grantee = 0
        and a.privilege_type = 'EXECUTE'
    ) as public_function_execute,
    (
      select count(*)::int
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      cross join lateral aclexplode(
        coalesce(p.proacl, acldefault('f', p.proowner))
      ) a
      where n.nspname = 'drizzle'
        and a.grantee = 0
        and a.privilege_type = 'EXECUTE'
    ) as drizzle_public_function_execute,
    (
      select count(*)::int
      from pg_roles r
      cross join lateral aclexplode(
        coalesce(
          (
            select d.defaclacl
            from pg_default_acl d
            where d.defaclrole = r.oid
              and d.defaclobjtype = 'f'
              and d.defaclnamespace = 0
          ),
          acldefault('f', r.oid)
        )
      ) a
      where r.rolname = 'dhoip_owner'
        and $1::boolean
        and a.grantee = 0
        and a.privilege_type = 'EXECUTE'
    ) as public_global_default_execute,
    (
      select count(*)::int
      from pg_default_acl d
      join pg_roles r on r.oid = d.defaclrole
      cross join lateral aclexplode(d.defaclacl) a
      where d.defaclobjtype = 'f'
        and r.rolname = 'dhoip_owner'
        and $1::boolean
        and d.defaclnamespace in ('dhoip'::regnamespace, 'drizzle'::regnamespace)
        and a.grantee = 0
        and a.privilege_type = 'EXECUTE'
    ) as public_schema_default_execute,
    (
      select count(*)::int
      from actual a
      where not exists (
        select 1
        from expected e
        where to_regprocedure(e.fn_name) = a.function_oid
          and e.grantee = a.grantee
      )
    ) as unexpected_function_grants,
    (
      select count(*)::int
      from expected e
      where to_regprocedure(e.fn_name) is not null
        and not has_function_privilege(e.grantee, e.fn_name, 'EXECUTE')
    ) as missing_expected_function_grants,
    (
      select case
        when $1::boolean then count(*)::int
        else 0
      end
      from required r
      where to_regprocedure(r.fn_name) is null
    ) as missing_required_functions,
    (
      select count(*)::int
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('dhoip', 'drizzle')
        and pg_get_userbyid(p.proowner) <> 'dhoip_owner'
    ) as non_owner_functions
`;

export function evaluateFunctionAclAudit({
  publicFunctionExecute,
  drizzlePublicFunctionExecute,
  publicGlobalDefaultExecute,
  publicSchemaDefaultExecute,
  unexpectedFunctionGrants,
  missingExpectedFunctionGrants,
  missingRequiredFunctions,
  nonOwnerFunctions,
}) {
  const failures = [];
  const publicFunctions = Number(publicFunctionExecute ?? 0);
  const drizzlePublicFunctions = Number(drizzlePublicFunctionExecute ?? 0);
  const publicGlobalDefault = Number(publicGlobalDefaultExecute ?? 0);
  const publicSchemaDefault = Number(publicSchemaDefaultExecute ?? 0);
  const unexpectedGrants = Number(unexpectedFunctionGrants ?? 0);
  const missingExpectedGrants = Number(missingExpectedFunctionGrants ?? 0);
  const missingFunctions = Number(missingRequiredFunctions ?? 0);
  const nonOwner = Number(nonOwnerFunctions ?? 0);

  if (publicFunctions > 0) {
    failures.push(
      `Public EXECUTE is effective on ${publicFunctions} dhoip function(s).`,
    );
  }
  if (drizzlePublicFunctions > 0) {
    failures.push(
      `Public EXECUTE is effective on ${drizzlePublicFunctions} drizzle function(s).`,
    );
  }
  if (publicGlobalDefault > 0) {
    failures.push(
      "The effective global function default grants PUBLIC EXECUTE on future dhoip_owner functions.",
    );
  }
  if (publicSchemaDefault > 0) {
    failures.push(
      "A dhoip or drizzle schema default grants PUBLIC EXECUTE on future functions.",
    );
  }
  if (unexpectedGrants > 0) {
    failures.push(
      `Unexpected function EXECUTE grants exist for ${unexpectedGrants} function/role pair(s).`,
    );
  }
  if (missingExpectedGrants > 0) {
    failures.push(
      `${missingExpectedGrants} expected function EXECUTE grant(s) are missing.`,
    );
  }
  if (missingFunctions > 0) {
    failures.push(`${missingFunctions} required function signature(s) are missing.`);
  }
  if (nonOwner > 0) {
    failures.push(`${nonOwner} dhoip/drizzle function(s) are not owned by dhoip_owner.`);
  }

  return {
    ok: failures.length === 0,
    failures,
    publicFunctionExecute: publicFunctions,
    drizzlePublicFunctionExecute: drizzlePublicFunctions,
    publicGlobalDefaultExecute: publicGlobalDefault,
    publicSchemaDefaultExecute: publicSchemaDefault,
    unexpectedFunctionGrants: unexpectedGrants,
    missingExpectedFunctionGrants: missingExpectedGrants,
    missingRequiredFunctions: missingFunctions,
    nonOwnerFunctions: nonOwner,
  };
}

export async function auditFunctionAcl(sql, options = {}) {
  const requireFunctionMatrix = options.requireFunctionMatrix !== false;
  const [row] = await sql.unsafe(FUNCTION_ACL_AUDIT_SQL, [
    requireFunctionMatrix,
  ]);
  return evaluateFunctionAclAudit({
    publicFunctionExecute: row?.public_function_execute,
    drizzlePublicFunctionExecute: row?.drizzle_public_function_execute,
    publicGlobalDefaultExecute: row?.public_global_default_execute,
    publicSchemaDefaultExecute: row?.public_schema_default_execute,
    unexpectedFunctionGrants: row?.unexpected_function_grants,
    missingExpectedFunctionGrants: row?.missing_expected_function_grants,
    missingRequiredFunctions: row?.missing_required_functions,
    nonOwnerFunctions: row?.non_owner_functions,
  });
}
