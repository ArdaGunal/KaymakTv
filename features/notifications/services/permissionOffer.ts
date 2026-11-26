import * as SecureStore from '../../../utils/secureStorage';
import type { NotificationPermissionStatus } from '../types';

const KEY_PREFIX = 'kaymakNotificationPermissionOfferV2.';
export const PERMISSION_RETRY_MS = 7 * 24 * 60 * 60 * 1000;
export type PermissionOffer = 'initial' | 'repeat';
export async function readPermissionOffer(
  userId: string, status: NotificationPermissionStatus, now = Date.now(),
): Promise<PermissionOffer | null> {
  if (status !== 'undetermined') return null;
  const saved = await SecureStore.getItemAsync(KEY_PREFIX + userId);
  if (saved === 'done') return null;
  const retryAt = saved === null ? 0 : Number(saved);
  if (!Number.isSafeInteger(retryAt) || retryAt <= 0) return 'initial';
  return retryAt <= now ? 'repeat' : null;
}

export function recordPermissionChoice(userId: string, offer: PermissionOffer, allow: boolean, now = Date.now()): Promise<void> {
  const value = allow || offer === 'repeat' ? 'done' : String(now + PERMISSION_RETRY_MS);
  return SecureStore.setItemAsync(KEY_PREFIX + userId, value);
}
