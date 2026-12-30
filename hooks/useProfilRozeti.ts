import { useAuth } from '../context/AuthContext';
import { inboxBelongsTo, useNotificationInbox } from '../features/notifications/store/notificationInbox';
import { useFollowStore } from '../store/followStore';

/** Profil sekmesindeki sayı: okunmamış bildirim + bekleyen takip isteği (alt çubuk ve masaüstü üst çubuğu ortak). */
export function useProfilRozeti(): number {
  const istek = useFollowStore((s) => s.incomingRequestCount);
  const { accessToken, isGuest } = useAuth();
  const okunmamis = useNotificationInbox((s) => (inboxBelongsTo(isGuest ? null : accessToken) ? s.unread : 0));
  return istek + okunmamis;
}

export const rozetMetni = (sayi: number): string | number | undefined =>
  sayi > 0 ? (sayi > 99 ? '99+' : sayi) : undefined;
