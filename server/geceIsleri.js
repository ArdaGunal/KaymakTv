// ==========================================================================
// GECE İŞLERİ ANAHTARI — `GECE_ISLERI` (GNL-SERVER taşıması · D1)
// ==========================================================================
// NEDEN VAR: açılışta beş gece zamanlayıcısı KOŞULSUZ kuruluyordu (süpürücü 04-06, yedek 05-07,
// backfill 02-04, ayna 07-09, sayaç 09-11). Ayna ve backfill Worker üzerinden Supabase'e yazar.
// Taşımanın provasında ikinci bir sunucu Pi ile AYNI ANDA çalışacak; onun Supabase'e yazması
// katalog kimliğini böler (arşiv `kaymak_id`'si rastgele — `archive/identity.js`). Prova sunucusu
// bu anahtarla gece işlerini hiç kurmaz.
//
// 🔴 VARSAYILAN AÇIK: yalnız TAM `'0'` kapatır. Değişken yoksa, boşsa ya da yazım hatalıysa
// (`'false'`, `'kapali'`) davranış bugünkü gibidir — Pi'nin `.env`'sine dokunmadan aynı kod Pi'de
// de çalışır. Kapatmak bilinçli bir eylem olmalı; yanlışlıkla kapanmış bir gece yedeği sessizce
// kaybolurdu.
//
// Kapsam: yalnız bu beş ZAMANLAYICI. `initLazyFetchPaths`/`initArchive` (açılış görünürlüğü) ve
// Supabase ısındırması (salt okuma) bu anahtarın DIŞINDA kalır. Anlık aktarımın kendi anahtarı
// var (`ANLIK_AKTARIM`, `archive/anlikAktarim.js`).
// Kesiş bakımı bu işlerin tamamını süreç açılışında durdurur.

function gnlBakimda(ortam = process.env) {
  return ortam.GNL_BAKIM === '1';
}

/** Prova anahtarı veya kesiş bakımı gece işlerini durdurur. */
function geceIsleriAcikMi(ortam = process.env) {
  return !gnlBakimda(ortam) && String(ortam.GECE_ISLERI ?? '').trim() !== '0';
}

/**
 * Beş gece zamanlayıcısını sırayla kurar ya da (kapalıysa) hiçbirini kurmaz.
 *
 * @param {{ ortam?: object, baslaticilar: Array<[string, Function]> }} p
 *   `baslaticilar`: `[ad, işlev]` çiftleri — sıra korunur (pencereler `server.js`'te açıklı).
 * @returns {{ acik: boolean, kurulan: string[] }}
 */
function geceIsleriniBaslat({ ortam = process.env, baslaticilar }) {
  if (!geceIsleriAcikMi(ortam)) {
    const neden = gnlBakimda(ortam) ? 'GNL_BAKIM=1' : 'GECE_ISLERI=0';
    console.warn(`[Gece isleri] KAPALI (${neden}) — ${baslaticilar.length} zamanlayici kurulmadi: ${baslaticilar.map(([ad]) => ad).join(', ')}`);
    return { acik: false, kurulan: [] };
  }
  const kurulan = [];
  for (const [ad, baslat] of baslaticilar) {
    baslat();
    kurulan.push(ad);
  }
  return { acik: true, kurulan };
}

module.exports = { gnlBakimda, geceIsleriAcikMi, geceIsleriniBaslat };
