const { geceIsleriAcikMi } = require('../geceIsleri');

const DAKIKA = 60_000;
const SAAT = 60 * DAKIKA;
const GUN = 24 * SAAT;
const UFUK = 48 * SAAT;
const DUYURU_TTL = 7 * GUN;
const PARTI = 100;
// Plan girdisi sayfası: her kullanıcı için motor_hesap çalışır; DB 8 sn sınırından uzak durmak için küçük tutulur
// (PLAN_PARCA_OLCUM.md, 2026-12-21). Worker 1–100 kabul eder; gönderim ve diğer uçlar PARTI ile kalır.
const PLAN_PARTI = 5;
// Plan turu açık kalma (MOTOR_AC_KALMA_COZUM.md §1, §2, §8 + Baş Denetçi teyidi, 2026-12-22).
// Yazma soğuması: geçici yazma hatası alan kullanıcı 20 dk, 40 dk, 80 dk, en çok 2 sa atlanır (yalnız bellekte).
const SOGUMA_ILK_MS = 20 * DAKIKA;
const SOGUMA_TAVAN_MS = 2 * SAAT;
const SOGUMA_HARITA_TAVANI = 1000;
// Düşen sayfanın limit=1 ile yeniden okunması: turda en çok 2 grup, tur başından 5 dk sonra grup başlamaz;
// tek istek en çok 10 sn (SQL 8 sn sınırının üstünde), grup başından 10 sn sonra yeni tekli başlamaz.
const TEK_OKUMA_TUR_TAVANI = 2;
const TEK_OKUMA_BUTCE_MS = 5 * DAKIKA;
const TEK_ISTEK_SINIRI_MS = 10_000;
const TEK_GRUP_BASLATMA_MS = 10_000;
// Uyarı eşikleri (yalnız günlük + sağlık): aynı kullanıcı 4 tur soğuma haritasında, 1 sa tam tur yok.
const UYARI_SOGUMA_TURU = 4;
const UYARI_SON_TAMAM_MS = SAAT;

function motorKapilari(ortam = process.env) {
  const planla = geceIsleriAcikMi(ortam) && ortam.MOTOR_PLANLA === '1';
  return { planla, gonder: planla && ortam.MOTOR_GONDER === '1' };
}

module.exports = {
  DAKIKA, SAAT, GUN, UFUK, DUYURU_TTL, PARTI, PLAN_PARTI, motorKapilari,
  SOGUMA_ILK_MS, SOGUMA_TAVAN_MS, SOGUMA_HARITA_TAVANI,
  TEK_OKUMA_TUR_TAVANI, TEK_OKUMA_BUTCE_MS, TEK_ISTEK_SINIRI_MS, TEK_GRUP_BASLATMA_MS,
  UYARI_SOGUMA_TURU, UYARI_SON_TAMAM_MS,
};
