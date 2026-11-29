export type NavigationItem = {
  label: string;
  href?: string;
  requiresAny?: string[];
};

export type NavigationGroup = {
  label: string;
  planned?: boolean;
  items: NavigationItem[];
};

// Groups describe workspaces and shared capabilities, not the department registry.
export const navigationGroups: NavigationGroup[] = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/" }],
  },
  {
    label: "Registry",
    items: [
      {
        label: "Patient search",
        href: "/patients",
        requiresAny: ["patient.search", "patient.read"],
      },
      {
        label: "Register patient",
        href: "/patients/new",
        requiresAny: ["patient.register"],
      },
    ],
  },
  {
    label: "Clinical",
    items: [
      {
        label: "Doctor workspace",
        href: "/doctor",
        requiresAny: ["encounter.read", "encounter.create", "encounter.read.all"],
      },
      { label: "Nursing" },
      { label: "Emergency" },
      { label: "Ward" },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        label: "Departments",
        href: "/departments",
        requiresAny: [
          "department.manage",
          "department.create",
          "department.admin.all",
          "system.admin",
        ],
      },
      {
        label: "Staff provisioning",
        href: "/staff",
        requiresAny: ["employee.manage"],
      },
      {
        label: "Roles and permissions",
        requiresAny: ["role.manage"],
      },
    ],
  },
  {
    label: "Diagnostics & pharmacy",
    planned: true,
    items: [
      { label: "Laboratory" },
      { label: "Radiology" },
      { label: "Pharmacy" },
      { label: "Inventory" },
    ],
  },
  {
    label: "Revenue & claims",
    planned: true,
    items: [{ label: "Billing" }, { label: "Claims & HMO" }],
  },
  {
    label: "Specialist services",
    planned: true,
    items: [
      { label: "Theatre" },
      { label: "Maternity" },
      { label: "Ophthalmology" },
    ],
  },
];

export function visibleNavigationGroups(
  permissionKeys: readonly string[],
): NavigationGroup[] {
  return navigationGroups
    .filter((group) => !group.planned)
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          !item.requiresAny ||
          item.requiresAny.some((permission) => permissionKeys.includes(permission)),
      ),
    }))
    .filter((group) => group.items.length > 0);
}
