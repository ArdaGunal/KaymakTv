import { isMarathonActivity, type FeedActivity, type FeedItem, type MarathonActivity } from '../types';
import { bolumKodunuCoz, maratonAraligi } from './maratonAraligi';

/**
 * AKIS-IKI-BOLUM (v1.0.4, K-91) · Art arda izlenen iki bölüm tek kart.
 *
 * Sunucu yalnız ≥3 farklı bölümü maratona toplar; eşik ve sorgu v1.0.5'e kadar değişmez (K-87). İki bölüm
 * yalnız GÖSTERİMDE birleşir: depo, disk önbelleği ve imleç ham kalır. Şartlar: ikisi de tekil sistem izleme
 * kartı (dizi), aynı kişi, aynı dizi, aynı sezon, bölüm farkı tam 1, aralarında ≤ 6 sa (K-72 D5). Araya başka
 * kart girebilir. Her kart en çok bir çifte girer; yeniden eskiye gidilir, en yakın zamanlı eş seçilir.
 * Çıkan kartın yeri, kimliği ve zamanı yeni olanınki. Birleşme yoksa AYNI dizi döner.
 *
 * Kural bilerek dar: sezon geçişi (S1 finali + S2E01) ve atlanan bölüm (E01 + E03) BİRLEŞMEZ. Toplu ✓✓ akışa
 * rastgele bir bölümle tek kart olarak düşer; istemci bunu art arda izlemeden ayırt edemez, birleştirirse
 * «S01E07 – S02E01 arası izlendi» gibi yanlış kart çıkar. Bunu yalnız sunucu bilir (v1.0.5). Beğenisi, yorumu
 * ya da notu olan kart da girmez (K-91 etkileşim eki): bugün izleme olayında olamazlar, kural ileriye emniyet;
 * birleşince o etkileşim kaybolurdu.
 */

export const IKI_BOLUM_ARALIK_MS = 6 * 60 * 60 * 1000;

type Aday = { kart: FeedActivity; dizi: string; sezon: number; bolum: number; zaman: number };

function aday(kart: FeedItem): Aday | null {
  if (isMarathonActivity(kart) || kart.kartTuru !== 'sistem' || kart.activityType !== 'watched_episode') return null;
  if (kart.mediaType !== 'show' || !kart.episodeNumber) return null;
  if (kart.likeCount > 0 || kart.commentCount > 0 || kart.isLikedByMe || kart.note?.trim()) return null;
  const dizi = kart.showId != null ? `s:${kart.showId}` : kart.tmdbId != null ? `t:${kart.tmdbId}` : null;
  const kod = bolumKodunuCoz(kart.episodeNumber);
  const zaman = Date.parse(kart.activityAt);
  if (!dizi || !kod || !Number.isFinite(zaman)) return null;
  return { kart, dizi, sezon: kod.sezon, bolum: kod.bolum, zaman };
}

function esMi(a: Aday, b: Aday): boolean {
  return a.kart.user.id === b.kart.user.id && a.dizi === b.dizi && a.sezon === b.sezon
    && Math.abs(a.bolum - b.bolum) === 1 && Math.abs(a.zaman - b.zaman) <= IKI_BOLUM_ARALIK_MS;
}

function birlestir(yeni: FeedActivity, eski: FeedActivity): MarathonActivity {
  const tekrarSayisi = (yeni.tekrar ? 1 : 0) + (eski.tekrar ? 1 : 0);
  return {
    id: yeni.id,
    kartTuru: 'maraton',
    user: yeni.user,
    showId: yeni.showId ?? eski.showId,
    mediaType: 'show',
    tmdbId: yeni.tmdbId ?? eski.tmdbId,
    showTitle: yeni.showTitle ?? eski.showTitle ?? '',
    showPosterUrl: yeni.showPosterUrl ?? eski.showPosterUrl,
    episodeCount: 2,
    ...maratonAraligi([eski.episodeNumber!, yeni.episodeNumber!]),
    activityAt: yeni.activityAt,
    tekrar: tekrarSayisi === 2,
    tekrarSayisi,
    originalActivityIds: [eski.id, yeni.id],
  };
}

export function ikiBolumBirlestir(kartlar: FeedItem[]): FeedItem[] {
  const adaylar = kartlar.map(aday);
  const es = new Map<number, number>(); // yeni olanın sırası → eşinin sırası
  const eslesti = new Set<number>();
  for (let i = 0; i < adaylar.length; i++) {
    const a = adaylar[i];
    if (!a || eslesti.has(i)) continue;
    let secilen = -1;
    for (let j = i + 1; j < adaylar.length; j++) {
      const b = adaylar[j];
      if (!b || eslesti.has(j) || !esMi(a, b)) continue;
      if (secilen < 0 || Math.abs(a.zaman - b.zaman) < Math.abs(a.zaman - adaylar[secilen]!.zaman)) secilen = j;
    }
    if (secilen < 0) continue;
    // Yer yeni olanın: liste yeniden eskiye sıralı; eşit ya da ters damgada da ilk görünen değil, yeni olan kalır.
    const [yer, oteki] = adaylar[secilen]!.zaman > a.zaman ? [secilen, i] : [i, secilen];
    eslesti.add(i).add(secilen);
    es.set(yer, oteki);
  }
  if (es.size === 0) return kartlar;
  const kalkan = new Set(es.values());
  const sonuc: FeedItem[] = [];
  kartlar.forEach((kart, i) => {
    if (kalkan.has(i)) return;
    const oteki = es.get(i);
    sonuc.push(oteki === undefined ? kart : birlestir(kart as FeedActivity, kartlar[oteki] as FeedActivity));
  });
  return sonuc;
}
