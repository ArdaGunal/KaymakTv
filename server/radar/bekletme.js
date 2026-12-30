// Çözülemeyen tazeleme saat başı sonsuza dek denenmez: aralık her denemede açılır, sonunda günde bir.
// Sayaç var olan `radar_durum` tablosunda durur (şema değişmez).
const { SAAT } = require('./ayar');

const ONEK = 'bekletme:';
// `eksik_yanit` çoğu kez birkaç saatte kendiliğinden geçer; ilk denemeler bugünkü gibi saatlik kalır.
const ARALIKLAR = {
  sezon_kimlik_cakismasi: [1, 2, 4, 8, 24],
  eksik_yanit: [1, 1, 1, 1, 1, 1, 2, 4, 8, 24],
};

const anahtar = ({ tur, trakt_id }) => `${ONEK}${tur}:${trakt_id}`;

/** Sayacı bir artırır ve bekleme süresini (ms) döner. Neden değişirse baştan başlar. */
function bekletmeyiArtir(db, is, neden) {
  const satir = db.prepare('SELECT deger FROM radar_durum WHERE anahtar=?').get(anahtar(is));
  const eski = satir ? JSON.parse(satir.deger) : null;
  const deneme = eski?.neden === neden ? eski.deneme + 1 : 1;
  db.prepare('INSERT OR REPLACE INTO radar_durum VALUES (?,?)').run(anahtar(is), JSON.stringify({ neden, deneme }));
  const aralik = ARALIKLAR[neden] ?? ARALIKLAR.eksik_yanit;
  return aralik[Math.min(deneme, aralik.length) - 1] * SAAT;
}

const bekletmeyiSifirla = (db, is) => db.prepare('DELETE FROM radar_durum WHERE anahtar=?').run(anahtar(is));

/** Kuyrukta karşılığı kalmayan sayaçları siler (takipten çıkan dizi). */
const bekletmeleriTemizle = (db) => db.prepare(`DELETE FROM radar_durum WHERE anahtar LIKE '${ONEK}%' AND NOT EXISTS (
  SELECT 1 FROM radar_is i WHERE radar_durum.anahtar='${ONEK}' || i.tur || ':' || i.trakt_id)`).run();

/** Sağlık ucu: çözülemeyen iş sayısı, neden başına. */
function bekletilenler(db) {
  const sayilar = {};
  for (const { deger } of db.prepare(`SELECT deger FROM radar_durum WHERE anahtar LIKE '${ONEK}%'`).all()) {
    const { neden } = JSON.parse(deger);
    sayilar[neden] = (sayilar[neden] ?? 0) + 1;
  }
  return sayilar;
}

module.exports = { bekletmeyiArtir, bekletmeyiSifirla, bekletmeleriTemizle, bekletilenler };
