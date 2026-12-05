/** Trakt konumu — Worker bunu `kaymak_id`'ye çevirir. */
export type TraktKonumu =
  | { movieId: number }
  | { showId: number }
  | { showId: number; season: number }
  | { showId: number; season: number; episode: number }
  | { showId: number; season: number; episodes: number[] }
  /** `"*"` = sezonun TÜM bölümleri — listeyi katalog biliyor. */
  | { showId: number; season: number; episodes: "*" };

export const traktKonumu = (id: number, type: 'show' | 'movie'): TraktKonumu =>
  type === 'show' ? { showId: id } : { movieId: id };
