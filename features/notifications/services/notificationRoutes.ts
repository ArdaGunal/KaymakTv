export const NOTIFICATION_INBOX = '/notifications';
export const NOTIFICATION_UPCOMING = '/shows?tab=yaklasan';
const UPCOMING_MOVIES = '/movies?tab=yaklasan';
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function normalizeNotificationId(value: unknown): string | null {
  return typeof value === 'string' && value.length === 36 && UUID.test(value) ? value.toLowerCase() : null;
}

function mediaId(value: unknown): value is string | number {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0;
  return typeof value === 'string' && value === value.trim() && /^[1-9]\d{0,15}(?:-[a-z0-9_-]{1,150})?$/i.test(value)
    && Number.isSafeInteger(Number(value.split('-')[0]));
}

function username(value: unknown): value is string {
  return typeof value === 'string' && value === value.trim() && /^[a-z0-9_][a-z0-9_-]{0,63}$/i.test(value);
}

function activityRoute(id: unknown, comment?: unknown): string {
  const activityId = normalizeNotificationId(id);
  const commentId = normalizeNotificationId(comment);
  if (!activityId) return NOTIFICATION_INBOX;
  return `/activity/${activityId}${commentId ? `?yorum=${commentId}` : ''}`;
}

export function notificationObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Worker kutusundaki yapısal hedef. Profil için aktörün güncel adı çözülür. */
export async function resolveInboxTarget(
  raw: unknown, actor: string | null, getUsername: (userId: string) => Promise<string | null>,
): Promise<string> {
  const target = notificationObject(raw);
  switch (target?.rota) {
    case 'dizi':
    case 'film':
      return mediaId(target.trakt_id) ? `/${target.rota === 'dizi' ? 'show' : 'movie'}/${target.trakt_id}` : NOTIFICATION_INBOX;
    case 'yaklasanlar': return NOTIFICATION_UPCOMING;
    case 'etkinlik': return activityRoute(target.activityId, target.commentId);
    case 'profil': {
      const actorId = normalizeNotificationId(actor);
      const name = target.username ?? (actorId ? await getUsername(actorId) : null);
      return username(name) ? `/user/${name}` : NOTIFICATION_INBOX;
    }
    default: return NOTIFICATION_INBOX;
  }
}

function legacyTarget(data: Record<string, unknown>): string | null {
  if (normalizeNotificationId(data.kutu_id)) return null;
  if (data.kind === 'follow_request') return NOTIFICATION_INBOX;
  if (normalizeNotificationId(data.activityId)) return activityRoute(data.activityId, data.commentId);
  switch (data.categoryId) {
    case 'movieRelease':
      return mediaId(data.entityId) ? `/movie/${data.entityId}` : UPCOMING_MOVIES;
    case 'continueWatching':
      return mediaId(data.entityId) ? `/show/${data.entityId}` : NOTIFICATION_INBOX;
    case 'episodeToday':
    case 'seasonPremiere':
      // Eski bölüm yükünün entityId değeri bir bölüm kimliğidir.
      return NOTIFICATION_UPCOMING;
    default:
      return NOTIFICATION_INBOX;
  }
}

/** Eski Expo yükünden yalnızca izinli uygulama yollarını yeniden oluştur. */
export function resolvePushRoute(raw: unknown): string | null {
  const data = notificationObject(raw);
  if (!data) return NOTIFICATION_INBOX;
  const link = data.deepLink;
  if (link == null || link === '') return legacyTarget(data);
  if (typeof link !== 'string' || link.length > 300 || /[\s\u0000-\u001f\u007f]/.test(link)) {
    return NOTIFICATION_INBOX;
  }
  if (link === NOTIFICATION_INBOX || link === '/(protected)/notifications') return NOTIFICATION_INBOX;
  if (link === NOTIFICATION_UPCOMING || link === '/shows' || link === '/(protected)/(tabs)/shows') return NOTIFICATION_UPCOMING;
  if (link === UPCOMING_MOVIES || link === '/movies' || link === '/(protected)/(tabs)/movies') return UPCOMING_MOVIES;
  if (link === '/profile' || link === '/(protected)/(tabs)/profile') return '/profile';

  const media = /^\/(show|movie)\/([^/?#]+)$/.exec(link);
  if (media && mediaId(media[2])) return `/${media[1]}/${media[2]}`;
  const profile = /^\/user\/([^/?#]+)$/.exec(link);
  if (profile && username(profile[1])) return `/user/${profile[1]}`;
  const activity = /^\/activity\/([^/?#]+)(?:\?yorum=([^&#]+))?$/.exec(link);
  if (activity && (activity[2] === undefined || activity[2] === '1' || normalizeNotificationId(activity[2]))) {
    const route = activityRoute(activity[1], activity[2]);
    return activity[2] === '1' && route !== NOTIFICATION_INBOX ? `${route}?yorum=1` : route;
  }
  // 1.0.1 bölüm yükündeki dizi kimliğini izinli dizi detayına taşı.
  const episode = /^\/episode\/([1-9]\d{0,15})-[a-z0-9_-]+-s\d+e\d+-[1-9]\d*$/i.exec(link);
  if (episode && mediaId(episode[1])) return `/show/${episode[1]}`;
  return NOTIFICATION_INBOX;
}
