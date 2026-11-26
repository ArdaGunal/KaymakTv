import { Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { logError } from '../../utils/errorLog';
import type { NotificationPermissionStatus } from './types';

/**
 * Bildirim izninin TEK gerçek kaynağı (docs/design/notifications.md § 5).
 *
 * ⛔ Başka hiçbir dosya `Notifications.getPermissionsAsync` /
 * `requestPermissionsAsync` ÇAĞIRMAZ. Bu kural, aynı hatanın üç kez geri
 * geldiği misafir-kontrolü dağınıklığının (bkz. Madde 268) bildirim
 * karşılığıdır: izin mantığı çağrı yerlerine dağılırsa hangi ekranın izni ne
 * zaman istediği takip edilemez hale gelir.
 *
 * Durum makinesi:
 *   undetermined → (kullanıcı tetikler) → granted | undetermined | denied
 *   Android 13+: ilk retten sonra sistem bir kez daha sorabilir (undetermined).
 *   İkinci retten sonra durum denied olur.
 *   denied → uygulama içinden GERİ DÖNÜLEMEZ → cihaz ayarlarına yönlendir
 */

/** Web'de `expo-notifications` no-op'tur; tüm giriş noktaları bunu kontrol eder. */
const isSupportedPlatform = (): boolean => Platform.OS !== 'web';

/**
 * Expo'nun izin yanıtını bizim durum makinemize çevirir.
 *
 * `undetermined`, sistem izninin sorulabildiğini belirtir. Android 13+
 * ilk istekten önce ve ilk retten sonra `denied` ve `canAskAgain: true`
 * döndürebilir. `POST_NOTIFICATIONS` verilmişken `areNotificationsEnabled()`
 * false ise Expo `granted: true` ve `status: 'denied'` döndürür. Bu durumda
 * yeniden izin istemek yerine bildirimler yalnızca cihaz ayarlarından açılır.
 * iOS'ta provisional (sessiz teslim) durumunda Expo tam izin istemeye
 * izin verir. Android 13 öncesinde kapalı bildirimler tekrar sorulamaz.
 */
const mapStatus = (
  permission: Notifications.NotificationPermissionsStatus,
): NotificationPermissionStatus => {
  if (permission.granted && permission.status === 'granted') return 'granted';
  if (permission.granted) return 'denied';
  if (permission.canAskAgain === true) return 'undetermined';
  return 'denied';
};

/**
 * Mevcut izin durumunu okur. İzin İSTEMEZ — yalnızca sorar.
 * Ayarlar ekranının durum satırı bunu kullanır.
 */
export async function getPermissionStatus(): Promise<NotificationPermissionStatus> {
  if (!isSupportedPlatform()) return 'unsupported';

  try {
    const permission = await Notifications.getPermissionsAsync();
    return mapStatus(permission);
  } catch (error) {
    // Sessiz başarısızlık YASAK (AI_RULES): durumu okuyamadıysak "izinli"
    // varsaymak, hiç gelmeyecek bildirimler için kullanıcıya "açık" göstermek
    // olurdu. `denied` dönmek kullanıcıyı en azından cihaz ayarlarına
    // yönlendiren satırı görünür kılar.
    logError('notifications.getPermissionStatus', error);
    return 'denied';
  }
}

const grantListeners = new Set<() => void>();

export function onNotificationPermissionGranted(listener: () => void): () => void {
  grantListeners.add(listener);
  return () => { grantListeners.delete(listener); };
}

/** Sistem isteği kullanıcının açık izin verme eylemiyle açılır. */
export async function requestPermission(): Promise<NotificationPermissionStatus> {
  if (!isSupportedPlatform()) return 'unsupported';

  try {
    const current = mapStatus(await Notifications.getPermissionsAsync());
    if (current !== 'undetermined') return current;

    const requested = await Notifications.requestPermissionsAsync();
    const status = mapStatus(requested);
    if (status === 'granted') grantListeners.forEach((listener) => listener());
    return status;
  } catch (error) {
    logError('notifications.requestPermission', error);
    throw error;
  }
}

/**
 * Cihazın uygulama ayarları ekranını açar — `denied` durumundaki TEK çıkış yolu.
 * Ayarlar'daki "Cihaz ayarlarını aç" butonu buraya bağlanır.
 */
export async function openSystemNotificationSettings(): Promise<void> {
  if (!isSupportedPlatform()) return;

  try {
    await Linking.openSettings();
  } catch (error) {
    logError('notifications.openSystemNotificationSettings', error);
  }
}
