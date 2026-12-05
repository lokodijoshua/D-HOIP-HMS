import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Access denied",
};

export default function AccessDeniedPage() {
  return (
    <main style={{ padding: "48px 24px", maxWidth: "680px", margin: "0 auto" }}>
      <h1 style={{ marginBottom: "16px" }}>Access denied</h1>
      <p>
        Your account is not authorized for this workspace. This can mean there
        is no active D-HOIP employee mapping, the employee is inactive, the role
        does not include the required permission, or a required department
        assignment is missing.
      </p>
      <p style={{ marginTop: "16px" }}>
        Ask a System Administrator to check the employee status, role and
        department assignment in Staff Provisioning.
      </p>
      <p style={{ marginTop: "24px" }}>
        <Link href="/sign-in">Return to sign in</Link>
      </p>
    </main>
  );
}
