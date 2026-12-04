export const AILELER = [
  'gecmis', 'puan_dizi', 'puan_sezon', 'puan_bolum', 'puan_film', 'liste_dizi', 'liste_film',
  'favori_trakt_dizi', 'favori_trakt_film', 'gizli_dizi', 'gizli_film', 'birakilan',
];
export const firsat = () => new Promise((r) => setImmediate(r));

// ─────────────────────────────────────────────────────────────────────────
// Sahte sunucu + sahte dunya
// ─────────────────────────────────────────────────────────────────────────
export function dunya({ sayfalar = { gecmis: 3 }, baslangic = {}, hatalar = {}, yenileOk = true, damgalar = {}, ucuslar = {}, takilma = {}, kilitDolu = false, disaridanIlerleyen = null } = {}) {
  let damgaNo = 0;
  const durum = {};
  for (const a of AILELER) {
    durum[a] = { sayfa: 0, sayfaSayisi: sayfalar[a] ?? 1, bitti: false, damga: null, ...(baslangic[a] || {}) };
  }
  const k = {
    adim: [], ozet: 0, tazele: 0, yenile: 0, log: [], fazlar: [], bekleme: [],
    ucusta: 0, enCokUcusta: 0, damgaYazilan: null, takilmaYazilan: null, ucusYazilan: null, yuzdeler: [],
  };
  let cevrimici = true;
  let onPlanda = true;
  let kosulBekleyenler = [];
  let kilit = kilitDolu;
  let ekSure = 0;
  let depoSilindi = false;

  const ozet = () => {
    const aileler = {};
    const eksik = [];
    for (const a of AILELER) {
      const d = durum[a];
      const baslamadi = d.sayfa === 0 && !d.bitti && !d.damga;
      const dz = d.bitti ? 'bitti' : baslamadi ? 'baslamadi' : 'suruyor';
      aileler[a] = { durum: dz, sayfa: d.sayfa, toplam: d.sayfaSayisi * 10, aktarilan: d.sayfa * 10, bekleyen: 0, reddedilen: 0, guncellendiAt: d.damga, yasSn: d.yasSn ?? 99 };
      if (dz !== 'bitti') eksik.push(a);
    }
    return { ilkTamam: eksik.length === 0, eksikAileler: eksik, aileler, toplam: { aktarilan: 0, bekleyen: 0 } };
  };

  const bag = {
    ozetOku: async () => {
      k.ozet += 1;
      if (disaridanIlerleyen) disaridanIlerleyen(durum, k.ozet);
      await firsat();
      const anlik = ozet();
      // Zaman akar: her sorgu arasi ~6 sn (gozlemci 10 sn bekliyor). Bitmemis
      // ailenin damgasi yaslanir; adim atilinca yeniden 0 olur.
      for (const a of AILELER) if (typeof durum[a].yasSn === 'number') durum[a].yasSn += 6;
      return anlik;
    },
    adimAt: async (aile) => {
      k.adim.push(aile);
      k.ucusta += 1;
      k.enCokUcusta = Math.max(k.enCokUcusta, k.ucusta);
      await firsat();
      k.ucusta -= 1;
      const kuyruk = hatalar[aile];
      if (kuyruk && kuyruk.length) {
        const h = kuyruk.shift();
        // `agiKes`: istek UCUSTAYKEN baglanti koptu — hem istek duser hem
        // NetInfo cevrimdisi der (gercekteki sira).
        if (h.agiKes) cevrimici = false;
        throw Object.assign(new Error(h.mesaj || h.tur), { bilgi: h });
      }
      const d = durum[aile];
      if (d.yarisKalan > 0) {
        d.yarisKalan -= 1;
        return { success: true, aile, yaris: true };
      }
      d.sayfa += 1;
      d.bitti = d.sayfa >= d.sayfaSayisi;
      d.damga = `d${++damgaNo}`;
      d.yasSn = 0;
      return {
        aile, sayfa: d.sayfa, sayfaSayisi: d.sayfaSayisi, toplam: d.sayfaSayisi * 10,
        aktarilan: d.sayfa * 10, bekleyen: 0, reddedilen: 0, bitti: d.bitti,
        buAdim: { aktarilan: 10, bekleyen: 0, reddedilen: 0 }, guncellendiAt: d.damga,
      };
    },
    tokenYenile: async () => { k.yenile += 1; await firsat(); return yenileOk; },
    tazele: async () => { k.tazele += 1; },
    bekle: async (ms) => { k.bekleme.push(ms); await firsat(); },
    kosulBekle: () => new Promise((r) => kosulBekleyenler.push(r)),
    cevrimiciMi: () => cevrimici,
    onPlandaMi: () => onPlanda,
    simdi: () => 1_000_000 + k.adim.length * 10_000 + ekSure,
    kilitAl: () => { if (kilit) return false; kilit = true; return true; },
    kilitBirak: () => { kilit = false; },
    // Gercekteki gibi KALICI: yazilan damga bir sonraki okumada geri gelir.
    damgaOku: async () => (depoSilindi ? {} : { ...damgalar, ...(k.damgaYazilan || {}) }),
    damgaYaz: async (d) => { k.damgaYazilan = d; },
    ucusOku: async () => (depoSilindi ? {} : { ...ucuslar, ...(k.ucusYazilan || {}) }),
    ucusYaz: async (u) => { k.ucusYazilan = u; },
    takilmaOku: async () => ({ ...takilma }),
    takilmaYaz: async (s) => { k.takilmaYazilan = s; },
    log: (seviye, baglam) => k.log.push({ seviye, baglam }),
    yayinla: (d) => { k.fazlar.push(d.faz); k.yuzdeler.push(d.yuzde); },
  };
  return {
    bag, k, durum,
    agKes: () => { cevrimici = false; },
    agGel: (gecenMs = 0) => { ekSure += gecenMs; cevrimici = true; const b = kosulBekleyenler; kosulBekleyenler = []; b.forEach((r) => r()); },
    kilitBirak: () => { kilit = false; },
    depoyuSil: () => { depoSilindi = true; },
  };
}

export const discord = (k) => k.log.filter((l) => l.seviye === 'hata');

