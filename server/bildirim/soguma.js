const { SOGUMA_ILK_MS, SOGUMA_TAVAN_MS, SOGUMA_HARITA_TAVANI } = require('./ayar');

/*
 * Kullanıcı başına yazma soğuması (MOTOR_AC_KALMA_COZUM.md §1 + Baş Denetçi teyidi).
 * Geçici yazma hatası alan kullanıcının planYaz'ı bir süre atlanır: 20 dk, 40 dk, 80 dk, tavan 2 sa.
 * Yalnız bellekte; süreç yeniden başlarsa boşalır. Kimlikler dışarı verilmez, yalnız sayılar.
 * `tur`: kullanıcının kayıtlıyken karşılaşıldığı tur sayısı (kalıcı bozuk kullanıcı uyarısı için).
 */
function sogumaKur({ ilk = SOGUMA_ILK_MS, tavan = SOGUMA_TAVAN_MS, kapasite = SOGUMA_HARITA_TAVANI } = {}) {
  const harita = new Map();
  return {
    /** Kayıtlıysa tur sayacını artırır; soğuma sürüyorsa true (planYaz atlanır). */
    bekliyor(kimlik, simdi) {
      const kayit = harita.get(kimlik);
      if (!kayit) return false;
      kayit.tur++;
      return simdi < kayit.sonraki_an;
    },
    /** Geçici yazma hatası: aralık üstel büyür, tavanda durur. Harita doluysa en eski kayıt çıkar. */
    hata(kimlik, simdi) {
      const kayit = harita.get(kimlik) ?? { hata: 0, tur: 1 };
      kayit.hata++;
      kayit.sonraki_an = simdi + Math.min(ilk * 2 ** (kayit.hata - 1), tavan);
      harita.delete(kimlik);
      harita.set(kimlik, kayit);
      while (harita.size > kapasite) harita.delete(harita.keys().next().value);
    },
    /** Yazım uygulandı ya da çakıştı: kayıt silinir. */
    basari(kimlik) {
      harita.delete(kimlik);
    },
    boyut: () => harita.size,
    /** En az `esik` turdur kayıtlı kullanıcı sayısı (kimliksiz). */
    kalici: (esik) => [...harita.values()].filter((k) => k.tur >= esik).length,
  };
}

module.exports = { sogumaKur };
