// MOTOR-PLAN-AC-KALMA testleri için ortak sahne: sahte saat, sahte Worker ve motor kurulumu.
// Worker gibi limit ve imlece uyar; her çağrı saati ilerletir. Kimlikler sahte ve kısa.
const { DAKIKA } = require('../../server/bildirim/ayar');
const { motoruBaslat, motoruDurdur } = require('../../server/bildirim');

const BAS = Date.parse('2026-11-22T12:00:00Z');
const planYazildi = { durum: 'uygulandi', eklenen: 1, degisen: 0, ayni: 0, iptal: 0, duzeltme: 0 };
const gecici = (uc, status = 502) => Object.assign(new Error('worker_http'), { status, uc });
const satir = (user_id) => ({ user_id, goruntu: 'v', takip: [], onceki: [], izlenen: [], olaylar: [] });

function sahne(t, { kullanicilar, oku = () => null, yaz = () => null }) {
  const saat = { an: BAS };
  const okumalar = [];
  const yazilanlar = [];
  const worker = {
    planGirdisi: async (girdi, ek) => {
      const okuma = { sonraki: girdi.sonraki, limit: girdi.limit, sinirMs: ek?.sinirMs, bas: saat.an };
      okumalar.push(okuma);
      const r = oku(okumalar.length, girdi, saat.an) ?? {};
      saat.an += r.ms ?? 10;
      okuma.sure = saat.an - okuma.bas;
      if (r.hata) throw r.hata;
      const bas = girdi.sonraki === null ? 0 : kullanicilar.indexOf(girdi.sonraki) + 1;
      const dilim = kullanicilar.slice(bas, bas + girdi.limit);
      return { satirlar: dilim.map(satir), sonraki: bas + girdi.limit < kullanicilar.length ? dilim.at(-1) : null };
    },
    planYaz: async ({ user_id }) => {
      yazilanlar.push(user_id);
      const r = yaz(user_id, saat.an) ?? {};
      saat.an += r.ms ?? 10;
      if (r.hata) throw r.hata;
      return r.yanit ?? planYazildi;
    },
    gonderimAdaylari: async () => ({ satirlar: [], sonraki: null }),
  };
  const araliklar = new Map();
  const bekleyenler = new Set();
  const loglar = [];
  const uyarilar = [];
  motoruBaslat({
    ortam: { MOTOR_PLANLA: '1', MOTOR_GONDER: '0', MOTOR_SIR: 'm'.repeat(32), EXPO_PUBLIC_KAYMAK_WORKER_URL: 'https://worker.invalid' },
    saat: () => saat.an, istemci: () => worker, takvimOku: () => new Map(),
    durumAc: () => ({ baslangic: BAS - DAKIKA, kapat() {} }),
    aralik: (calis, ms) => araliklar.set(ms, calis), ilk: () => {}, aralikSil: () => {},
    zamanAsimi: (calis, ms) => { const z = { calis, an: saat.an + ms }; bekleyenler.add(z); return z; },
    zamanAsimiSil: (z) => bekleyenler.delete(z),
    gunluk: { log: (s) => loglar.push(s), warn: (s) => uyarilar.push(s) },
  });
  t.after(motoruDurdur);
  const planla = araliklar.get(15 * DAKIKA);
  // `[Bildirim] tur ad=planla …` satırları anahtar=değer nesnesi olarak.
  const turlar = () => loglar.filter((s) => s.startsWith('[Bildirim] tur ad=planla ')).map((s) => Object.fromEntries(
    s.split(' ').slice(2).map((p) => p.split('=')).map(([k, v]) => [k, /^\d+$/.test(v) ? Number(v) : v]),
  ));
  async function bekle(ms) {
    saat.an += ms;
    for (const z of [...bekleyenler]) if (z.an <= saat.an) { bekleyenler.delete(z); await z.calis(); }
  }
  // 15 dk'lık bir yuva: normal tur + (varsa) 30 sn sonraki yeniden deneme; saat yuva sonuna gelir.
  async function yuva() {
    const bas = saat.an;
    await planla();
    await bekle(31_000); // yeniden deneme kesilme anından 30 sn sonra
    saat.an = bas + 15 * DAKIKA;
  }
  return { saat, okumalar, yazilanlar, worker, planla, bekle, yuva, loglar, uyarilar, turlar, bekleyenler };
}

module.exports = { BAS, sahne, gecici, planYazildi };
