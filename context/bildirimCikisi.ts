import { pushKaydiniAskidaTut } from '../features/notifications/services/pushTokens';
import { resetNotificationInbox } from '../features/notifications/store/notificationInbox';

export function bildirimCikisiniBaslat(): () => void {
  resetNotificationInbox();
  return pushKaydiniAskidaTut();
}
