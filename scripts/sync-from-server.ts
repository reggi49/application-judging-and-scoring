/**
 * Menarik (pull) snapshot database SQLite & foto upload dari server production ke lokal tanpa SSH.
 * Server adalah single source of truth; database lokal akan diganti dengan snapshot terbaru dari server.
 *
 * Penggunaan:
 *   npm run sync:prod
 *   atau:
 *   npx tsx --env-file=.env scripts/sync-from-server.ts --url=https://domain.anda --token=RAHASIA
 */
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, open, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

function resolveLocalDbPath(): string {
  const raw = process.env.DATABASE_URL ?? "file:./judging.db";
  if (!raw.startsWith("file:")) {
    throw new Error("DATABASE_URL harus menggunakan SQLite (file:...)");
  }
  const filePart = raw.slice("file:".length).split("?")[0];
  return path.isAbsolute(filePart) ? filePart : path.resolve(process.cwd(), "prisma", filePart);
}

async function verifySqliteHeader(file: string) {
  const fh = await open(file, "r");
  try {
    const buf = Buffer.alloc(16);
    const { bytesRead } = await fh.read(buf, 0, 16, 0);
    if (bytesRead < 16 || buf.toString("ascii", 0, 15) !== "SQLite format 3") {
      throw new Error("File database hasil unduhan bukan SQLite 3 yang valid.");
    }
  } finally {
    await fh.close();
  }
}

async function main() {
  const baseUrl = (getArg("url") ?? process.env.SYNC_SERVER_URL ?? "").replace(/\/+$/, "");
  const token = (getArg("token") ?? process.env.SYNC_SECRET ?? "").trim();

  if (!baseUrl) {
    throw new Error("SYNC_SERVER_URL belum diisi di .env (atau sertakan --url=https://domain.anda)");
  }
  if (!token || token.length < 16) {
    throw new Error("SYNC_SECRET belum diisi di .env (minimal 16 karakter) atau sertakan --token=...");
  }

  const headers = { Authorization: `Bearer ${token}` };

  console.log(`🔄 Menghubungi server: ${baseUrl}/api/admin/sync ...`);
  const statusRes = await fetch(`${baseUrl}/api/admin/sync?what=status`, { headers });
  if (!statusRes.ok) {
    throw new Error(`Gagal cek status sync (HTTP ${statusRes.status}): ${await statusRes.text()}`);
  }
  const status = (await statusRes.json()) as {
    serverTime: string;
    counts: { events: number; peserta: number; karya: number; penilaian: number; gambar: number };
  };
  console.log(
    `📊 Data server (${status.serverTime}): ${status.counts.events} event, ${status.counts.peserta} peserta, ${status.counts.karya} karya, ${status.counts.penilaian} penilaian, ${status.counts.gambar} foto.`,
  );

  // 1. Pull SQLite DB snapshot
  const dbPath = resolveLocalDbPath();
  await mkdir(path.dirname(dbPath), { recursive: true });
  const tmpDb = `${dbPath}.sync.tmp`;
  await rm(tmpDb, { force: true });

  console.log("⬇️  Mengunduh snapshot SQLite dari server...");
  const dbRes = await fetch(`${baseUrl}/api/admin/sync?what=db`, { headers });
  if (!dbRes.ok || !dbRes.body) {
    throw new Error(`Gagal mengunduh DB (HTTP ${dbRes.status})`);
  }

  try {
    const nodeStream = Readable.fromWeb(dbRes.body as unknown as import("node:stream/web").ReadableStream);
    await pipeline(nodeStream, createGunzip(), createWriteStream(tmpDb));
    await verifySqliteHeader(tmpDb);

    await rm(`${dbPath}-wal`, { force: true });
    await rm(`${dbPath}-shm`, { force: true });
    await rename(tmpDb, dbPath);
    console.log(`✅ Database lokal berhasil disinkronkan: ${dbPath}`);
  } catch (err) {
    await rm(tmpDb, { force: true }).catch(() => {});
    throw err;
  }

  // 2. Pull Uploads (foto karya)
  const storageRoot = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "./storage");
  await mkdir(storageRoot, { recursive: true });
  const tmpTar = path.join(storageRoot, `uploads-sync-${Date.now()}.tar.gz`);

  console.log("⬇️  Mengunduh arsip foto karya dari server...");
  const upRes = await fetch(`${baseUrl}/api/admin/sync?what=uploads`, { headers });
  if (upRes.status === 204) {
    console.log("ℹ️  Belum ada foto uploads di server.");
  } else if (!upRes.ok) {
    throw new Error(`Gagal mengunduh uploads (HTTP ${upRes.status})`);
  } else {
    const buf = Buffer.from(await upRes.arrayBuffer());
    await writeFile(tmpTar, buf);
    try {
      await new Promise<void>((resolve, reject) => {
        const c = spawn("tar", ["-xzf", tmpTar, "-C", storageRoot], { stdio: "inherit" });
        c.on("error", reject);
        c.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar extract gagal (${code})`))));
      });
      console.log(`✅ Foto uploads disinkronkan ke: ${path.join(storageRoot, "uploads")}`);
    } finally {
      await rm(tmpTar, { force: true }).catch(() => {});
    }
  }

  console.log("🎉 Sinkronisasi Server -> Lokal selesai!");
}

main().catch((err) => {
  console.error("❌ Sync gagal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
