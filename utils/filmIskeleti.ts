// HIZ-PAKETI A (v1.0.4) · Filmler ekranı iskelet ve hata kararı: saf, telefon ve web ortak.
// İskelet SEKME BAŞINA ve yalnız o sekmede çizilecek (süzülmüş) liste BOŞKEN: diskten okunan liste eşitleme
// sürerken hemen görünür. Boş sekme ilk tur bitene dek (`isMoviesLoading` ya da `!kutuphaneHazir`) bekler;
// böylece takvim kütüphaneden geç gelse de Yaklaşanlar erken «film yok» demez (K1). `isMoviesLoading`
// bayrağının kendisine dokunulmaz: «eşitleniyor» bandı ona bağlı.

export type FilmSekmesi = 'izleme' | 'yaklasan';

export interface FilmIskeletGirdisi {
  /** O sekmede ekrana çizilecek liste boş mu (süzme ve bitiş anı sonrası). */
  listeBos: boolean;
  isMoviesLoading: boolean;
  /** `useKutuphaneHazir`: ilk kütüphane turu bitti ya da 10 sn doldu. */
  kutuphaneHazir: boolean;
  /** Oturum anahtarı var mı (bugünkü `accessToken` koşulu). */
  oturumVar: boolean;
}

export function filmIskeletiMi({ listeBos, isMoviesLoading, kutuphaneHazir, oturumVar }: FilmIskeletGirdisi): boolean {
  return oturumVar && listeBos && (isMoviesLoading || !kutuphaneHazir);
}

export interface FilmHataGirdisi {
  sekme: FilmSekmesi;
  listeBos: boolean;
  isMoviesLoading: boolean;
  hasSyncError: boolean;
  aktarimSuruyor: boolean;
}

/** Eşitleme hata ekranı: bugünkü kural aynen (yalnız liste boşken; İzleme Listesi yükleme bittikten sonra). */
export function filmHataEkraniMi({ sekme, listeBos, isMoviesLoading, hasSyncError, aktarimSuruyor }: FilmHataGirdisi): boolean {
  if (!listeBos || !hasSyncError || aktarimSuruyor) return false;
  return sekme === 'yaklasan' || !isMoviesLoading;
}
