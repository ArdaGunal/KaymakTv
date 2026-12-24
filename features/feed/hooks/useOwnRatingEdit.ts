import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../../../context/AuthContext';
import { usePuanYaz } from '../../../hooks/usePuanYaz';
import { FeedActivity } from '../types';
import { useActivityActions } from './useActivityActions';

/**
 * C3 · Kendi puan kartında puanı DETAY SAYFASINDAN değiştir / kaldır
 * (kullanıcı kararı 2026-10-10: «direkt kişi oradan değiştirebilsin… sadece
 * kişiye özel»).
 *
 * 🔒 Yalnız sahibi: `isOwnActivity` (users.id karşılaştırması) değilse hiçbir
 * şey açılmaz. Sunucu tarafı zaten güvenli — puan yazma kullanıcının KENDİ
 * oturumuyla kendi kütüphanesine gider; başkasının puanına yazacak bir yol yok.
 *
 * 🔁 «Geri dönünce bug olmasın»: dizi/film sayfasının KULLANDIĞI AYNI yol
 * (`usePuanYaz`).
 * Böylece kütüphane dilimi (dizi sayfası, profil), akış kartı (yazım
 * aynı satırı günceller; silme kartı geri çeker — 062) ve bu sayfa
 * tek kaynaktan beslenir. Hata olursa hepsi geri alınır.
 */
export function useOwnRatingEdit(
  activity: FeedActivity,
  actions: ReturnType<typeof useActivityActions>,
  /** Kart kalktı ve bu sayfa hâlâ önde: sayfadan çıkılır. */
  onRemoved: () => void,
  /** Kart kalktı ama kişi başka ekrana geçmiş: o ekrana dokunulmaz, bu sayfa arkada tazelenir. */
  onRemovedArkada?: () => void
) {
  const { isGuest } = useAuth();
  const puanYaz = usePuanYaz();
  const [visible, setVisible] = useState(false);
  const onde = useRef(false);
  useFocusEffect(useCallback(() => {
    onde.current = true;
    return () => { onde.current = false; };
  }, []));
  /** Sayfanın şu an gösterdiği kart; sayfa kapandıysa boş. */
  const acikKart = useRef<string | null>(null);
  useEffect(() => {
    acikKart.current = activity.id;
    return () => { acikKart.current = null; };
  }, [activity.id]);

  const canEditRating =
    actions.isOwnActivity &&
    !isGuest &&
    activity.activityType === 'rated' &&
    activity.rating != null &&
    activity.showId != null &&
    (activity.mediaType === 'show' || activity.mediaType === 'movie');

  const { patch } = actions;
  const onRate = useCallback(
    async (val: number) => {
      if (!canEditRating || val === activity.rating) return;
      patch({ rating: val });
      await puanYaz({ tur: activity.mediaType as 'show' | 'movie', id: activity.showId! }, val, {
        hataMetni: 'feed:detailRatingError',
        bilinen: activity.rating,
        geriAlindi: (onceki) => patch({ rating: onceki ?? activity.rating }),
      });
    },
    [canEditRating, activity.rating, activity.showId, activity.mediaType, puanYaz, patch]
  );

  const onRemove = useCallback(async () => {
    if (!canEditRating) return;
    const silindi = await puanYaz({ tur: activity.mediaType as 'show' | 'movie', id: activity.showId! }, null, {
      hataMetni: 'feed:detailRatingRemoveError',
      bilinen: activity.rating,
    });
    if (!silindi || acikKart.current !== activity.id) return;
    if (onde.current) onRemoved();
    else onRemovedArkada?.();
  }, [canEditRating, activity.id, activity.showId, activity.mediaType, activity.rating, puanYaz, onRemoved, onRemovedArkada]);

  const ratingEditor = canEditRating ? { visible, onClose: () => setVisible(false), userRating: activity.rating, onRate, onRemoveRating: onRemove } : null;
  return { canEditRating, openRatingEditor: () => setVisible(true), ratingEditor };
}
