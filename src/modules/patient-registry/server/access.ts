import { requireCurrentEmployee, requirePermission } from "@/server/auth/staff";
import { getDb } from "@/server/db/client";
import {
  DrizzlePatientRepository,
  type PatientRegistryActor,
} from "./drizzle-repository";
import {
  createPatientRegistryService,
  type PatientRegistryService,
} from "./service";

export type PatientRegistryAccess = {
  service: PatientRegistryService;
  actor: PatientRegistryActor;
  employee: Awaited<ReturnType<typeof requireCurrentEmployee>>;
};

export async function getPatientRegistryAccess(
  requiredPermission?: string,
): Promise<PatientRegistryAccess> {
  const employee = await requireCurrentEmployee();
  if (requiredPermission) {
    requirePermission(employee, requiredPermission);
  }

  const actor: PatientRegistryActor = {
    subject: employee.clerkUserId,
    label: employee.displayName,
  };

  return {
    actor,
    employee,
    service: createPatientRegistryService(
      new DrizzlePatientRepository(getDb(), actor),
    ),
  };
}
