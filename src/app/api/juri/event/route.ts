import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { apiUser, sameOrigin } from "@/lib/dal";
import { isJuriAssignedToEvent, JURI_EVENT_COOKIE } from "@/lib/event";

export const runtime = "nodejs";

const bodySchema = z.object({
  eventId: z.coerce.number().int().positive(),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const u = await apiUser("JURI");
  if (!u?.juri) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "eventId tidak valid" }, { status: 400 });

  const assigned = await isJuriAssignedToEvent(parsed.data.eventId, u.juri.id);
  if (!assigned) return NextResponse.json({ error: "Tidak ditugaskan di event ini" }, { status: 403 });

  (await cookies()).set(JURI_EVENT_COOKIE, String(parsed.data.eventId), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });

  return NextResponse.json({ ok: true });
}
