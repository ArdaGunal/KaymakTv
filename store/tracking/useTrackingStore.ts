import { create } from 'zustand';
import * as SecureStore from '../../utils/secureStorage';

// Takip panosunda RENDER EDİLEN kategoriler. `ShowCategories` bunlara ek olarak
// `caughtUp` ve `hidden` kovalarını da üretir ama ikisi de bu panoda bilinçli
// olarak GÖSTERİLMEZ (bkz. store/tracking/trackingLogic.ts) — bu yüzden bu tip
// `keyof ShowCategories` DEĞİL, ondan dar bir alt kümedir.
export type TrackingCategoryKey = 'upNext' | 'paused' | 'notStarted';

export type CollapsedMap = Record<TrackingCategoryKey, boolean>;

interface TrackingUIState {
  collapsed: CollapsedMap;
  hydrated: boolean;
  /** Kayıt okundu mu (`hydrated` okuma BAŞLARKEN true olur). */
  okundu: boolean;
  /** Kullanıcının elle açıp kapattığı bölümler; bunlara kendiliğinden dokunulmaz. */
  elle: Partial<CollapsedMap>;
  tekBolumuAc: (key: TrackingCategoryKey) => void;
  toggle: (key: TrackingCategoryKey) => void;
  hydrate: () => Promise<void>;
}

const STORAGE_KEY = 'kaymak_tracking_collapsed_v2';

// "Bırak" Trakt gizlemesine taşınmadan ÖNCE bu store, manuel "Bırakıldı"
// işaretlerini cihaza yazıyordu. Kod artık bu anahtarları hiç okumuyor ama
// güncelleme yapan mevcut kullanıcıların cihazlarında öksüz kalıyorlar —
// hydrate sırasında bir kez sessizce silinirler.
const LEGACY_DROPPED_KEYS = ['kaymak_tracking_dropped_v1', 'kaymak_tracking_dropped_movies_v1'];

// Varsayılan: "Aktif İzlenenler" açık, diğerleri kapalı — kullanıcı en çok ona bakar.
const DEFAULT_COLLAPSED: CollapsedMap = {
  upNext: false,
  paused: true,
  notStarted: true,
};

const kaydet = (collapsed: CollapsedMap, elle: Partial<CollapsedMap>) => {
  SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify({ ...collapsed, elle })).catch(() => {});
};

/**
 * Arayüz (accordion aç/kapa) durumunu tutan izole Zustand store. Kategorizasyonun
 * geri kalanı (ilerleme durumu, "Bırak"/gizlenme durumu vs.) hâlâ ham kütüphane
 * dilimlerinden `useTrackingShows` / `categorizeMovies` ile türetilir — bu ayrım
 * veri kategorizasyonuyla UI durumunu birbirine karıştırmayıp "loading state
 * bug'da kalıyor" sınıfı hataları önler.
 *
 * NOT: Bu store eskiden kullanıcının manuel "Bırakıldı" işaretlemelerini
 * (droppedShowIds/droppedMovieIds) cihaza özel olarak da tutuyordu. "Bırak"
 * eylemi artık doğrudan Trakt'ın "İlerlemeyi Gizle" uç noktasına bağlı olduğu
 * için (bkz. services/library/mutations/collections.ts:toggleHiddenFromProgress,
 * store/useLibraryStore.ts:hiddenShowIds/hiddenMovieIds) o yerel durum tamamen
 * kaldırıldı — Trakt hesabı artık tüm cihazlarda tek gerçek kaynak.
 */
export const useTrackingStore = create<TrackingUIState>((set, get) => ({
  collapsed: DEFAULT_COLLAPSED,
  hydrated: false,
  okundu: false,
  elle: {},

  toggle: (key) => {
    const next = { ...get().collapsed, [key]: !get().collapsed[key] };
    const elle = { ...get().elle, [key]: true };
    set({ collapsed: next, elle });
    kaydet(next, elle);
  },

  tekBolumuAc: (key) => {
    const { okundu, elle, collapsed } = get();
    if (!okundu || elle[key] || !collapsed[key]) return;
    const next = { ...collapsed, [key]: false };
    set({ collapsed: next });
    kaydet(next, elle);
  },

  hydrate: async () => {
    // Tek sefer: tekrar tekrar çağrılsa bile sonsuz döngüye/gereksiz okumaya
    // girmez.
    if (get().hydrated) return;
    set({ hydrated: true });
    try {
      const savedCollapsed = await SecureStore.getItemAsync(STORAGE_KEY);
      if (savedCollapsed) {
        const { elle = {}, ...kayitli } = JSON.parse(savedCollapsed);
        set({ collapsed: { ...DEFAULT_COLLAPSED, ...kayitli }, elle });
      }
    } catch {
      // Bozuk/okunamayan kayıt → varsayılanla devam.
    }
    set({ okundu: true });
    // Ateşle-ve-unut: başarısız olsa bile hiçbir şeyi etkilemez (yalnızca ölü veri).
    LEGACY_DROPPED_KEYS.forEach((key) => {
      SecureStore.deleteItemAsync(key).catch(() => {});
    });
  },
}));
