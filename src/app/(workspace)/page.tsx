import { DashboardView } from "@/components/dashboard/DashboardView";
import { getDashboardSummary } from "@/modules/operations/server/dashboard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const summary = await getDashboardSummary();
  return <DashboardView summary={summary} />;
}
