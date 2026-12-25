import type { yanitiSekillendir } from './kaymakSekil';

type Izlemeler = ReturnType<typeof yanitiSekillendir>;

const izlenenler = (ilerleme: any): Map<string, number> => new Map((ilerleme?.seasons ?? []).flatMap((s: any) =>
  (s.episodes ?? []).filter((b: any) => b.completed).map((b: any) => [`${s.number}:${b.number}`, b.plays ?? 1] as [string, number])));

/** Eldeki izlenmiş bölümlerden (ya da tekrarlarından) biri gelen ilerlemede eksik mi? */
const ilerlemeAzaliyor = (eldeki: any, gelen: any): boolean => {
  const yeni = izlenenler(gelen);
  return (eldeki?.completed ?? 0) > (gelen?.completed ?? 0)
    || [...izlenenler(eldeki)].some(([bolum, sayi]) => sayi > (yeni.get(bolum) ?? 0));
};

/**
 * SAF — kırpılmış (YARIM) yanıtı eldekiyle birleştirir. Gelmeyen yapım silinmez; kısmen gelen yapımın eldeki
 * ilerlemesi azalacaksa eldeki bütünüyle kalır (iki yarımdan ilerleme uydurulmaz), tam yanıt düzeltir.
 */
export const kirpilaniBirlestir = (gelen: Izlemeler, eldeki: Izlemeler): Izlemeler => {
  const korunan = new Set(Object.keys(eldeki.showProgressMap).map(Number)
    .filter((id) => ilerlemeAzaliyor(eldeki.showProgressMap[id], gelen.showProgressMap[id])));
  const birlestir = <T>(yeni: T[], eski: T[], kimlik: (o: T) => number, koru: (eski: T, yeni: T) => boolean): T[] => {
    const eskiler = new Map(eski.map((o) => [kimlik(o), o]));
    const gelenler = yeni.map((o) => {
      const e = eskiler.get(kimlik(o));
      eskiler.delete(kimlik(o));
      return e && koru(e, o) ? e : o;
    });
    return [...gelenler, ...eskiler.values()];
  };
  return {
    showProgressMap: Object.fromEntries([...Object.entries(eldeki.showProgressMap),
      ...Object.entries(gelen.showProgressMap).filter(([id]) => !korunan.has(Number(id)))]),
    watchedShows: birlestir(gelen.watchedShows, eldeki.watchedShows, (o) => o?.show?.ids?.trakt, (e) => korunan.has(e.show.ids.trakt)),
    watchedMovies: birlestir(gelen.watchedMovies, eldeki.watchedMovies, (o) => o?.movie?.ids?.trakt, (e, y) => (e.plays ?? 1) > (y.plays ?? 1)),
  };
};
