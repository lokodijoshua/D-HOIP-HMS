import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { isClerkConfigured } from "@/server/auth/clerk-config";
import { UnauthenticatedError } from "@/server/auth/clerk";
import { getCurrentEmployee } from "@/server/auth/staff";

export default async function WorkspaceLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  if (!isClerkConfigured()) {
    redirect("/sign-in");
  }

  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  try {
    const employee = await getCurrentEmployee();
    if (!employee) {
      redirect("/access-denied");
    }
    return <AppShell permissionKeys={employee.permissionKeys}>{children}</AppShell>;
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      redirect("/sign-in");
    }
    throw error;
  }
}
