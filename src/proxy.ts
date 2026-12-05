import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { isClerkConfigured } from "./server/auth/clerk-config";

function isProtectedPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/patients" ||
    pathname.startsWith("/patients/") ||
    pathname === "/doctor" ||
    pathname.startsWith("/doctor/") ||
    pathname === "/departments" ||
    pathname.startsWith("/departments/") ||
    pathname === "/staff" ||
    pathname.startsWith("/staff/")
  );
}

export default isClerkConfigured()
  ? clerkMiddleware(async (auth, request) => {
      if (isProtectedPath(request.nextUrl.pathname)) {
        await auth.protect();
      }
    })
  : () => NextResponse.next();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/:path*",
  ],
};
