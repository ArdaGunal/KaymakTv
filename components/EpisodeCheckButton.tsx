import { akisYazimHataAnahtari } from '../features/feed/services/akisYazimHatasi';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import React, { useRef, useState } from 'react';
import { TouchableOpacity, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { chooseAsync, notify } from '../utils/confirmDialog';
import { Check } from './icons';
import { useLibraryActions } from '../context/LibraryContext';
import { useLibraryStore } from '../store/useLibraryStore';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { atlananPlan, planToplami, planTekBolumMu, SezonListesi, IsaretlemePlani } from '../utils/atlananBolumler';
import { duyurulanBolumAni } from '../utils/duyurulanBolum';
import { useBitisAniStore } from '../store/bitisAniStore';
import { ISARET_KILIDI_MS, useBolumSeridiStore } from '../store/bolumSeridiStore';
import { bolumIzlendiMi, kalanBolum, seritMetni } from '../utils/bolumSeridi';
import { duyuruyuIptal, duyuruyuPlanla } from '../utils/ekranOkuyucu';

interface EpisodeCheckButtonProps {
  traktId: number;
  season: number;
  episode: number;
  /** 🆕 M420 — sezonda VAR OLAN (ve yayınlanmış) bölüm numaraları. Verilirse
   *  "öncekileri de işaretle" sorusu ilerleme kaydının yüklenmesini BEKLEMEZ. */
  sezonBolumleri?: number[];
  /** 🆕 M421 — dizinin TÜM sezonlarının yayınlanmış bölüm numaraları.
   *  "Öncekileri de işaretle" artık ÖNCEKİ SEZONLARI da kapsıyor. */
  tumSezonlar?: SezonListesi[];
  /** 🆕 M421 — dizi nesnesi: ilk işaretlemede "izlenenler"e eklemek için. */
  showMedia?: any;
  /** 🆕 M422 — ham sezon verisi: ilerleme kaydı yokken iyimser iskelet
   *  (aksi hâlde çok bölümlü planda ekran sunucu turunu bekliyordu). */
  iskeletSezonlar?: any[];
  /** Takip kartları: kart hemen sıradaki bölüme geçer, «izlendi» bilgisini alt şerit
   *  verir (`store/bolumSeridiStore.ts`). Sezon listesi vermez, eskisi gibi kalır. */
  serit?: boolean;
  /** Masaüstü web kartı: düğmenin boyu/rengi ve ekran okuyucu adı. Verilmezse hiçbir şey değişmez. */
  style?: StyleProp<ViewStyle>;
  etiket?: string;
}

// Checkmark'ın ekranda kalma süresi: göze çarpacak kadar, beklemeyi
// hissettirmeyecek kadar kısa. Ağ isteği bunu artık BLOKLAMAZ — arka planda
// paralel yürür. Şeritli kartta yeşil yok; süreyi dizi kilidi (`ISARET_KILIDI_MS`) tutar.
const SUCCESS_HOLD_MS = 550;

export default function EpisodeCheckButton({
  traktId,
  season,
  episode,
  sezonBolumleri,
  tumSezonlar,
  iskeletSezonlar,
  showMedia,
  serit = false,
  style,
  etiket,
}: EpisodeCheckButtonProps) {
  const [isSuccess, setIsSuccess] = useState(false);
  const [isFinishedLocal, setIsFinishedLocal] = useState(false);
  // Dizi kilidi: aynı dizinin bütün kartlarında düğme sönük durur. Seyrek değişen küçük depo.
  const kilitli = useBolumSeridiStore((s) => serit && !!s.kilitler[traktId]);
  const busyRef = useRef(false);
  const requestIdRef = useRef(0);
  // Store aboneliği YOK: bu buton listedeki her kartta var; abone olsaydı her
  // store değişimi yüzlerce butonu yeniden çizerdi. Aksiyonlar abonesiz hook'tan,
  // progress ise yalnızca basılma ANINDA getState() ile okunur.
  const { markEpisodeAsWatched, planiIsaretle } = useLibraryActions();
  const { isGuest } = useAuth();
  const { t } = useTranslation(['media', 'common']);

  // ESKİ SORUN: checkmark ancak 2 SIRALI ağ isteği (tarihçeye ekleme +
  // ilerleme yenileme) tamamen bitince gösteriliyordu; üstüne 1.6 sn sabit
  // bekleme de eklenince marathon izlerken her bölümde saniyelerce bekleniyordu.
  // M439: yalnız kısa YEREL disk ACK'i beklenir; ardından iyimser tik gösterilir.
  // Worker/Trakt senkronizasyonu arka planda sürer. Kapanışta bu günlük tekrar
  // oynatılır; ACK öncesindeki başarısız disk yazması başarı sayılmaz.
  const performCheckIn = (plan: IsaretlemePlani[] | null) => {
    if (busyRef.current) return;
    if (serit && !useBolumSeridiStore.getState().kilitle(traktId)) return;
    busyRef.current = true;
    const guncel = oturumKorumasiniAl();
    const myRequestId = ++requestIdRef.current;
    // M439: başlangıç kilidi disk ACK'ine kadar; yeşil sonra gösterilir.
    const serbestBirak = () => {
      if (requestIdRef.current !== myRequestId) return;
      setIsSuccess(false);
      busyRef.current = false;
    };

    const mutationPromise = plan
      ? planiIsaretle(traktId, plan, showMedia, iskeletSezonlar)
      : markEpisodeAsWatched(traktId, season, episode, showMedia, iskeletSezonlar);

    mutationPromise
      .then((newProgress) => {
        if (!guncel()) return;
        // M439: mutasyon artık YEREL KALICI ACK verir; ağ turu beklenmez.
        // Günlük setItem tamamlanmadan yeşil başarı gösterme.
        if (requestIdRef.current !== myRequestId) return;
        if (serit) useBolumSeridiStore.getState().kilidiBirak(traktId, ISARET_KILIDI_MS);
        else setIsSuccess(true);
        // Bu noktada ilerleme mağazaya yazılmış ve kalıcı tik çizilmiş olur.
        setTimeout(serbestBirak, SUCCESS_HOLD_MS);
        // 🔴 M418: `newProgress` NULL olabilir — `kaymakIlerlemeTazele`
        // sunucu düşerse/boş dönerse mağazadaki değeri döndürüyor ve dizinin
        // İLK işaretlemesinde o değer yok. Null'ı "sıradaki bölüm yok" diye
        // okumak, tek bölüm işaretleyen kullanıcıya "dizi bitti" göstermek ve
        // düğmeyi kalıcı kilitlemek demekti.
        // 2.6.8 KUTLAMA-01: duyurulmuş (Yaklaşanlar'daki) bir sonraki bölüm varsa dizi
        // bitmemiştir — ne bitiş anı ne kilit (`next_episode` yalnız yayınlanmış
        // bölümü gösterir, bkz. `utils/duyurulanBolum.ts`).
        // 2.6.8 BITIS-01: pencere yok — kart listede yerinde mavi «bitti» olur
        // (`store/bitisAniStore.ts`); eskiden ekran ekran geri çağrı + panel vardı.
        // Duyurulmuş bölüm varsa aynı an «Yeni bölüm X gün sonra» der (kilit yok).
        if (newProgress && !newProgress.next_episode && !newProgress.catalogIncomplete) {
          const { calendarShows, calendarSeasonsMap } = useLibraryStore.getState();
          const sonraki = duyurulanBolumAni(traktId, { progress: newProgress, calendarShows, calendarSeasonsMap });
          if (sonraki === null) {
            setIsFinishedLocal(true);
            useBitisAniStore.getState().bitir('show', traktId);
          } else {
            useBitisAniStore.getState().bitir('show', traktId, { sonraki });
          }
          // Bitiş anı kendi görünümünü çizer; önceki işaretlemenin şeridi üstüne binmesin.
          if (serit) {
            useBolumSeridiStore.getState().birak(traktId);
            duyuruyuIptal(`serit:${traktId}`);
          }
        } else if (serit) {
          const kayit = useBolumSeridiStore.getState().goster(traktId, {
            season, episode, adet: plan ? planToplami(plan) : 1, kalan: kalanBolum(newProgress),
          });
          duyuruyuPlanla(`serit:${traktId}`, seritMetni(t, kayit));
        }
      })
      .catch((error) => {
        console.error(error);
        if (guncel()) notify(t('common:error'), t(akisYazimHataAnahtari(error) ?? 'media:episodeMarkError'));
        // Bu tepki hâlâ güncelse (üstüne yeni bir dokunuş binmediyse) iyimser
        // görünümü geri al. Aksi halde daha yeni bir işlemi bozmamak için dokunma.
        // Kilit yalnız bu hesabınsa açılır (hesap değişince depo zaten boşalmıştır).
        if (serit && guncel()) useBolumSeridiStore.getState().kilidiBirak(traktId, 0);
        serbestBirak();
      });

  };

  const handleCheckIn = () => {
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      return;
    }

    if (busyRef.current || isSuccess || isFinishedLocal) return;

    // 🔴 M418 — atlananlar SEZON LİSTESİNDEN hesaplanır, `1..N-1` döngüsüyle
    // DEĞİL. Eski hâl, numaraları kesintisiz sanıp olmayan bölümleri
    // işaretlemeye çalışıyordu (canlı hata: 21020 S5'te yalnız 19-21 var).
    // 🔴 M421 — plan ÖNCEKİ SEZONLARI da kapsar (ürün kararı: 2. sezona
    // geçen kullanıcı 1. sezonu bitirmiştir). Evren önce ekranın listesi,
    // yoksa ilerleme kaydı; hiçbiri yoksa yalnız bu bölüm.
    const progress = useLibraryStore.getState().showProgressMap[traktId];
    if (serit) {
      // Takip kartı hep SIRADAKİ bölümü gösterir. Kart henüz sıradakine geçmeden (ya da
      // başka bölüme taşınıp yeniden kurulurken) gelen dokunuş eski bölüme ikinci kez yazmasın.
      const { kayitlar, kilitler, kayiyor } = useBolumSeridiStore.getState();
      if (kilitler[traktId] || kayiyor) return;
      const son = kayitlar[traktId];
      const izlendi = bolumIzlendiMi(progress, season, episode);
      if (izlendi || (izlendi === null && son?.season === season && son.episode === episode)) return;
    }
    const evren: SezonListesi[] | null = tumSezonlar
      || (sezonBolumleri ? [{ sezon: season, bolumler: sezonBolumleri }] : null);
    const plan = atlananPlan(progress, season, episode, evren);

    if (planTekBolumMu(plan, season, episode)) {
      performCheckIn(null);
      return;
    }

    // 🔴 SAYI GÖSTERİLİYOR: geri alması zor bir toplu işlem tek dokunuşla
    // yapılıyor; kullanıcı kaç bölüm işaretleyeceğini ONAYDAN ÖNCE görmeli.
    const toplam = planToplami(plan);
    const sezonSayisi = plan.length;
    // GORSEL-01: uygulamanın koyu kutusu. Dışarı dokunma / geri tuşu = hiçbir şey
    // işaretleme (eski yerel Alert Android'de kapatılamıyordu).
    const guncel = oturumKorumasiniAl();
    void chooseAsync(
      t('skippedEpisodesTitle'),
      sezonSayisi > 1
        ? t('skippedEpisodesMsgCokSezon', { count: toplam, seasons: sezonSayisi })
        : t('skippedEpisodesMsgSayili', { count: toplam }),
      t('common:markPreviousToo'),
      t('markOnlyThisEpisode', 'Yalnızca Bu Bölüm')
    ).then((secim) => {
      if (!guncel()) return;
      if (secim === 'primary') performCheckIn(plan);
      else if (secim === 'secondary') performCheckIn(null);
    });
  };

  return (
    <TouchableOpacity
      {...(etiket ? { accessibilityRole: 'button' as const, accessibilityLabel: etiket } : null)}
      style={[style ? [styles.checkButton, style] : styles.checkButton, isSuccess && styles.checkButtonSuccess, kilitli && styles.kilitli]}
      onPress={handleCheckIn}
      // Şeritli kartta düğme «disabled» olmaz: olsaydı kilit süresindeki dokunuş alttaki
      // karta düşer ve sayfa açardı. Kilit `handleCheckIn` içinde.
      disabled={!serit && (isSuccess || isFinishedLocal)}
      hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
    >
      <Check size={20} color={kilitli ? 'rgba(255, 255, 255, 0.4)' : '#ffffff'} strokeWidth={3} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  checkButton: {
    width: 36,
    height: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkButtonSuccess: {
    backgroundColor: '#10b981',
  },
  // Saydamlık değil renk: TouchableOpacity basıştan sonra `opacity`yi kendisi yazar.
  kilitli: { backgroundColor: 'rgba(255, 255, 255, 0.04)' },
});
