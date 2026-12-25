type Sezon = { number: number; aired_episodes: number; episodes: unknown[] };

/** Katalogdaki bölümlü sezonları ve sondaki duyuruları sırasıyla döndürür. */
export function gorunenSezonlar<T extends Sezon>(sezonlar: T[], durum?: string) {
  const sonBolumluSezon = sezonlar.reduce((son, s) => s.episodes.length ? Math.max(son, s.number) : son, 0);
  const diziSuruyor = durum !== 'ended' && durum !== 'canceled';
  return sezonlar.flatMap((sezon) => {
    if (sezon.episodes.length) return [{ ...sezon, duyuruldu: false }];
    if (diziSuruyor && sezon.number > sonBolumluSezon && sezon.aired_episodes === 0) {
      return [{ ...sezon, duyuruldu: true }];
    }
    return [];
  });
}
