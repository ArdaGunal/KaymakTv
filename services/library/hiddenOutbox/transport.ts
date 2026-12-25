import axios from 'axios';
import type { HiddenJob, HiddenSession, HiddenSnapshot } from './types';

const worker = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '';
async function workerPost(path: string, body: object, s: HiddenSession) {
  if (!worker) throw new Error('Gizleme sunucusu tanımlı değil.');
  // Ç7 Kenar 2: belgedeki kişi işin sahibi değilse Worker yazmadan 412 döner.
  const res = await axios.post(`${worker}${path}`, { ...body, traktAccessToken: s.kimlik ?? s.token, beklenenSahip: s.owner }, { timeout: 15000 });
  if (res.data?.success !== true || res.data?.eksik) throw new Error('Gizleme sunucusu işlemi tamamlamadı.');
  return res.data;
}
export async function sendHidden(job: HiddenJob, s: HiddenSession) {
  await workerPost('/library/hidden', {
    op: job.hidden ? 'ekle' : 'sil',
    trakt: job.mediaType === 'show' ? { showId: job.mediaId } : { movieId: job.mediaId },
  }, s);
}
// 🔴 Anlık görüntü herkes için BİZDEN (M575): ekran `/library/sync`'ten okuyor.
export async function readHiddenSnapshot(s: HiddenSession): Promise<HiddenSnapshot> {
  const data = await workerPost('/library/sync', {}, s);
  if (data.kirpildi || !Array.isArray(data.gizliDiziler) || !Array.isArray(data.gizliFilmler)) {
    throw new Error('Gizleme anlık görüntüsü eksik; günlük korunuyor.');
  }
  return { show: data.gizliDiziler, movie: data.gizliFilmler };
}
