import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { buildRanking } from "@/lib/ranking";
import { formatEventMeta, resolveAdminEvent } from "@/lib/event";
import { LiveRankingDashboard } from "./LiveRankingDashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ranking Live" };

export default async function AdminDashboardPage() {
  await requireAdmin();
  const ev = await resolveAdminEvent();
  if (!ev) redirect("/admin/events");

  const data = await buildRanking(ev.id);

  return (
    <main className="mx-auto max-w-7xl px-4 py-5">
      <LiveRankingDashboard
        key={ev.id}
        initial={data}
        eventMeta={formatEventMeta(ev)}
      />
    </main>
  );
}
