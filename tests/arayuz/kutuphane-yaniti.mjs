// `/library/sync`'in TAM ve bos govdesi: alani eksik yanit artik basarisiz sayilir (`services/api/kutuphaneYaniti.ts`).
export const BOS_KUTUPHANE = Object.fromEntries(['diziler', 'filmler', 'puanDiziler', 'puanFilmler', 'puanBolumler', 'izlemeListesiDiziler',
  'izlemeListesiFilmler', 'favoriDiziler', 'favoriFilmler', 'gizliDiziler', 'gizliFilmler'].map((a) => [a, []]));
export const tamYanit = (ek = {}) => ({ success: true, ...BOS_KUTUPHANE, ...ek });
