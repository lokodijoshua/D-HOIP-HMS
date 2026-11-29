export async function verifyClerkUser(userId, secret, fetchImpl = fetch) {
  const response = await fetchImpl(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error("Clerk identity verification failed.");
  }
  const user = await response.json();
  if (user.id !== userId) {
    throw new Error("Clerk identity verification returned a different user.");
  }
  const primary = (user.email_addresses ?? []).find(
    (email) => email.id === user.primary_email_address_id,
  );
  if (!primary || primary.verification?.status !== "verified") {
    throw new Error("The Clerk user must have a verified primary email address.");
  }
  return {
    userId: user.id,
    email: String(primary.email_address).trim().toLowerCase(),
    firstName: user.first_name ?? "",
    lastName: user.last_name ?? "",
  };
}

export async function bootstrapFirstAdmin(sql, clerk, employeeNumber) {
  return sql.begin(async (tx) => {
    await tx.unsafe("set local role dhoip_owner");
    await tx`select pg_advisory_xact_lock(293270931793)`;

    const [existing] = await tx`
      select count(*)::int as count
      from dhoip.employee_roles er
      join dhoip.roles r on r.id = er.role_id
      join dhoip.employees e on e.id = er.employee_id
      where r.key = 'system_admin'
        and er.revoked_at is null
    `;
    if (Number(existing?.count ?? 0) > 0) {
      throw new Error("A first administrator already exists; bootstrap is closed.");
    }

    const [duplicate] = await tx`
      select id from dhoip.employees where clerk_user_id = ${clerk.userId} limit 1
    `;
    if (duplicate) {
      throw new Error("That Clerk identity is already linked to an employee.");
    }

    const [role] = await tx`
      select id from dhoip.roles where key = 'system_admin' and active limit 1
    `;
    if (!role) {
      throw new Error("The active system_admin role is missing.");
    }

    const [employee] = await tx`
      insert into dhoip.employees
        (clerk_user_id, employee_number, first_name, last_name, email, status)
      values
        (${clerk.userId}, ${employeeNumber}, ${clerk.firstName}, ${clerk.lastName}, ${clerk.email}, 'active')
      returning id
    `;
    await tx`
      insert into dhoip.employee_roles (employee_id, role_id)
      values (${employee.id}, ${role.id})
    `;
    await tx`
      insert into dhoip.employee_audit_events
        (employee_id, actor_id, action, detail)
      values
        (${employee.id}, ${employee.id}, 'employee.bootstrap', 'First administrator provisioned by controlled bootstrap.')
    `;
    return employee.id;
  });
}
