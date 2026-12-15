export const MIGRATION_ROLE = "dhoip_migrator";
export const OWNER_ROLE = "dhoip_owner";
export const PLATFORM_ADMIN_ROLE = "postgres";
export const PLATFORM_BOOTSTRAP_GRANTOR = "supabase_admin";

const APP_OWNER_GRANTORS = new Set([PLATFORM_ADMIN_ROLE, PLATFORM_BOOTSTRAP_GRANTOR]);

export class OwnerGraphError extends Error {
  constructor(message) {
    super(message);
    this.name = "OwnerGraphError";
  }
}

function isExactPlatformBootstrap(row, grantedRole) {
  return (
    row.member === PLATFORM_ADMIN_ROLE &&
    row.granted_role === grantedRole &&
    row.grantor === PLATFORM_BOOTSTRAP_GRANTOR &&
    row.admin_option === true &&
    row.inherit_option === false &&
    row.set_option === false
  );
}

export function isApprovedAppOwnerMembership(row) {
  return (
    row.member === MIGRATION_ROLE &&
    row.granted_role === OWNER_ROLE &&
    APP_OWNER_GRANTORS.has(row.grantor) &&
    row.admin_option === false &&
    row.inherit_option === false &&
    row.set_option === true
  );
}

function describeMember(row) {
  return `${row.member} (grantor=${row.grantor}, admin=${row.admin_option}, inherit=${row.inherit_option}, set=${row.set_option})`;
}

/**
 * The Supabase bootstrap superuser records an ADMIN-only membership for
 * `postgres` on every custom role. INHERIT and SET are false, so `postgres`
 * does not inherit the role or assume it without changing the grant. The
 * database administrator remains trusted; this exception only recognizes the
 * exact documented bootstrap record, never a broad postgres/supabase_admin
 * exemption.
 */
export function validateOwnerGraph({
  ownerMembers,
  incomingMigratorMembers,
  ownerUpwardMemberships,
}) {
  const appOwnerRows = ownerMembers.filter(isApprovedAppOwnerMembership);
  if (appOwnerRows.length !== 1) {
    throw new OwnerGraphError(
      `${OWNER_ROLE} must have exactly one approved ${MIGRATION_ROLE} membership with admin=false, inherit=false, set=true.`,
    );
  }

  const unexpectedOwnerRows = ownerMembers.filter(
    (row) =>
      !isApprovedAppOwnerMembership(row) &&
      !isExactPlatformBootstrap(row, OWNER_ROLE),
  );
  if (unexpectedOwnerRows.length > 0) {
    throw new OwnerGraphError(
      `${OWNER_ROLE} has unexpected memberships: ${unexpectedOwnerRows
        .map(describeMember)
        .join(", ")}.`,
    );
  }

  const platformOwnerRows = ownerMembers.filter((row) =>
    isExactPlatformBootstrap(row, OWNER_ROLE),
  );
  if (platformOwnerRows.length > 1) {
    throw new OwnerGraphError(
      `${OWNER_ROLE} has more than one exact Supabase bootstrap membership.`,
    );
  }

  const unexpectedIncomingRows = incomingMigratorMembers.filter(
    (row) =>
      !isExactPlatformBootstrap(row, MIGRATION_ROLE),
  );
  if (unexpectedIncomingRows.length > 0) {
    throw new OwnerGraphError(
      `Unexpected members of ${MIGRATION_ROLE}: ${unexpectedIncomingRows
        .map(describeMember)
        .join(", ")}.`,
    );
  }

  const platformMigratorRows = incomingMigratorMembers.filter((row) =>
    isExactPlatformBootstrap(row, MIGRATION_ROLE),
  );
  if (platformMigratorRows.length > 1) {
    throw new OwnerGraphError(
      `${MIGRATION_ROLE} has more than one exact Supabase bootstrap membership.`,
    );
  }

  if (ownerUpwardMemberships.length > 0) {
    throw new OwnerGraphError(`${OWNER_ROLE} must not be a member of any role.`);
  }

  return {
    platformOwner: platformOwnerRows.length === 1,
    platformMigrator: platformMigratorRows.length === 1,
  };
}

export function isExactPlatformBootstrapMembership(row, grantedRole) {
  return isExactPlatformBootstrap(row, grantedRole);
}
