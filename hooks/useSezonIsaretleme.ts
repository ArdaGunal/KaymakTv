import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLibraryActions } from '../context/LibraryContext';
import { useAuth } from '../context/AuthContext';
import { useLibraryStore } from '../store/useLibraryStore';
import { chooseAsync, confirmAsync, notify } from '../utils/confirmDialog';
import {
  bolumYayinlandiMi, oncekiSezonPlani, planToplami, sezonIzlemeOzeti,
  type IsaretlemePlani, type SezonListesi,
} from '../utils/atlananBolumler';

interface Girdi {
  season: any;
  showTraktId: number;
  /** Sezon başlığındaki ad («2. Sezon» / «Özel Bölümler»). */
  seasonLabel: string;
  /** Tüm yayınlanmış bölümler tamamlandı mı (yeşil düğme)? */
  isSeasonWatched: boolean;
  tumSezonlar?: SezonListesi[];
  showMedia?: any;
  iskeletSezonlar?: any[];
}

/**
 * Sezon başlığındaki «sezonu işaretle» düğmesinin TÜM mantığı (2.6.8 SEZON-01;
 * `SeasonAccordion` yalnız çizer).
 *
 * • İzlenmemiş sezon: önceki sezonlarda izlenmemiş yayınlanmış bölüm varsa İKİ
 *   eylem sorulur — «Öncekileri de İşaretle» / «Yalnızca Bu Sezon»; yoksa tek onay.
 *   🔴 Onay düğmesi KIRMIZI DEĞİL (kullanıcı: «basılmaması gereken buton gibi»):
 *   işaretlemek yıkıcı bir işlem değil; kırmızı yalnız silmede.
 * • Tamamen izlenmiş sezon: menü (Tekrar İzle / Sezonu Geri Al) + önceki
 *   sezonlarda eksik varsa «Önceki Sezonları İşaretle».
 * Yayınlanmamış bölüm ve özel sezon (0) hiçbir plana girmez.
 */
export function useSezonIsaretleme({
  season, showTraktId, seasonLabel, isSeasonWatched, tumSezonlar, showMedia, iskeletSezonlar,
}: Girdi) {
  const { t } = useTranslation(['media', 'common']);
  const { isGuest } = useAuth();
  const { markSeasonAsWatched, planiIsaretle, unwatchSeason, rewatchSeason } = useLibraryActions();
  const [menuGorunur, setMenuGorunur] = useState(false);
  // Menü açıldığı andaki önceki-sezon planı (ilerleme o an mağazadan okunur).
  const [menuOncekiler, setMenuOncekiler] = useState<IsaretlemePlani[]>([]);
  // M420 — katalog, yayınlanmış bölüm numaralarını ilerleme kaydından önce bilir.
  // İlk işaretlemede kayıt 2-3 sn sonra geldiğinden önceki bölüm sorusu kataloğu kullanır.
  const bolumler: { number?: number; first_aired?: string | null }[] = season.episodes || [];
  const yayinlanan = useMemo(() => bolumler
    .filter((b) => bolumYayinlandiMi(b, season.aired_episodes || 0))
    .map((b) => b.number)
    .filter((n): n is number => typeof n === 'number'), [season.episodes, season.aired_episodes]);

  // 🔴 M421 (denetim F) — dönen simge yok, iyimser durum doğru; çift basış görünmez kilitle.
  const mesgul = useRef(false);
  const calistir = async (is: () => Promise<any>) => {
    if (mesgul.current || !yayinlanan.length) return;
    mesgul.current = true;
    const guncel = oturumKorumasiniAl();
    try {
      await is();
    } catch (e) {
      console.error(e);
      if (guncel()) notify(t('common:error'), t(akisYazimHataAnahtari(e) ?? 'media:seasonMarkError'));
    } finally {
      mesgul.current = false;
    }
  };

  // İlerleme basma ANINDA okunur (abonelik yok: yüzlerce satırı yeniden çizerdi).
  const oncekiler = () => (season.number > 0
    ? oncekiSezonPlani(useLibraryStore.getState().showProgressMap[showTraktId], season.number, tumSezonlar)
    : []);

  const sezonOzeti = () => sezonIzlemeOzeti(useLibraryStore.getState().showProgressMap[showTraktId], season.number);

  const menuyuKapat = () => setMenuGorunur(false);

  const tekrarIzle = () => {
    menuyuKapat();
    calistir(() => rewatchSeason(showTraktId, season.number, showMedia, iskeletSezonlar));
  };

  const sezonuGeriAl = async () => {
    if (!yayinlanan.length) return;
    const guncel = oturumKorumasiniAl();
    menuyuKapat();
    // Bölüm/film onayıyla aynı: kaç izleme kaydının silineceği yazılır (tekrarlar dahil).
    const onay = await confirmAsync(
      t('unwatchSeasonTitle'),
      t('unwatchSeasonMsg', { season: seasonLabel, count: sezonOzeti().izleme }),
      t('common:delete', 'Geri Al'),
      t('common:cancel', 'Vazgeç'),
    );
    if (onay && guncel()) calistir(() => unwatchSeason(showTraktId, season.number));
  };

  const oncekileriIsaretle = () => {
    const plan = menuOncekiler;
    menuyuKapat();
    if (plan.length) calistir(() => planiIsaretle(showTraktId, plan, showMedia, iskeletSezonlar));
  };

  const sezonDugmesi = async () => {
    if (mesgul.current || !season.episodes?.length) return;
    if (!yayinlanan.length) {
      notify(t('seasonNotAiredTitle'), t('seasonNotAiredMsg', { season: seasonLabel }));
      return;
    }
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }
    const guncel = oturumKorumasiniAl();
    const onceki = oncekiler();

    if (isSeasonWatched) {
      setMenuOncekiler(onceki);
      setMenuGorunur(true);
      return;
    }

    const yayinlanmamis = bolumler.length - yayinlanan.length;
    // 1.0.1 Dal 5: izlenmiş bölüm yeniden gönderilmez — sunucuda sahte tekrar (`2x`) olurdu.
    // Onay metinleri hep yeni yazılacak sayıyı (`izlenmemis`) söyler: hiç izlenmemiş sezonda
    // «N bölümün tamamı», yarım sezonda «kalan N bölüm».
    const { izlenen } = sezonOzeti();
    const izlenmemis = yayinlanan.filter((n) => !izlenen.has(n));

    // Yalnız bu sezon: hepsi yayınlandıysa sezon-düzeyi istek (o da yalnız izlenmemişleri yazar),
    // değilse yalnız yayınlanmış izlenmemişler.
    const buSezon = () => (yayinlanmamis > 0
      ? planiIsaretle(showTraktId, [{ sezon: season.number, bolumler: izlenmemis }], showMedia, iskeletSezonlar)
      : markSeasonAsWatched(showTraktId, season.number, showMedia, iskeletSezonlar));

    if (onceki.length > 0) {
      const secim = await chooseAsync(
        t('markSeasonTitle'),
        t('markSeasonWithPrevMsg', { count: izlenmemis.length, prev: planToplami(onceki) }),
        t('common:markPreviousToo'),
        t('markOnlyThisSeason'),
      );
      if (!guncel()) return;
      if (secim === 'primary') {
        const plan = [...onceki, { sezon: season.number, bolumler: izlenmemis }];
        calistir(() => planiIsaretle(showTraktId, plan, showMedia, iskeletSezonlar));
      } else if (secim === 'secondary') {
        calistir(buSezon);
      }
      return;
    }

    const onay = await confirmAsync(
      t('markSeasonTitle'),
      yayinlanmamis > 0
        ? t('markSeasonPartialMsg', { count: izlenmemis.length, unaired: yayinlanmamis })
        : t(izlenen.size > 0 ? 'markSeasonRemainingMsg' : 'markSeasonMsg', { season: seasonLabel, count: izlenmemis.length }),
      t('markAsWatched'),
      t('common:cancel', 'Vazgeç'),
      { destructive: false },
    );
    if (onay && guncel()) calistir(buSezon);
  };

  return {
    sezonDugmesi,
    yayinlanan,
    menuGorunur: yayinlanan.length > 0 && menuGorunur,
    menuyuKapat,
    tekrarIzle,
    sezonuGeriAl,
    /** Menüde «Önceki Sezonları İşaretle» satırı için: kaç bölüm (0 = satır yok). */
    menuOncekiSayisi: planToplami(menuOncekiler),
    oncekileriIsaretle,
  };
}
