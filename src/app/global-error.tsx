"use client";

import { useEffect } from "react";
import "./globals.css";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[D-HOIP] global error boundary", {
      digest: error.digest ?? null,
    });
  }, [error.digest]);

  return (
    <html lang="en">
      <body>
        <main style={{ maxWidth: 640, margin: "10vh auto", padding: 32 }}>
          <h1 style={{ fontSize: 24, marginBottom: 12 }}>D-HOIP is unavailable</h1>
          <p style={{ color: "var(--ink-muted)", lineHeight: 1.6 }}>
            The application could not load. Try again. If the problem continues,
            contact the system administrator with reference{" "}
            {error.digest ? error.digest.slice(0, 12) : "not available"}.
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
      </body>
    </html>
  );
}
