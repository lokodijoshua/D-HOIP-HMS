import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StaffAdmin } from "@/components/staff/StaffAdmin";
import { getStaffWorkspace } from "@/modules/staff/server/service";
import { PERMISSIONS } from "@/server/auth/permissions";
import { getCurrentEmployee, hasPermission, StaffPermissionDeniedError } from "@/server/auth/staff";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Staff provisioning" };

export default async function StaffPage() {
  const employee = await getCurrentEmployee();
  if (!employee || !hasPermission(employee, PERMISSIONS.employeeManage)) {
    redirect("/access-denied");
  }
  let workspace;
  try {
    workspace = await getStaffWorkspace();
  } catch (error) {
    if (error instanceof StaffPermissionDeniedError) {
      redirect("/access-denied");
    }
    throw error;
  }
  return <StaffAdmin workspace={workspace} />;
}
