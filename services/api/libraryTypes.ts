import type { DiziYayinBilgisi } from '../../utils/diziYayinDurumu';

export type KutuphaneIlerlemesi = {
  aired: number;
  completed: number;
  last_watched_at: string | null;
  seasons: Array<{
    number: number;
    aired: number;
    completed: number;
    episodes: Array<{
      number: number;
      completed: boolean;
      last_watched_at: string | null;
      /** 081 · bu bölümün izleme sayısı (0 = izlenmedi). 081 öncesi sunucu göndermez. */
      plays?: number;
      title: string | null;
      first_aired: string | null;
    }>;
  }>;
  next_episode: { season: number; number: number; title: string | null } | null;
  last_episode: { season: number; number: number; title: string | null } | null;
  /** M492 · izlenen bölümlerin kendi sürelerinin toplamı (dk), TEKİL bölüm, sezon 0 hariç (bitiş özeti). */
  watched_minutes?: number;
  /** 081 · HER izlemenin süresi (dk), sezon 0 dahil — analiz toplamı bunu okur. */
  play_minutes?: number;
  /** 081 · ek tekrar izleme sayısı: Σ max(plays − 1, 0), sezon 0 dahil. */
  rewatch_plays?: number;
  /** 081 · süresi bilinmeyip dizinin ortalamasıyla sayılan izleme. */
  estimated_plays?: number;
  /** 081 · dizinin ortalaması da bilinmediği için 0 dk sayılan izleme. */
  unknown_plays?: number;
};

export type KutuphaneYaniti = {
  success: boolean;
  diziler: Array<{
    traktId: number;
    title: string | null;
    year: number | null;
    tmdbId: number | null;
    /** 🔑 BÖLÜM BAŞINA dakika (§C17.2). Trakt'ın `show.runtime`'ıyla aynı anlam;
     *  istemci izlenen bölüm sayısıyla çarpıyor. Katalogda yoksa `null`. */
    runtime: number | null;
    /** 🔑 Tür etiketleri (§C18). "Favori tür" istatistiği bunu okuyor.
     *  `047` uygulanana kadar `null` gelir — istemci sessizce atlar. */
    genres: string[] | null;
    language?: string | null;
    original_title?: string | null;
    titles?: Record<string, string> | null;
    ilerleme: KutuphaneIlerlemesi;
    yayin_durumu?: DiziYayinBilgisi['yayin_durumu'];
    sonraki_yayin_at?: string | null;
    sonraki_yayin_sezon?: number;
    sonraki_yayin_bolum?: number;
  }>;
  filmler: Array<{
    traktId: number;
    title: string | null;
    year: number | null;
    tmdbId: number | null;
    /** Filmin süresi, dakika (§C17.2). */
    runtime: number | null;
    /** Tür etiketleri (§C18). */
    genres: string[] | null;
    language?: string | null;
    original_title?: string | null;
    titles?: Record<string, string> | null;
    last_watched_at: string | null;
    plays: number;
  }>;
  /** `true` → yanıt EKSİK olabilir (sunucu tavanı aşıldı). Sessiz kırpma yok. */
  kirpildi: boolean;

  // ── Dört koleksiyon ailesi (T1 okuma, 2026-09-08) ─────────────────────
  // 🔴 ŞEKİL İSTEMCİNİN MAĞAZASINA GÖRE, ölçülerek belirlendi:
  //   `userRatingsShows` → `r.show.ids.trakt` · `useShowDetailHandlers.ts:42`
  //   `userRatingsEpisodes` → `r.episode.ids.trakt` · `app/episode/[id].tsx:115`
  //   `hiddenShowIds` → düz `number[]`
  // ⚠️ `state` (bırakıldı) ailesi YOK — istemcide hiç yazılmıyor/okunmuyor
  //    ("Bırak" eylemi `hidden`'a bağlı). Bkz. Worker `koleksiyonlar.js`.
  puanDiziler: Array<{ show: any; rating: number }>;
  puanFilmler: Array<{ movie: any; rating: number }>;
  puanBolumler: Array<{ episode: { ids: { trakt: number } }; rating: number }>;
  izlemeListesiDiziler: Array<{ listed_at: string | null; show: any }>;
  izlemeListesiFilmler: Array<{ listed_at: string | null; movie: any }>;
  favoriDiziler: Array<{ listed_at: string | null; show: any }>;
  favoriFilmler: Array<{ listed_at: string | null; movie: any }>;
  gizliDiziler: number[];
  gizliFilmler: number[];
};

