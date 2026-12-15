import { isExactPlatformBootstrapMembership } from "../db/migration-owner-graph.mjs";
import { evaluateProvisioningRolePreflight } from "./provisioning-core.mjs";

export async function assertProvisioningRole(sql, expectedPrincipal, label) {
  const [role] = await sql`
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper,
           rolcreatedb, rolcreaterole, rolreplication
    from pg_roles
    where rolname = ${expectedPrincipal}
  `;
  const outgoingMemberships = await sql`
    select granted.rolname as granted_role
    from pg_auth_members m
    join pg_roles member on member.oid = m.member
    join pg_roles granted on granted.oid = m.roleid
    where member.rolname = ${expectedPrincipal}
    order by granted.rolname
  `;
  const incoming = await sql`
    select member.rolname as member, granted.rolname as granted_role,
           grantor.rolname as grantor, m.admin_option, m.inherit_option,
           m.set_option
    from pg_auth_members m
    join pg_roles member on member.oid = m.member
    join pg_roles granted on granted.oid = m.roleid
    join pg_roles grantor on grantor.oid = m.grantor
    where granted.rolname = ${expectedPrincipal}
    order by member.rolname, grantor.rolname
  `;
  const platformBootstrapMemberships = incoming.filter((row) =>
    isExactPlatformBootstrapMembership(row, expectedPrincipal),
  );
  const incomingMemberships = incoming.filter(
    (row) => !isExactPlatformBootstrapMembership(row, expectedPrincipal),
  );
  const [owner] = await sql`
    select rolname from pg_roles where rolname = 'dhoip_owner'
  `;
  let canSetOwner = false;
  let canUseOwner = false;
  if (owner) {
    const [ownerState] = await sql`
      select pg_has_role(${expectedPrincipal}, 'dhoip_owner', 'SET') as can_set,
             pg_has_role(${expectedPrincipal}, 'dhoip_owner', 'USAGE') as can_use
    `;
    canSetOwner = Boolean(ownerState?.can_set);
    canUseOwner = Boolean(ownerState?.can_use);
  }

  const result = evaluateProvisioningRolePreflight(
    {
      role,
      outgoingMemberships,
      incomingMemberships,
      platformBootstrapMemberships,
      ownerExists: Boolean(owner),
      canSetOwner,
      canUseOwner,
    },
    expectedPrincipal,
  );
  if (!result.ok) {
    throw new Error(
      `Unexpected provisioning role state for ${label}: ${result.failures.join(" ")}`,
    );
  }
}
