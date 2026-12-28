export type Cihaz = 'android' | 'ios' | 'bilgisayar';

export interface Ziyaretci {
  cihaz: Cihaz;
  /** Instagram, TikTok ya da Facebook'un kendi içindeki tarayıcı; buradan ana ekrana eklenemez. */
  uygulamaIci: boolean;
}

/** Yalnız öne çıkan düğmeyi ve iPhone anlatımını seçer; iPadOS kendini Mac diye tanıtır. */
export function ziyaretciBul(userAgent: string, dokunmaNoktasi = 0): Ziyaretci {
  const ios = /iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && dokunmaNoktasi > 1);
  return {
    cihaz: ios ? 'ios' : /android/i.test(userAgent) ? 'android' : 'bilgisayar',
    uygulamaIci: /instagram|musical_ly|bytedance|tiktok|fban|fbav/i.test(userAgent),
  };
}
