"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/dal";
import { audit } from "@/lib/audit";
import {
  ADMIN_EVENT_COOKIE,
  DEFAULT_KRITERIA_TEMPLATES,
  getEventById,
  resolveAdminEvent,
} from "@/lib/event";
import { hashPassword, validatePasswordStrength } from "@/lib/auth";
import { formatKodeKarya, isAkronimValid, normalizeAkronim } from "@/lib/kode";
import { persenToBp } from "@/lib/scoring";
import { removeStoredImage } from "@/lib/images";
import { unlockPenilaian } from "@/lib/penilaian";
import { restoreDatabaseBackup, runBackup, sanitizeBackupTag } from "@/lib/backup";
import type { ActionState } from "@/lib/action-state";

const fail = (error: string): ActionState => ({ error });
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Input tidak valid.";

function isUnique(e: unknown, field?: string) {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    e.code === "P2002" &&
    (!field || String((e.meta as { target?: unknown })?.target ?? "").includes(field))
  );
}

function genPassword(): string {
  const alpha = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  for (;;) {
    let p = "";
    for (let i = 0; i < 10; i++) p += alpha[randomInt(alpha.length)];
    if (!validatePasswordStrength(p)) return p;
  }
}

function revalidateAllEventPaths(karyaId?: number, kodeKarya?: string) {
  revalidatePath("/admin", "layout");
  revalidatePath("/admin");
  revalidatePath("/admin/events");
  revalidatePath("/admin/peserta");
  revalidatePath("/admin/karya");
  revalidatePath("/admin/karya/label");
  revalidatePath("/admin/kriteria");
  revalidatePath("/admin/juri");
  revalidatePath("/admin/nilai");
  revalidatePath("/admin/nilai/input");
  revalidatePath("/admin/berita-acara");
  revalidatePath("/juri");
  if (karyaId) revalidatePath(`/admin/karya/${karyaId}`);
  if (kodeKarya) revalidatePath(`/juri/karya/${kodeKarya}`);
}

/* ------------------------------------------------------------------ */
/*  Event                                                              */
/* ------------------------------------------------------------------ */

export async function selectAdminEventAction(fd: FormData) {
  await requireAdmin();
  const eventId = Number(fd.get("eventId"));
  if (!Number.isInteger(eventId) || eventId <= 0) return;
  const ev = await getEventById(eventId);
  if (!ev) return;

  (await cookies()).set(ADMIN_EVENT_COOKIE, String(ev.id), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });
  revalidateAllEventPaths();
}

const eventSchema = z.object({
  nama: z.string().trim().min(3, "Nama event minimal 3 karakter.").max(160, "Nama event maksimal 160 karakter."),
  tanggal: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Format tanggal harus YYYY-MM-DD.")
    .optional()
    .transform((v) => (v ? v : null)),
  lokasi: z
    .string()
    .trim()
    .max(160, "Lokasi maksimal 160 karakter.")
    .optional()
    .transform((v) => (v ? v : null)),
});

function parseJuriIdsFromFd(fd: FormData): number[] {
  const raw = fd.getAll("juriIds");
  const ids = new Set<number>();
  for (const v of raw) {
    const n = Number(v);
    if (Number.isInteger(n) && n > 0) ids.add(n);
  }
  return Array.from(ids);
}

function parseEventIdsFromFd(fd: FormData): number[] {
  const raw = fd.getAll("eventIds");
  const ids = new Set<number>();
  for (const v of raw) {
    const n = Number(v);
    if (Number.isInteger(n) && n > 0) ids.add(n);
  }
  return Array.from(ids);
}

export async function createEventAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = eventSchema.safeParse({
    nama: fd.get("nama"),
    tanggal: fd.get("tanggal") ?? "",
    lokasi: fd.get("lokasi") ?? "",
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));

  const slotsParsed = z.coerce
    .number()
    .int()
    .min(0, "Slot awal minimal 0.")
    .max(250, "Slot awal maksimal 250.")
    .safeParse(fd.get("initialSlots") ?? "100");
  if (!slotsParsed.success) return fail(firstIssue(slotsParsed.error));

  const juriIds = parseJuriIdsFromFd(fd);

  const created = await db.$transaction(async (tx) => {
    const ev = await tx.event.create({
      data: {
        nama: parsed.data.nama,
        tanggal: parsed.data.tanggal,
        lokasi: parsed.data.lokasi,
        isSelesai: false,
      },
    });

    // Salin 4 kriteria default ke event baru (bisa di-custom selama belum ada nilai masuk)
    await tx.kriteria.createMany({
      data: DEFAULT_KRITERIA_TEMPLATES.map((k) => ({ ...k, eventId: ev.id })),
    });

    // Tugaskan juri yang dicentang
    if (juriIds.length > 0) {
      const validJuri = await tx.juri.findMany({
        where: { id: { in: juriIds }, deletedAt: null },
        select: { id: true },
      });
      if (validJuri.length > 0) {
        await tx.eventJuri.createMany({
          data: validJuri.map((j) => ({ eventId: ev.id, juriId: j.id })),
        });
      }
    }

    // Siapkan slot awal (001..N) bila diminta
    for (let i = 1; i <= slotsParsed.data; i++) {
      const nomorStr = String(i).padStart(3, "0");
      const peserta = await tx.peserta.create({
        data: {
          eventId: ev.id,
          kodePeserta: nomorStr,
          nama: `Peserta #${nomorStr}`,
          karyaCounter: 1,
        },
      });
      await tx.karya.create({
        data: {
          eventId: ev.id,
          pesertaId: peserta.id,
          akronimKarya: "RW",
          noUrut: 1,
          kodeKarya: nomorStr,
          namaKarya: `Nomor ${nomorStr}`,
          deskripsi: null,
        },
      });
    }

    return ev;
  });

  (await cookies()).set(ADMIN_EVENT_COOKIE, String(created.id), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });

  await audit({
    userId: admin.id,
    aksi: "BUAT_EVENT",
    entitas: "event",
    entitasId: created.id,
    dataBaru: { ...parsed.data, initialSlots: slotsParsed.data, juriIds },
  });

  revalidateAllEventPaths();
  return {
    ok: true,
    message: `Event "${created.nama}" berhasil dibuat (${slotsParsed.data} slot awal disiapkan) dan dipilih sebagai event aktif admin.`,
  };
}

export async function updateEventAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id) || id <= 0) return fail("ID event tidak valid.");

  const old = await db.event.findUnique({ where: { id } });
  if (!old) return fail("Event tidak ditemukan.");

  const parsed = eventSchema.safeParse({
    nama: fd.get("nama"),
    tanggal: fd.get("tanggal") ?? "",
    lokasi: fd.get("lokasi") ?? "",
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));

  const hasJuriSection = fd.get("includeJuri") === "1";
  const nextJuriIds = parseJuriIdsFromFd(fd);

  if (hasJuriSection) {
    // Pastikan juri yang sudah memiliki penilaian di event ini tidak di-uncheck
    const scoredJudges = await db.penilaian.findMany({
      where: { karya: { eventId: id } },
      distinct: ["juriId"],
      select: { juriId: true, juri: { select: { nama: true, kodeJuri: true } } },
    });
    const nextSet = new Set(nextJuriIds);
    const blocked = scoredJudges.find((s) => !nextSet.has(s.juriId));
    if (blocked) {
      return fail(
        `Juri ${blocked.juri.kodeJuri} (${blocked.juri.nama}) sudah memiliki data nilai di event ini dan tidak bisa dilepas penugasannya.`,
      );
    }
  }

  await db.$transaction(async (tx) => {
    await tx.event.update({
      where: { id },
      data: {
        nama: parsed.data.nama,
        tanggal: parsed.data.tanggal,
        lokasi: parsed.data.lokasi,
      },
    });

    if (hasJuriSection) {
      const validJuri =
        nextJuriIds.length > 0
          ? await tx.juri.findMany({
              where: { id: { in: nextJuriIds }, deletedAt: null },
              select: { id: true },
            })
          : [];
      await tx.eventJuri.deleteMany({ where: { eventId: id } });
      if (validJuri.length > 0) {
        await tx.eventJuri.createMany({
          data: validJuri.map((j) => ({ eventId: id, juriId: j.id })),
        });
      }
    }
  });

  await audit({
    userId: admin.id,
    aksi: "UBAH_EVENT",
    entitas: "event",
    entitasId: id,
    dataLama: { nama: old.nama, tanggal: old.tanggal, lokasi: old.lokasi },
    dataBaru: { ...parsed.data, ...(hasJuriSection ? { juriIds: nextJuriIds } : {}) },
  });

  revalidateAllEventPaths();
  return { ok: true, message: `Informasi event "${parsed.data.nama}" berhasil diperbarui.` };
}

export async function toggleEventSelesaiAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = Number(fd.get("eventId"));
  if (!Number.isInteger(id) || id <= 0) return fail("ID event tidak valid.");

  const ev = await db.event.findUnique({ where: { id } });
  if (!ev) return fail("Event tidak ditemukan.");

  const nextSelesai = !ev.isSelesai;
  await db.event.update({ where: { id }, data: { isSelesai: nextSelesai } });

  await audit({
    userId: admin.id,
    aksi: nextSelesai ? "SELESAI_EVENT" : "BUKA_EVENT",
    entitas: "event",
    entitasId: id,
    dataLama: { isSelesai: ev.isSelesai },
    dataBaru: { isSelesai: nextSelesai },
  });

  revalidateAllEventPaths();
  return {
    ok: true,
    message: nextSelesai
      ? `Event "${ev.nama}" ditandai SELESAI (nilai & data terkunci read-only).`
      : `Event "${ev.nama}" dibuka kembali.`,
  };
}

/* ------------------------------------------------------------------ */
/*  Peserta                                                            */
/* ------------------------------------------------------------------ */

const pesertaSchema = z.object({
  kodePeserta: z
    .string()
    .transform(normalizeAkronim)
    .refine(isAkronimValid, "ID Peserta (akronim) harus 2–5 karakter huruf besar/angka."),
  nama: z.string().trim().min(2, "Nama minimal 2 karakter.").max(150),
  deskripsi: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((v) => v || null),
});

export async function createPesertaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const rawEventId = Number(fd.get("eventId"));
  const ev = await resolveAdminEvent(Number.isInteger(rawEventId) && rawEventId > 0 ? rawEventId : null);
  if (!ev) return fail("Pilih atau buat Event terlebih dahulu.");
  if (ev.isSelesai) return fail(`Event "${ev.nama}" sudah selesai (read-only).`);

  const r = pesertaSchema.safeParse(Object.fromEntries(fd));
  if (!r.success) return fail(firstIssue(r.error));
  try {
    const p = await db.peserta.create({ data: { ...r.data, eventId: ev.id } });
    await audit({
      userId: admin.id,
      aksi: "BUAT_PESERTA",
      entitas: "peserta",
      entitasId: p.id,
      dataBaru: { eventId: ev.id, ...r.data },
    });
  } catch (e) {
    if (isUnique(e)) return fail(`ID Peserta "${r.data.kodePeserta}" sudah dipakai di event ini.`);
    throw e;
  }
  revalidateAllEventPaths();
  return { ok: true, message: `Peserta ${r.data.kodePeserta} ditambahkan ke ${ev.nama}.` };
}

export async function updatePesertaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const old = await db.peserta.findFirst({ where: { id, deletedAt: null }, include: { event: true } });
  if (!old) return fail("Peserta tidak ditemukan.");
  if (old.event.isSelesai) return fail(`Event "${old.event.nama}" sudah selesai (read-only).`);

  const r = pesertaSchema.safeParse({
    ...Object.fromEntries(fd),
    kodePeserta: old.karyaCounter > 0 ? old.kodePeserta : fd.get("kodePeserta"),
  });
  if (!r.success) return fail(firstIssue(r.error));
  try {
    await db.peserta.update({
      where: { id },
      data: { ...r.data, kodePeserta: old.karyaCounter > 0 ? old.kodePeserta : r.data.kodePeserta },
    });
  } catch (e) {
    if (isUnique(e)) return fail(`ID Peserta "${r.data.kodePeserta}" sudah dipakai di event ini.`);
    throw e;
  }
  await audit({
    userId: admin.id,
    aksi: "UBAH_PESERTA",
    entitas: "peserta",
    entitasId: id,
    dataLama: { kodePeserta: old.kodePeserta, nama: old.nama, deskripsi: old.deskripsi },
    dataBaru: r.data,
  });
  revalidateAllEventPaths();
  revalidatePath(`/admin/peserta/${id}`);
  return { ok: true, message: "Perubahan disimpan." };
}

export async function deletePesertaAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const p = await db.peserta.findFirst({ where: { id, deletedAt: null }, include: { event: true } });
  if (!p || p.event.isSelesai) return;
  if (p.karyaCounter > 0) return;
  await db.peserta.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({
    userId: admin.id,
    aksi: "HAPUS_PESERTA",
    entitas: "peserta",
    entitasId: id,
    dataLama: { eventId: p.eventId, kodePeserta: p.kodePeserta, nama: p.nama },
  });
  revalidateAllEventPaths();
  redirect("/admin/peserta");
}

const syncTotalSchema = z.object({
  total: z.coerce.number().int().min(1, "Minimal 1 peserta.").max(250, "Maksimal 250 peserta."),
});

/** Menyesuaikan jumlah slot peserta & karya (001..N) pada event tertentu secara instan. */
export async function syncTotalPesertaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const rawEventId = Number(fd.get("eventId"));
  const ev = await resolveAdminEvent(Number.isInteger(rawEventId) && rawEventId > 0 ? rawEventId : null);
  if (!ev) return fail("Pilih atau buat Event terlebih dahulu.");
  if (ev.isSelesai) return fail(`Event "${ev.nama}" sudah selesai (read-only).`);

  const r = syncTotalSchema.safeParse({ total: fd.get("total") });
  if (!r.success) return fail(firstIssue(r.error));

  const target = r.data.total;
  const now = new Date();
  let createdOrRestored = 0;
  let hiddenCount = 0;
  const protectedKodes: string[] = [];

  await db.$transaction(async (tx) => {
    for (let i = 1; i <= target; i++) {
      const nomorStr = String(i).padStart(3, "0");
      let peserta = await tx.peserta.findUnique({
        where: { eventId_kodePeserta: { eventId: ev.id, kodePeserta: nomorStr } },
      });
      if (!peserta) {
        peserta = await tx.peserta.create({
          data: {
            eventId: ev.id,
            kodePeserta: nomorStr,
            nama: `Peserta #${nomorStr}`,
            karyaCounter: 1,
          },
        });
        createdOrRestored++;
      } else if (peserta.deletedAt !== null) {
        peserta = await tx.peserta.update({
          where: { id: peserta.id },
          data: { deletedAt: null },
        });
        createdOrRestored++;
      }

      const karya = await tx.karya.findUnique({
        where: { eventId_kodeKarya: { eventId: ev.id, kodeKarya: nomorStr } },
      });
      if (!karya) {
        await tx.karya.create({
          data: {
            eventId: ev.id,
            pesertaId: peserta.id,
            akronimKarya: "RW",
            noUrut: 1,
            kodeKarya: nomorStr,
            namaKarya: `Nomor ${nomorStr}`,
            deskripsi: null,
          },
        });
      } else if (karya.deletedAt !== null) {
        await tx.karya.update({
          where: { id: karya.id },
          data: { deletedAt: null },
        });
      }
    }

    const activePeserta = await tx.peserta.findMany({
      where: { eventId: ev.id, deletedAt: null },
      include: {
        karya: {
          where: { deletedAt: null },
          include: { _count: { select: { penilaian: true } } },
        },
      },
    });

    for (const p of activePeserta) {
      if (!/^\d{3}$/.test(p.kodePeserta)) continue;
      const num = parseInt(p.kodePeserta, 10);
      if (num <= target) continue;

      const hasScores = p.karya.some((k) => k._count.penilaian > 0);
      if (hasScores) {
        protectedKodes.push(p.kodePeserta);
        continue;
      }

      await tx.karya.updateMany({
        where: { pesertaId: p.id, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.peserta.update({
        where: { id: p.id },
        data: { deletedAt: now },
      });
      hiddenCount++;
    }
  });

  await audit({
    userId: admin.id,
    aksi: "ATUR_TOTAL_PESERTA",
    entitas: "peserta",
    dataBaru: { eventId: ev.id, target, createdOrRestored, hiddenCount, protectedKodes },
  });

  revalidateAllEventPaths();

  if (protectedKodes.length > 0) {
    return {
      ok: true,
      message: `Total peserta "${ev.nama}" disesuaikan ke ${target}. Slot ${protectedKodes.join(", ")} tetap dipertahankan karena sudah memiliki nilai.`,
    };
  }
  return {
    ok: true,
    message: `Total peserta "${ev.nama}" berhasil disesuaikan menjadi ${target} peserta (001–${String(target).padStart(3, "0")}).`,
  };
}

/* ------------------------------------------------------------------ */
/*  Karya                                                              */
/* ------------------------------------------------------------------ */

const karyaSchema = z.object({
  pesertaId: z.coerce.number().int().positive("Pilih peserta."),
  akronimKarya: z
    .string()
    .transform(normalizeAkronim)
    .refine(isAkronimValid, "Akronim karya harus 2–5 karakter huruf besar/angka."),
  namaKarya: z.string().trim().min(2, "Nama karya minimal 2 karakter.").max(150),
  deskripsi: z
    .string()
    .trim()
    .max(4000)
    .optional()
    .transform((v) => v || null),
});

export async function createKaryaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const r = karyaSchema.safeParse(Object.fromEntries(fd));
  if (!r.success) return fail(firstIssue(r.error));

  let karyaId: number;
  try {
    const created = await db.$transaction(async (tx) => {
      const pBefore = await tx.peserta.findFirst({
        where: { id: r.data.pesertaId, deletedAt: null },
        include: { event: true },
      });
      if (!pBefore) throw new Error("PESERTA_TIDAK_ADA");
      if (pBefore.event.isSelesai) throw new Error("EVENT_SELESAI");

      const n = await tx.$executeRaw`UPDATE peserta SET karya_counter = karya_counter + 1 WHERE id = ${r.data.pesertaId} AND deleted_at IS NULL`;
      if (n !== 1) throw new Error("PESERTA_TIDAK_ADA");
      const p = await tx.peserta.findUniqueOrThrow({ where: { id: r.data.pesertaId } });
      if (p.karyaCounter > 999) throw new Error("URUT_PENUH");
      return tx.karya.create({
        data: {
          eventId: p.eventId,
          pesertaId: p.id,
          akronimKarya: r.data.akronimKarya,
          noUrut: p.karyaCounter,
          kodeKarya: formatKodeKarya(p.kodePeserta, r.data.akronimKarya, p.karyaCounter),
          namaKarya: r.data.namaKarya,
          deskripsi: r.data.deskripsi,
        },
      });
    });
    karyaId = created.id;
    await audit({
      userId: admin.id,
      aksi: "BUAT_KARYA",
      entitas: "karya",
      entitasId: created.id,
      dataBaru: { eventId: created.eventId, kode: created.kodeKarya, ...r.data },
    });
  } catch (e) {
    if (e instanceof Error && e.message === "PESERTA_TIDAK_ADA") return fail("Peserta tidak ditemukan.");
    if (e instanceof Error && e.message === "EVENT_SELESAI") return fail("Event sudah ditandai Selesai (read-only).");
    if (e instanceof Error && e.message === "URUT_PENUH") return fail("Nomor urut karya peserta ini sudah mencapai 999.");
    throw e;
  }
  revalidateAllEventPaths(karyaId);
  redirect(`/admin/karya/${karyaId}?baru=1`);
}

export async function updateKaryaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const old = await db.karya.findFirst({
    where: { id, deletedAt: null },
    include: { peserta: true, event: true },
  });
  if (!old) return fail("Karya tidak ditemukan.");
  if (old.event.isSelesai) return fail(`Event "${old.event.nama}" sudah selesai (read-only).`);

  const r = z
    .object({
      namaKarya: karyaSchema.shape.namaKarya,
      whatsapp: z
        .string()
        .trim()
        .regex(/^\d*$/, "Nomor WhatsApp harus berupa angka saja.")
        .max(25, "Nomor WhatsApp maksimal 25 digit.")
        .optional()
        .transform((v) => (v ? v : null)),
      deskripsi: karyaSchema.shape.deskripsi,
    })
    .safeParse(Object.fromEntries(fd));
  if (!r.success) return fail(firstIssue(r.error));

  const hasShowDesk = fd.get("includeDeskripsi") === "1";
  const dataToSave = hasShowDesk
    ? r.data
    : { namaKarya: r.data.namaKarya, whatsapp: r.data.whatsapp };

  await db.$transaction(async (tx) => {
    await tx.karya.update({ where: { id }, data: dataToSave });
    if (old.pesertaId) {
      await tx.peserta.update({ where: { id: old.pesertaId }, data: { nama: r.data.namaKarya } });
    }
  });
  await audit({
    userId: admin.id,
    aksi: "UBAH_KARYA",
    entitas: "karya",
    entitasId: id,
    dataLama: { eventId: old.eventId, namaKarya: old.namaKarya, whatsapp: old.whatsapp, deskripsi: old.deskripsi },
    dataBaru: dataToSave,
  });
  revalidateAllEventPaths(id, old.kodeKarya);
  return { ok: true, message: "Perubahan disimpan." };
}

export async function deleteKaryaAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const k = await db.karya.findFirst({ where: { id, deletedAt: null }, include: { event: true } });
  if (!k || k.event.isSelesai) return;
  const adaNilai = await db.penilaian.count({ where: { karyaId: id } });
  if (adaNilai > 0) return;
  await db.karya.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ userId: admin.id, aksi: "HAPUS_KARYA", entitas: "karya", entitasId: id, dataLama: { eventId: k.eventId, kode: k.kodeKarya } });
  revalidateAllEventPaths();
  redirect("/admin/karya");
}

export async function deleteFotoAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const g = await db.karyaGambar.findUnique({ where: { id }, include: { karya: { include: { event: true } } } });
  if (!g || g.karya.event.isSelesai) return;
  await db.$transaction(async (tx) => {
    await tx.karyaGambar.delete({ where: { id } });
    if (g.isCover) {
      const first = await tx.karyaGambar.findFirst({ where: { karyaId: g.karyaId }, orderBy: { urutan: "asc" } });
      if (first) await tx.karyaGambar.update({ where: { id: first.id }, data: { isCover: true } });
    }
  });
  await removeStoredImage(g.filename, g.thumbFilename);
  await audit({ userId: admin.id, aksi: "HAPUS_FOTO", entitas: "karya", entitasId: g.karyaId, dataLama: { eventId: g.karya.eventId, gambarId: id } });
  revalidateAllEventPaths(g.karyaId, g.karya.kodeKarya);
}

export async function setCoverAction(fd: FormData) {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const g = await db.karyaGambar.findUnique({ where: { id }, include: { karya: { include: { event: true } } } });
  if (!g || g.karya.event.isSelesai) return;
  await db.$transaction([
    db.karyaGambar.updateMany({ where: { karyaId: g.karyaId }, data: { isCover: false } }),
    db.karyaGambar.update({ where: { id }, data: { isCover: true } }),
  ]);
  revalidateAllEventPaths(g.karyaId, g.karya.kodeKarya);
}

export async function moveFotoAction(fd: FormData) {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const dir = String(fd.get("dir")) === "up" ? -1 : 1;
  const g = await db.karyaGambar.findUnique({ where: { id }, include: { karya: { include: { event: true } } } });
  if (!g || g.karya.event.isSelesai) return;
  const all = await db.karyaGambar.findMany({ where: { karyaId: g.karyaId }, orderBy: [{ urutan: "asc" }, { id: "asc" }] });
  const i = all.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return;
  const reordered = [...all];
  [reordered[i], reordered[j]] = [reordered[j], reordered[i]];
  await db.$transaction(reordered.map((x, idx) => db.karyaGambar.update({ where: { id: x.id }, data: { urutan: idx } })));
  revalidateAllEventPaths(g.karyaId, g.karya.kodeKarya);
}

/* ------------------------------------------------------------------ */
/*  Juri (Master Juri + Checklist Penugasan Event)                    */
/* ------------------------------------------------------------------ */

const juriSchema = z.object({
  kodeJuri: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,20}$/, "ID Juri 2–20 karakter (huruf/angka/-/_)."),
  nama: z.string().trim().min(2, "Nama minimal 2 karakter.").max(120),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{2,50}$/, "Username 2–50 karakter.")
    .optional(),
});

export async function createJuriAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const r = juriSchema.safeParse(Object.fromEntries(fd));
  if (!r.success) return fail(firstIssue(r.error));

  const eventIds = parseEventIdsFromFd(fd);
  const username = r.data.username || r.data.kodeJuri.toLowerCase();
  const dummyPassword = genPassword();

  try {
    await db.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          username,
          passwordHash: await hashPassword(dummyPassword),
          role: "JURI",
          mustChangePassword: false,
        },
      });
      const j = await tx.juri.create({ data: { kodeJuri: r.data.kodeJuri, nama: r.data.nama, userId: u.id } });
      if (eventIds.length > 0) {
        const validEvents = await tx.event.findMany({ where: { id: { in: eventIds } }, select: { id: true } });
        if (validEvents.length > 0) {
          await tx.eventJuri.createMany({
            data: validEvents.map((ev) => ({ eventId: ev.id, juriId: j.id })),
          });
        }
      }
      await audit({
        userId: admin.id,
        aksi: "BUAT_JURI",
        entitas: "juri",
        entitasId: j.id,
        dataBaru: { kodeJuri: r.data.kodeJuri, nama: r.data.nama, eventIds },
      });
    });
  } catch (e) {
    if (isUnique(e, "username")) return fail(`Username/ID "${username}" sudah dipakai.`);
    if (isUnique(e, "kode_juri")) return fail(`ID Juri "${r.data.kodeJuri}" sudah dipakai.`);
    if (isUnique(e)) return fail("ID Juri atau username sudah dipakai.");
    throw e;
  }
  revalidateAllEventPaths();
  revalidatePath("/login");
  return {
    ok: true,
    message: `Juri ${r.data.kodeJuri} (${r.data.nama}) berhasil didaftarkan (${eventIds.length} event ditugaskan).`,
  };
}

export async function updateJuriAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const nama = z.string().trim().min(2, "Nama juri minimal 2 karakter.").max(120).safeParse(fd.get("nama"));
  if (!nama.success) return fail("Nama juri minimal 2 karakter.");

  const rawKode = fd.get("kodeJuri");
  const hasKode = typeof rawKode === "string" && rawKode.trim().length > 0;
  const kodeParsed = hasKode
    ? z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9_-]{2,20}$/, "ID Juri 2–20 karakter (huruf/angka/-/_).")
        .safeParse(rawKode)
    : null;
  if (kodeParsed && !kodeParsed.success) return fail(firstIssue(kodeParsed.error));

  const j = await db.juri.findFirst({ where: { id, deletedAt: null } });
  if (!j) return fail("Juri tidak ditemukan.");

  const hasEventCheck = fd.get("includeEvents") === "1";
  const nextEventIds = parseEventIdsFromFd(fd);

  if (hasEventCheck) {
    const scoredEvents = await db.penilaian.findMany({
      where: { juriId: id },
      select: { karya: { select: { eventId: true, event: { select: { nama: true } } } } },
    });
    const nextSet = new Set(nextEventIds);
    const blocked = scoredEvents.find((s) => !nextSet.has(s.karya.eventId));
    if (blocked) {
      return fail(
        `Juri ini sudah menginput nilai pada event "${blocked.karya.event.nama}". Penugasan tidak dapat dihapus agar histori skor tetap utuh.`,
      );
    }
  }

  const nextKode = kodeParsed ? kodeParsed.data : j.kodeJuri;
  try {
    await db.$transaction(async (tx) => {
      await tx.juri.update({
        where: { id },
        data: { nama: nama.data, kodeJuri: nextKode },
      });
      if (hasEventCheck) {
        const validEvents =
          nextEventIds.length > 0
            ? await tx.event.findMany({ where: { id: { in: nextEventIds } }, select: { id: true } })
            : [];
        await tx.eventJuri.deleteMany({ where: { juriId: id } });
        if (validEvents.length > 0) {
          await tx.eventJuri.createMany({
            data: validEvents.map((ev) => ({ eventId: ev.id, juriId: id })),
          });
        }
      }
    });
  } catch (e) {
    if (isUnique(e, "kode_juri") || isUnique(e)) {
      return fail(`ID Juri "${nextKode}" sudah dipakai juri lain.`);
    }
    throw e;
  }

  await audit({
    userId: admin.id,
    aksi: "UBAH_JURI",
    entitas: "juri",
    entitasId: id,
    dataLama: { kodeJuri: j.kodeJuri, nama: j.nama },
    dataBaru: { kodeJuri: nextKode, nama: nama.data, ...(hasEventCheck ? { eventIds: nextEventIds } : {}) },
  });
  revalidateAllEventPaths();
  revalidatePath("/login");
  return {
    ok: true,
    message: `Data juri ${nextKode} (${nama.data}) berhasil diperbarui.`,
  };
}

export async function toggleJuriAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const j = await db.juri.findFirst({ where: { id, deletedAt: null } });
  if (!j) return;
  await db.juri.update({ where: { id }, data: { isActive: !j.isActive } });
  if (j.isActive) await db.session.deleteMany({ where: { userId: j.userId } });
  await audit({ userId: admin.id, aksi: j.isActive ? "NONAKTIFKAN_JURI" : "AKTIFKAN_JURI", entitas: "juri", entitasId: id });
  revalidateAllEventPaths();
  revalidatePath("/login");
}

export async function resetJuriPasswordAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const j = await db.juri.findFirst({ where: { id, deletedAt: null } });
  if (!j) return fail("Juri tidak ditemukan.");
  const password = genPassword();
  await db.user.update({
    where: { id: j.userId },
    data: { passwordHash: await hashPassword(password), mustChangePassword: true, failedLogins: 0, lockedUntil: null },
  });
  await db.session.deleteMany({ where: { userId: j.userId } });
  await audit({ userId: admin.id, aksi: "RESET_PASSWORD_JURI", entitas: "juri", entitasId: id });
  return { ok: true, message: `Password baru ${j.kodeJuri}: ${password} (catat sekarang; juri wajib menggantinya saat login).` };
}

export async function deleteJuriAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const j = await db.juri.findFirst({ where: { id, deletedAt: null } });
  if (!j) return;
  if ((await db.penilaian.count({ where: { juriId: id } })) > 0) return;
  await db.$transaction([
    db.eventJuri.deleteMany({ where: { juriId: id } }),
    db.juri.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } }),
    db.user.update({ where: { id: j.userId }, data: { isActive: false } }),
    db.session.deleteMany({ where: { userId: j.userId } }),
  ]);
  await audit({ userId: admin.id, aksi: "HAPUS_JURI", entitas: "juri", entitasId: id, dataLama: { kode: j.kodeJuri } });
  revalidateAllEventPaths();
  revalidatePath("/login");
}

/* ------------------------------------------------------------------ */
/*  Kriteria per Event (Custom + Tambah/Hapus selama belum ada nilai)  */
/* ------------------------------------------------------------------ */

const kriteriaRowSchema = z.object({
  id: z.number().int().positive().nullable().optional(),
  kode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,20}$/, "Kode kriteria harus 2–20 karakter huruf besar/angka/-/_."),
  nama: z.string().trim().min(2, "Nama kriteria minimal 2 karakter.").max(120),
  deskripsi: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
  bobot: z.string().trim(),
});

export async function saveKriteriaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const rawEventId = Number(fd.get("eventId"));
  const ev = await resolveAdminEvent(Number.isInteger(rawEventId) && rawEventId > 0 ? rawEventId : null);
  if (!ev) return fail("Event tidak ditemukan.");
  if (ev.isSelesai) return fail(`Event "${ev.nama}" sudah ditandai Selesai (terkunci).`);

  const nilaiCount = await db.penilaian.count({ where: { karya: { eventId: ev.id } } });
  if (nilaiCount > 0) {
    return fail(`Sudah ada ${nilaiCount} data penilaian di event "${ev.nama}"; kriteria terkunci.`);
  }

  let rawRows: unknown;
  try {
    rawRows = JSON.parse(String(fd.get("rowsJson") ?? "[]"));
  } catch {
    return fail("Format data kriteria tidak valid.");
  }

  const parsedRows = z
    .array(kriteriaRowSchema)
    .min(1, "Minimal harus ada 1 kriteria penilaian.")
    .max(12, "Maksimal 12 kriteria penilaian.")
    .safeParse(rawRows);
  if (!parsedRows.success) return fail(firstIssue(parsedRows.error));

  const seenKodes = new Set<string>();
  const cleanRows: {
    id: number | null;
    kode: string;
    nama: string;
    deskripsi: string | null;
    bobot: string;
    bp: number;
    urutan: number;
  }[] = [];

  for (let idx = 0; idx < parsedRows.data.length; idx++) {
    const item = parsedRows.data[idx];
    if (seenKodes.has(item.kode)) {
      return fail(`Kode kriteria "${item.kode}" duplikat.`);
    }
    seenKodes.add(item.kode);

    const bobotNorm = item.bobot.replace(",", ".");
    let bp: number;
    try {
      bp = persenToBp(bobotNorm);
    } catch {
      return fail(`Bobot "${item.nama}" tidak valid (angka, maksimal 2 desimal).`);
    }
    if (bp <= 0) return fail(`Bobot "${item.nama}" harus lebih dari 0.`);

    cleanRows.push({
      id: item.id ?? null,
      kode: item.kode,
      nama: item.nama,
      deskripsi: item.deskripsi ?? null,
      bobot: (bp / 100).toFixed(2),
      bp,
      urutan: idx + 1,
    });
  }

  const totalBp = cleanRows.reduce((a, r) => a + r.bp, 0);
  if (totalBp !== 10000) {
    return fail(`Total bobot harus tepat 100% (saat ini ${(totalBp / 100).toFixed(2)}%).`);
  }

  const existing = await db.kriteria.findMany({
    where: { eventId: ev.id },
    orderBy: { urutan: "asc" },
  });
  const existingIds = new Set(existing.map((e) => e.id));
  const keptIds = new Set(
    cleanRows.map((r) => r.id).filter((id): id is number => id !== null && existingIds.has(id)),
  );
  const toDeleteIds = existing.filter((e) => !keptIds.has(e.id)).map((e) => e.id);

  await db.$transaction(async (tx) => {
    if (toDeleteIds.length > 0) {
      await tx.kriteria.deleteMany({ where: { id: { in: toDeleteIds }, eventId: ev.id } });
    }
    // Hindari bentrok kode sementara saat swap kode antar baris lama
    for (const r of cleanRows) {
      if (r.id && existingIds.has(r.id)) {
        await tx.kriteria.update({
          where: { id: r.id },
          data: { kode: `__TMP_${r.id}_${r.urutan}` },
        });
      }
    }
    for (const r of cleanRows) {
      if (r.id && existingIds.has(r.id)) {
        await tx.kriteria.update({
          where: { id: r.id },
          data: {
            kode: r.kode,
            nama: r.nama,
            deskripsi: r.deskripsi,
            bobot: r.bobot,
            urutan: r.urutan,
          },
        });
      } else {
        await tx.kriteria.create({
          data: {
            eventId: ev.id,
            kode: r.kode,
            nama: r.nama,
            deskripsi: r.deskripsi,
            bobot: r.bobot,
            urutan: r.urutan,
          },
        });
      }
    }
  });

  await audit({
    userId: admin.id,
    aksi: "UBAH_KRITERIA",
    entitas: "kriteria",
    entitasId: ev.id,
    dataLama: existing.map((r) => ({ id: r.id, kode: r.kode, nama: r.nama, bobot: r.bobot.toString() })),
    dataBaru: cleanRows.map((r) => ({ kode: r.kode, nama: r.nama, bobot: r.bobot })),
  });

  revalidateAllEventPaths();
  return { ok: true, message: `Kriteria & bobot event "${ev.nama}" berhasil disimpan.` };
}

/* ------------------------------------------------------------------ */
/*  Nilai (unlock) & backup                                            */
/* ------------------------------------------------------------------ */

export async function unlockPenilaianAction(fd: FormData) {
  const admin = await requireAdmin();
  const id = Number(fd.get("id"));
  const p = await db.penilaian.findUnique({
    where: { id },
    include: { karya: { include: { event: true } } },
  });
  if (!p || p.karya.event.isSelesai) return;

  const ok = await unlockPenilaian(id, admin.id);
  if (ok) {
    await audit({
      userId: admin.id,
      aksi: "UNLOCK_NILAI",
      entitas: "penilaian",
      entitasId: id,
      dataBaru: { eventId: p.karya.eventId },
    });
  }
  revalidateAllEventPaths(p.karyaId, p.karya.kodeKarya);
}

export async function backupNowAction(_p: ActionState): Promise<ActionState> {
  void _p;
  const admin = await requireAdmin();
  try {
    const f = await runBackup("manual");
    await audit({ userId: admin.id, aksi: "BACKUP_MANUAL", entitas: "backup", entitasId: f.name });
    revalidatePath("/admin/backup");
    return { ok: true, message: `Backup dibuat: ${f.name} (${(f.size / 1024).toFixed(0)} KB).` };
  } catch (e) {
    return fail(`Backup gagal: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const resetDbSchema = z.object({
  backupName: z
    .string()
    .trim()
    .min(2, "Nama backup minimal 2 karakter.")
    .max(40, "Nama backup maksimal 40 karakter."),
  confirmCode: z.string().trim().min(1, "Kode konfirmasi wajib diisi."),
});

/**
 * Backup penuh database + foto dengan nama kustom terlebih dahulu,
 * lalu reset seluruh data event, penjurian, karya, dan peserta kembali ke 1 event bersih (100 slot awal).
 * Akun Admin, sesi login aktif, dan akun Dewan Juri tetap dipertahankan.
 */
export async function backupAndResetDatabaseAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = resetDbSchema.safeParse({
    backupName: fd.get("backupName"),
    confirmCode: fd.get("confirmCode"),
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));

  const expectedCode = (process.env.RESET_DB_CODE || "RESET-RWSA").trim();
  if (parsed.data.confirmCode !== expectedCode) {
    return fail("Kode konfirmasi reset tidak sesuai.");
  }

  const safeTag = sanitizeBackupTag(parsed.data.backupName);

  let backupInfo: { name: string; size: number };
  try {
    backupInfo = await runBackup(safeTag);
  } catch (e) {
    return fail(
      `Reset dibatalkan karena backup penuh gagal dibuat: ${e instanceof Error ? e.message : String(e)}`,
    );
  }

  try {
    const createdEvent = await db.$transaction(async (tx) => {
      await tx.penilaianDetail.deleteMany({});
      await tx.penilaianHistory.deleteMany({});
      await tx.penilaian.deleteMany({});
      await tx.karyaGambar.deleteMany({});
      await tx.karya.deleteMany({});
      await tx.peserta.deleteMany({});
      await tx.kriteria.deleteMany({});
      await tx.eventJuri.deleteMany({});
      await tx.event.deleteMany({});
      await tx.auditLog.deleteMany({});

      const ev = await tx.event.create({
        data: {
          nama: "Event Penjurian Baru",
          tanggal: null,
          lokasi: null,
          isSelesai: false,
        },
      });

      await tx.kriteria.createMany({
        data: DEFAULT_KRITERIA_TEMPLATES.map((k) => ({ ...k, eventId: ev.id })),
      });

      const activeJuri = await tx.juri.findMany({
        where: { deletedAt: null },
        select: { id: true },
      });
      if (activeJuri.length > 0) {
        await tx.eventJuri.createMany({
          data: activeJuri.map((j) => ({ eventId: ev.id, juriId: j.id })),
        });
      }

      const DEFAULT_SLOTS = 100;
      for (let i = 1; i <= DEFAULT_SLOTS; i++) {
        const nomorStr = String(i).padStart(3, "0");
        const peserta = await tx.peserta.create({
          data: {
            eventId: ev.id,
            kodePeserta: nomorStr,
            nama: `Peserta #${nomorStr}`,
            karyaCounter: 1,
          },
        });
        await tx.karya.create({
          data: {
            eventId: ev.id,
            pesertaId: peserta.id,
            akronimKarya: "RW",
            noUrut: 1,
            kodeKarya: nomorStr,
            namaKarya: `Nomor ${nomorStr}`,
            deskripsi: null,
          },
        });
      }

      return ev;
    });

    (await cookies()).set(ADMIN_EVENT_COOKIE, String(createdEvent.id), {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
    });

    await audit({
      userId: admin.id,
      aksi: "RESET_DATABASE",
      entitas: "backup",
      entitasId: backupInfo.name,
      dataBaru: { backupName: backupInfo.name, backupSize: backupInfo.size, defaultSlots: 100, eventId: createdEvent.id },
    });
  } catch (e) {
    return fail(
      `Backup "${backupInfo.name}" berhasil disimpan, tetapi reset database gagal: ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }

  revalidateAllEventPaths();
  revalidatePath("/admin/backup");

  return {
    ok: true,
    message: `Backup penuh tersimpan (${backupInfo.name}) dan database berhasil di-reset ke 100 slot awal.`,
  };
}

/** Restore database SQLite dari berkas backup `.db.gz` yang dipilih (wajib kode konfirmasi). */
export async function restoreBackupAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const name = String(fd.get("name") ?? "").trim();
  const confirmCode = String(fd.get("confirmCode") ?? "").trim();
  if (!name) return fail("Pilih berkas backup terlebih dahulu.");

  const expectedCode = (process.env.RESET_DB_CODE || "RESET-RWSA").trim();
  if (confirmCode !== expectedCode) {
    return fail("Kode konfirmasi tidak sesuai.");
  }

  try {
    const res = await restoreDatabaseBackup(name);
    await audit({
      userId: admin.id,
      aksi: "RESTORE_BACKUP",
      entitas: "backup",
      entitasId: res.restoredFrom,
      dataBaru: res,
    });
    revalidateAllEventPaths();
    revalidatePath("/admin/backup");
    return {
      ok: true,
      message: `Database berhasil di-restore dari ${res.restoredFrom}. (Backup pengaman otomatis: ${res.safetyBackup})`,
    };
  } catch (e) {
    return fail(`Restore gagal: ${e instanceof Error ? e.message : String(e)}`);
  }
}
