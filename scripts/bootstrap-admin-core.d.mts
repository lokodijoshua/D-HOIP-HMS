export function verifyClerkUser(
  userId: string,
  secret: string,
  fetchImpl?: typeof fetch,
): Promise<{ userId: string; email: string; firstName: string; lastName: string }>;
export function bootstrapFirstAdmin(
  sql: unknown,
  clerk: { userId: string; email: string; firstName: string; lastName: string },
  employeeNumber: string,
): Promise<string>;
