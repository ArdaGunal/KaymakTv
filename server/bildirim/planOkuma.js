const {
  PLAN_PARTI, TEK_OKUMA_TUR_TAVANI, TEK_OKUMA_BUTCE_MS, TEK_ISTEK_SINIRI_MS, TEK_GRUP_BASLATMA_MS,
} = require('./ayar');
const { geciciWorkerHatasi } = require('./worker');

const yeniOkumaOlcumu = () => ({ tek_okuma: 0, tek_okuma_dusme: 0, tek_okuma_butce: 0, tek_okuma_ms_encok: 0 });

/*
 * Plan girdisi sayfaları (MOTOR_AC_KALMA_COZUM.md §2 + §8). Düşmesiz yol `sayfalariOku` ile aynı istekleri
 * yapar: { ...girdi, sonraki, limit }. Bir sayfa geçici hatayla düşerse aynı imleçten limit=1 ile «grup» okunur:
 *  - tek istek en çok TEK_ISTEK_SINIRI_MS (zaman aşımı geçici hatadır),
 *  - grup başından TEK_GRUP_BASLATMA_MS sonra yeni tekli başlamaz; ilerlemiş imleçten sayfaya dönülür,
 *  - turda en çok TEK_OKUMA_TUR_TAVANI grup; tur başından TEK_OKUMA_BUTCE_MS sonra grup başlamaz,
 *  - tekli okumalardan biri düşerse grup biter ve tur o hatayla kesilir.
 * Grup satırları birlikte, tek sayfa gibi verilir (yazımlar grup süresine girmez). Kesilmede o ana kadar okunan
 * tekliler önce verilir, sonra hata fırlar. `olcum` yalnız kimliksiz sayılar taşır.
 */
async function* planSayfalari({ oku, girdi, dur, saat, olcum = yeniOkumaOlcumu(), limit = PLAN_PARTI }) {
  const turBasi = saat();
  const gorulen = new Set();
  let sonraki = null;
  let grup = 0;
  const al = (yanit, sinir) => {
    const yeni = yanit?.sonraki;
    if (!Array.isArray(yanit?.satirlar) || yanit.satirlar.length > sinir ||
        !(yeni === null || (typeof yeni === 'string' && yeni && !gorulen.has(yeni)))) {
      throw new Error('worker_sayfa');
    }
    gorulen.add(yeni);
    sonraki = yeni;
    return yanit.satirlar;
  };
  do {
    if (dur()) return;
    let satirlar;
    try {
      satirlar = al(await oku({ ...girdi, sonraki, limit }), limit);
    } catch (hata) {
      const okunabilir = hata?.uc === 'planGirdisi' && geciciWorkerHatasi(hata);
      if (!okunabilir || grup >= TEK_OKUMA_TUR_TAVANI || saat() - turBasi >= TEK_OKUMA_BUTCE_MS) throw hata;
      grup++;
      const grupBasi = saat();
      const toplanan = [];
      let dusme = null;
      for (let i = 0; i < limit; i++) {
        if (dur()) break;
        if (i > 0 && saat() - grupBasi >= TEK_GRUP_BASLATMA_MS) {
          olcum.tek_okuma_butce++;
          break;
        }
        const bas = saat();
        let yanit;
        try {
          yanit = await oku({ ...girdi, sonraki, limit: 1 }, { sinirMs: TEK_ISTEK_SINIRI_MS });
        } catch (tekliHata) {
          olcum.tek_okuma_dusme++;
          dusme = tekliHata;
          break;
        } finally {
          olcum.tek_okuma++;
          olcum.tek_okuma_ms_encok = Math.max(olcum.tek_okuma_ms_encok, saat() - bas);
        }
        toplanan.push(...al(yanit, 1));
        if (sonraki === null) break;
      }
      if (toplanan.length) yield toplanan;
      if (dusme) throw dusme;
      continue;
    }
    yield satirlar;
  } while (sonraki !== null);
}

module.exports = { planSayfalari, yeniOkumaOlcumu };
