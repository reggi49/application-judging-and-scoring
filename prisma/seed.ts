import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const db = new PrismaClient();

const TOTAL_SLOT = 100;

const DEFAULT_KRITERIA = [
  { kode: "DESIGN", nama: "Kreativitas Design", deskripsi: "Design jok yang eksklusif, unik dan menarik", bobot: "30.00", urutan: 1 },
  { kode: "POLA", nama: "Kreativitas Pola & Grafis", deskripsi: "Keserasian antara pola, paduan warna dan detail grafis pada design jok", bobot: "30.00", urutan: 2 },
  { kode: "KERJA", nama: "Kualitas Pengerjaan", deskripsi: "Kerapihan dalam aspek jahitan dan pemasangan", bobot: "20.00", urutan: 3 },
  { kode: "NYAMAN", nama: "Kenyamanan & Penampilan", deskripsi: "Aspek kenyamanan jok saat diduduki serta penampilannya", bobot: "20.00", urutan: 4 },
];

async function main() {
  const username = process.env.SEED_ADMIN_USERNAME ?? "admin";
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password) throw new Error("SEED_ADMIN_PASSWORD belum diset di .env");

  // 1. Event Pertama
  let ev = await db.event.findFirst({ orderBy: { id: "asc" } });
  if (!ev) {
    ev = await db.event.create({
      data: {
        nama: "MBtech Riding With Style Awards 2026",
        tanggal: null,
        lokasi: null,
        isSelesai: false,
      },
    });
    console.log(`✔ Event awal dibuat: ${ev.nama}`);
  }

  // 2. Kriteria default untuk Event #1
  if ((await db.kriteria.count({ where: { eventId: ev.id } })) === 0) {
    await db.kriteria.createMany({
      data: DEFAULT_KRITERIA.map((k) => ({ ...k, eventId: ev.id })),
    });
    console.log("✔ 4 Kriteria penilaian berhasil dibuat.");
  }

  // 3. Akun Administrator
  const existing = await db.user.findUnique({ where: { username } });
  if (!existing) {
    await db.user.create({
      data: { username, passwordHash: await hash(password), role: "ADMIN", mustChangePassword: true },
    });
    console.log(`✔ Admin dibuat: ${username}`);
  }

  // 4. Dewan Juri Resmi (J01, J02, J03) + tugaskan ke Event #1
  const defaultJuriPw = await hash("Juri#RWSA2026");
  const juriList = [
    { kode: "J01", nama: "Juri Satu" },
    { kode: "J02", nama: "Juri Dua" },
    { kode: "J03", nama: "Juri Tiga" },
  ];
  for (const item of juriList) {
    let j = await db.juri.findUnique({ where: { kodeJuri: item.kode } });
    if (!j) {
      let u = await db.user.findUnique({ where: { username: item.kode.toLowerCase() } });
      if (!u) {
        u = await db.user.create({
          data: { username: item.kode.toLowerCase(), passwordHash: defaultJuriPw, role: "JURI" },
        });
      }
      j = await db.juri.create({
        data: { kodeJuri: item.kode, nama: item.nama, userId: u.id },
      });
      console.log(`✔ Dewan Juri dibuat: ${item.nama} (${item.kode})`);
    }
    await db.eventJuri.upsert({
      where: { eventId_juriId: { eventId: ev.id, juriId: j.id } },
      update: {},
      create: { eventId: ev.id, juriId: j.id },
    });
  }

  // 5. Generate Nomor Peserta & Slot Karya Kosong (001 - TOTAL_SLOT)
  console.log(`Menyiapkan ${TOTAL_SLOT} nomor slot peserta (001 - ${String(TOTAL_SLOT).padStart(3, "0")})...`);
  let createdCount = 0;

  for (let i = 1; i <= TOTAL_SLOT; i++) {
    const nomorStr = String(i).padStart(3, "0");

    let peserta = await db.peserta.findUnique({
      where: { eventId_kodePeserta: { eventId: ev.id, kodePeserta: nomorStr } },
    });
    if (!peserta) {
      peserta = await db.peserta.create({
        data: {
          eventId: ev.id,
          kodePeserta: nomorStr,
          nama: `Peserta #${nomorStr}`,
          karyaCounter: 1,
        },
      });
    }

    const existingKarya = await db.karya.findUnique({
      where: { eventId_kodeKarya: { eventId: ev.id, kodeKarya: nomorStr } },
    });
    if (!existingKarya) {
      await db.karya.create({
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
      createdCount++;
    }
  }

  console.log(`✔ Selesai! ${createdCount} nomor karya baru telah disiapkan (Total: ${TOTAL_SLOT} slot).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
