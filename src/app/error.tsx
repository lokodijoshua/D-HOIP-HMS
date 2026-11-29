"use client";

import { useEffect } from "react";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[D-HOIP] workspace error boundary", {
      digest: error.digest ?? null,
    });
  }, [error.digest]);

  const reference = error.digest ? error.digest.slice(0, 12) : "not available";

  return (
    <main
      style={{
        maxWidth: 640,
        margin: "10vh auto",
        padding: 32,
        background: "var(--surface)",
        border: "1px solid var(--line)",
        borderRadius: 3,
      }}
    >
      <h1 style={{ fontSize: 24, marginBottom: 12 }}>Something went wrong</h1>
      <p style={{ color: "var(--ink-muted)", lineHeight: 1.6 }}>
        The action could not be completed. If a save was in progress, confirm the
        record before retrying. Give the reference below to the system administrator
        if the problem continues.
      </p>
      <p style={{ marginTop: 16, fontFamily: "var(--font-mono)", fontSize: 13 }}>
        Reference: {reference}
      </p>
      <button
        type="button"
        onClick={reset}
        style={{
          marginTop: 24,
          padding: "10px 16px",
          background: "var(--teal)",
          color: "#fff",
          borderRadius: 3,
        }}
      >
        Try again
      </button>
    </main>
  );
}
