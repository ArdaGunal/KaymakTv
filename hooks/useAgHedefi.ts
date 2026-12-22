import { useCallback, useEffect, useState } from 'react';
import { fetchKaymakProfile } from '../services/api/kaymakSocial';

/**
 * Takipçi ekranının hedefi: adresteki kullanıcı adını `users.id`'ye çevirir.
 *
 * 🔴 Üç durum ayrı: `null` = kendi ağım, `string` = o kişi, `undefined` = HENÜZ BİLİNMİYOR.
 * Eskiden bilinmeyen de `null`'dı: önce kendi ağım isteniyor, ad okunamazsa benim
 * takipçilerim `@kişi` başlığı altında görünüyordu (öz-denetim A1, 2026-12-23).
 * Sonuç kullanıcı adına bağlı tutulur: kişi değişince önceki kimlik bir çizim bile kalmaz.
 */
export function useAgHedefi(slug: string | null, acik = true) {
  const ben = !slug || slug === 'me';
  const [cozulen, setCozulen] = useState<{ slug: string; userId: string | null } | null>(null);
  const [deneme, setDeneme] = useState(0);

  useEffect(() => {
    if (ben || !slug || !acik) return;
    let iptal = false;
    setCozulen(null);
    fetchKaymakProfile(slug)
      .then((p) => { if (!iptal) setCozulen({ slug, userId: p.profile.userId }); })
      .catch((e) => {
        if (iptal) return;
        console.warn('[network] Kimlik çözülemedi:', e);
        setCozulen({ slug, userId: null });
      });
    return () => { iptal = true; };
  }, [slug, ben, acik, deneme]);

  const bu = cozulen?.slug === slug ? cozulen : null;
  return {
    hedef: !acik ? undefined : ben ? null : bu?.userId ?? undefined,
    hata: !ben && !!bu && !bu.userId,
    yenidenDene: useCallback(() => setDeneme((n) => n + 1), []),
  };
}
