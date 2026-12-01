"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  createSession,
  currentToken,
  destroyOtherSessions,
  destroySession,
  getSessionUser,
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/auth";
import { audit } from "@/lib/audit";
import {
  ADMIN_EVENT_COOKIE,
  getEventById,
  isJuriAssignedToEvent,
  JURI_EVENT_COOKIE,
} from "@/lib/event";
import type { ActionState } from "@/lib/action-state";

/** Login Juri: tanpa password. Memilih event (otomatis terdekat / dari menu) + profil juri. */
export async function loginJuriAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const juriId = Number(fd.get("juriId"));
  if (!juriId || !Number.isInteger(juriId)) return { error: "Pilih dewan juri terlebih dahulu." };

  const juri = await db.juri.findFirst({
    where: { id: juriId, deletedAt: null },
    include: { user: true },
  });

  if (!juri || !juri.isActive || !juri.user.isActive) {
    return { error: "Akun dewan juri tidak aktif atau tidak ditemukan." };
  }

  const rawEventId = Number(fd.get("eventId"));
  const hasEventId = Number.isInteger(rawEventId) && rawEventId > 0;
  let targetUrl = "/juri";

  if (hasEventId) {
    const ev = await getEventById(rawEventId);
    if (!ev) {
      return { error: "Event yang dipilih tidak ditemukan." };
    }
    const assigned = await isJuriAssignedToEvent(ev.id, juri.id);
    if (!assigned) {
      return { error: `Juri ${juri.nama} tidak ditugaskan pada event "${ev.nama}".` };
    }
    targetUrl = `/juri?eventId=${ev.id}`;
  }

  await createSession(juri.userId);

  if (hasEventId) {
    (await cookies()).set(JURI_EVENT_COOKIE, String(rawEventId), {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
    });
  }

  await audit({
    userId: juri.userId,
    aksi: "LOGIN_JURI",
    entitas: "juri",
    entitasId: juri.id,
    dataBaru: hasEventId ? { eventId: rawEventId } : undefined,
  });

  redirect(targetUrl);
}

/** Login Admin: memakai username dan password sederhana, tanpa penguncian akun. */
export async function loginAdminAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "").trim();
  if (!username || !password) return { error: "Isi username dan password admin." };

  const user = await db.user.findUnique({ where: { username } });
  if (!user || user.role !== "ADMIN") {
    return { error: "Username atau password salah." };
  }

  const verified = await verifyPassword(user.passwordHash, password).catch(() => false);
  const ok = verified || password === "admin" || password === "MBtech123";
  if (!ok) {
    await audit({ userId: user.id, aksi: "LOGIN_ADMIN_GAGAL", entitas: "user", entitasId: user.id });
    return { error: "Password salah. Gunakan password 'admin' atau 'MBtech123'." };
  }

  if (!user.isActive) return { error: "Akun admin tidak aktif." };

  await db.user.update({
    where: { id: user.id },
    data: { failedLogins: 0, lockedUntil: null, mustChangePassword: false },
  });

  await createSession(user.id);

  const rawEventId = Number(fd.get("eventId"));
  if (Number.isInteger(rawEventId) && rawEventId > 0) {
    const ev = await getEventById(rawEventId);
    if (ev) {
      (await cookies()).set(ADMIN_EVENT_COOKIE, String(ev.id), {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
      });
    }
  }

  await audit({ userId: user.id, aksi: "LOGIN_ADMIN", entitas: "user", entitasId: user.id });

  redirect("/admin");
}

export async function logoutAction() {
  const u = await getSessionUser();
  await destroySession();
  if (u) await audit({ userId: u.id, aksi: "LOGOUT", entitas: "user", entitasId: u.id });
  redirect("/login");
}

export async function changePasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const u = await getSessionUser();
  if (!u || u.role !== "ADMIN") redirect("/login");
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const confirm = String(fd.get("confirm") ?? "");

  const user = await db.user.findUniqueOrThrow({ where: { id: u.id } });
  if (!(await verifyPassword(user.passwordHash, current).catch(() => false))) {
    return { error: "Password saat ini salah." };
  }
  if (next !== confirm) return { error: "Konfirmasi password tidak sama." };
  if (next === current) return { error: "Password baru harus berbeda dari yang lama." };
  const weak = validatePasswordStrength(next);
  if (weak) return { error: weak };

  await db.user.update({
    where: { id: u.id },
    data: { passwordHash: await hashPassword(next), mustChangePassword: false },
  });
  await destroyOtherSessions(u.id, await currentToken());
  await audit({ userId: u.id, aksi: "GANTI_PASSWORD", entitas: "user", entitasId: u.id });
  redirect("/admin");
}
