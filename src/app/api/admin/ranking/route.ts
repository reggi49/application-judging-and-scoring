import { NextResponse } from "next/server";
import { apiUser } from "@/lib/dal";
import { buildRanking } from "@/lib/ranking";
import { resolveAdminEvent } from "@/lib/event";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const u = await apiUser("ADMIN");
  if (!u) return NextResponse.json({ error: "Tidak diizinkan." }, { status: 401 });

  const eventIdParam = new URL(req.url).searchParams.get("eventId");
  const explicitId = eventIdParam ? Number(eventIdParam) : null;
  const ev = await resolveAdminEvent(Number.isInteger(explicitId) ? explicitId : null);
  if (!ev) return NextResponse.json({ error: "Belum ada event." }, { status: 404 });

  const data = await buildRanking(ev.id);
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
