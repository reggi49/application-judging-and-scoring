import { describe, expect, it } from "vitest";
import { pickDefaultUpcomingEventId, type EventPickerCandidate } from "./event-picker";

const ev = (
  id: number,
  nama: string,
  tanggal: string | null,
  isSelesai = false,
): EventPickerCandidate => ({ id, nama, tanggal, lokasi: null, isSelesai });

describe("pickDefaultUpcomingEventId", () => {
  const today = "2026-12-01";

  it("mengembalikan null bila daftar event kosong", () => {
    expect(pickDefaultUpcomingEventId([], today)).toBeNull();
  });

  it("memilih event belum selesai yang paling dekat (tanggal >= hari ini)", () => {
    const list = [
      ev(1, "Kemarin Selesai", "2026-11-20", true),
      ev(2, "Seri Surabaya", "2026-12-20", false),
      ev(3, "Penjurian Bandung", "2026-12-05", false),
      ev(4, "Berlangsung Tanpa Tanggal", null, false),
    ];
    expect(pickDefaultUpcomingEventId(list, today)).toBe(3);
  });

  it("tetap memilih event yang berlangsung tepat di hari-H (tanggal === hari ini)", () => {
    const list = [
      ev(1, "Seri Lalu", "2026-11-25", false),
      ev(2, "Hari Ini", "2026-12-01", false),
      ev(3, "Minggu Depan", "2026-12-08", false),
    ];
    expect(pickDefaultUpcomingEventId(list, today)).toBe(2);
  });

  it("mengabaikan event terdekat jika sudah ditandai selesai", () => {
    const list = [
      ev(1, "Sudah Selesai Besok", "2026-12-02", true),
      ev(2, "Seri Aktif Minggu Depan", "2026-12-08", false),
    ];
    expect(pickDefaultUpcomingEventId(list, today)).toBe(2);
  });

  it("fallback ke event belum selesai terbaru jika tidak ada tanggal ke depan", () => {
    const list = [
      ev(1, "Event Lama Tanpa Tanggal", null, false),
      ev(2, "Event Kemarin Masih Berjalan", "2026-11-28", false),
    ];
    expect(pickDefaultUpcomingEventId(list, today)).toBe(2);
  });

  it("fallback ke event selesai terbaru jika seluruh event sudah selesai", () => {
    const list = [
      ev(1, "Seri 1", "2026-11-10", true),
      ev(2, "Seri 2", "2026-11-25", true),
    ];
    expect(pickDefaultUpcomingEventId(list, today)).toBe(2);
  });
});
