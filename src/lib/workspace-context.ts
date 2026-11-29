export type WorkspaceContext = {
  title: string;
  breadcrumb: string;
  environment?: string;
};

export const defaultWorkspaceContext: WorkspaceContext = {
  title: "Workspace",
  breadcrumb: "D-HOIP",
  environment: "V1.0",
};

export const workspaceContextByPath: Record<string, WorkspaceContext> = {
  "/": {
    title: "Hospital overview",
    breadcrumb: "Operations / Overview",
    environment: "V1.0",
  },
  "/patients": {
    title: "Patient search",
    breadcrumb: "Registry / Patient search",
    environment: "Registry",
  },
  "/patients/new": {
    title: "Register patient",
    breadcrumb: "Registry / Registration",
    environment: "Registry",
  },
  "/doctor": {
    title: "Doctor workspace",
    breadcrumb: "Clinical / Doctor",
    environment: "Clinical",
  },
  "/staff": {
    title: "Staff provisioning",
    breadcrumb: "Administration / Staff",
    environment: "Administration",
  },
  "/departments": {
    title: "Departments",
    breadcrumb: "Administration / Departments",
    environment: "Administration",
  },
};

export function getWorkspaceContext(pathname: string): WorkspaceContext {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  const exact = workspaceContextByPath[normalized];
  if (exact) {
    return exact;
  }

  if (/^\/patients\/[^/]+$/.test(normalized)) {
    return {
      title: "Patient record",
      breadcrumb: "Registry / Patient record",
      environment: "Registry",
    };
  }
  if (/^\/doctor\/patients\/[^/]+$/.test(normalized)) {
    return {
      title: "Clinical workspace",
      breadcrumb: "Clinical / Patient workspace",
      environment: "Clinical",
    };
  }
  if (/^\/departments\/[^/]+$/.test(normalized)) {
    return {
      title: "Department",
      breadcrumb: "Administration / Department",
      environment: "Administration",
    };
  }

  return defaultWorkspaceContext;
}
