import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";
import { isClerkConfigured } from "@/server/auth/clerk-config";

export const metadata: Metadata = {
  title: "Sign in",
};

export default function SignInPage() {
  if (!isClerkConfigured()) {
    return (
      <main style={{ padding: "48px 24px", maxWidth: "640px", margin: "0 auto" }}>
        <h1 style={{ marginBottom: "16px" }}>Authentication is not configured</h1>
        <p>
          Set <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{" "}
          <code>CLERK_SECRET_KEY</code> through the approved environment secret
          process before signing in.
        </p>
      </main>
    );
  }

  return (
    <main style={{ padding: "48px 24px" }}>
      <SignIn routing="path" path="/sign-in" />
    </main>
  );
}
