import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  fetchKaymakProfile,
  KaymakAramaHatasi,
  type KaymakProfil,
} from '../../../services/api/kaymakSocial';
import { useAuth } from '../../../context/AuthContext';
import type { ProfilKimligi } from '../../../components/profile/ProfileHeader';
import { type PublicProfileError } from './usePublicProfile';
import { takipMutasyonNesli, useFollowStore } from '../../../store/followStore';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';

/**
 * Başkasının profili için KİMLİK — Faz T · T3.3 (M338).
 *
 * ==========================================================================
 * 🪪 KİMLİK BİZDEN, ZENGİNLEŞTİRME TRAKT'TAN
 * ==========================================================================
 * ⛔ ESKİDEN profil ekranının TAMAMI Trakt profiline bağlıydı
 * (`usePublicProfile(slug)`), ve bu üç ayrı hata üretiyordu:
 *
 *   1. Trakt profili gelmezse ekran "Bu kullanıcı bulunamadı" çiziyordu.
 *      Google-only kullanıcının Trakt profili YOK → profili HİÇ açılmıyordu,
 *      takip düğmesi de o dalın içinde kalıyordu.
 *   2. Takipçi/takip SAYILARI Trakt'tandı → bizim grafta takip edince sayı
 *      değişmiyordu.
 *   3. 🔴 Rota parametresi M337'den beri KaymakTV `username`'i. Trakt
 *      okumaları onunla yapılınca (a) `ArdaGnl`≠`ardagnl`,
 *      `esrakilinc515_45f919`≠`esrakilinc515-45f919` gibi farklarda BOŞ
 *      gelir — ölçüldü, 6 gerçek kullanıcının 5'i; (b) Trakt'ta AYNI ADDA
 *      BAŞKA BİRİ varsa onun verisi bu kişinin profilinde gösterilirdi.
 *
 * ✅ Artık kimlik + sayılar + ilişki `/social/profile`'dan geliyor. Trakt
 * YALNIZCA sunucunun döndürdüğü GERÇEK `traktSlug` ile ve yalnızca VARSA
 * okunuyor; o okuma düşerse ekran BLOKLANMIYOR (isim/biyografi boş kalır).
 *
 * 🔴 Çağıran, takip düğmesine `kaymakProfil.profile.userId` DIŞINDA hiçbir şey
 * vermemeli — `useFollowState`'in iki parametresi de `string | null`, tip
 * sistemi yanlış kimliği YAKALAMAZ (M337).
 */
export function usePublicProfileIdentity(username: string | null) {
  const { isGuest } = useAuth();
  const [kaymakProfil, setKaymakProfil] = useState<KaymakProfil | null>(null);
  const [kaymakYukleniyor, setKaymakYukleniyor] = useState(true);
  const [kaymakHata, setKaymakHata] = useState<PublicProfileError | null>(null);
  // Odaktayken oturum değişirse (çıkış, misafir ↔ üye, `benKimliginiDogrula` hesap düzeltmesi)
  // etki yeni kuşakla yeniden kurulur ve profil BİR KEZ yeniden okunur.
  const [kusak, setKusak] = useState(oturumKusagi);

  // Ekrandaki kimliğin sahibi. Aynı kişiye geri dönülünce (yapım sayfasından
  // «geri», uygulamaya dönüş) profil ekranda kalır, arkada sessizce tazelenir:
  // eskiden her dönüşte iskelet çiziliyor, sekme ve kaydırma yeri kayboluyordu.
  // MISAFIR-1B I-e: sahip OTURUMLA birlikte tutulur (`kuşak:ad`). Misafir → üye → başka
  // üye geçişinden sonra öncekinin gördüğü profil (ilişki, gizli bio) «aynı kişi» sayılıp
  // sessizce ekranda kalmaz.
  const ekrandaki = useRef<string | null>(null);
  const tazeleRef = useRef<() => Promise<void>>(async () => {});

  useFocusEffect(useCallback(() => {
    const sahip = () => oturumKusagi() + ':' + username;
    // Profilden profile geçişte ÖNCEKİ kişinin kimliği bir an bile kalmasın —
    // o arada takip düğmesi eski `userId`'yi hedefleyebilirdi.
    if (ekrandaki.current !== sahip()) {
      ekrandaki.current = null;
      setKaymakProfil(null);
      setKaymakHata(null);
    }
    if (!username) {
      setKaymakYukleniyor(false);
      return;
    }
    let cancelled = false;
    let sonIstek = 0;
    const tazele = () => {
      const istekNo = ++sonIstek;
      const baslangicNesli = takipMutasyonNesli();
      const istekSahibi = sahip();
      const sessiz = ekrandaki.current === istekSahibi;
      if (!sessiz) {
        setKaymakYukleniyor(true);
        setKaymakHata(null);
      }
      return fetchKaymakProfile(username)
        .then(async (p) => {
          if (cancelled || istekNo !== sonIstek) return;
          // M434: gizlilik kilidi taze /profile ilişkisini, düğme ise TTL'li
          // /graph kopyasını okuyordu. Kabul edilmiş istek "bekliyor" kalıyordu.
          // MISAFIR-1B I-c: misafirin takip deposu yok; misafir yanıtı (`iliski:'yok'`) depoya yazılmaz.
          if (!isGuest) {
            await useFollowStore.getState().applyProfileConnection(
              p.profile.userId,
              p.iliski === 'takip' ? 'following' : p.iliski === 'bekliyor' ? 'pending' : 'none',
              baslangicNesli,
            );
          }
          if (cancelled || istekNo !== sonIstek) return;
          ekrandaki.current = istekSahibi;
          setKaymakProfil(p);
        })
        .catch((e) => {
          if (cancelled || istekNo !== sonIstek) return;
          const tur = e instanceof KaymakAramaHatasi ? e.tur : 'genel';
          // Ne belge ne misafir kipi (çıkış sürüyor): istek atılmadı, hata ekranı da yok.
          if (tur === 'oturum_yok') return;
          console.warn('[PublicProfile] Kaymak kimliği çözülemedi:', e);
          // Bağlantı hatası eldeki profili silmez. Kişi artık yoksa ya da bana
          // kapandıysa (engel) eski bilgi ekranda KALAMAZ.
          if (sessiz && tur !== 'bulunamadi' && tur !== 'yetki') return;
          ekrandaki.current = null;
          setKaymakProfil(null);
          // Misafir ucu henüz yayında olmayan Worker profili yalnız üyeye veriyor (400, belge
          // yok): misafire «yüklenemedi» demek yanlış olur. MISAFIR-1B Worker'ı yayına girince
          // bu dala kendiliğinden düşülmez.
          const girisIster = isGuest && (tur === 'yetki' || (e?.neden as any)?.response?.status === 400);
          setKaymakHata(tur === 'bulunamadi' ? 'not_found' : girisIster ? 'giris_gerekli' : 'generic');
        })
        .finally(() => {
          if (!cancelled && istekNo === sonIstek) setKaymakYukleniyor(false);
        });
    };
    tazeleRef.current = tazele;
    void tazele();
    let oncekiDurum = AppState.currentState;
    const abonelik = AppState.addEventListener('change', (durum) => {
      if (durum === 'active' && oncekiDurum !== 'active') void tazele();
      oncekiDurum = durum;
    });
    // MISAFIR-1B I-e: oturum değişince (çıkış, misafir ↔ üye, hesap değişimi) önceki oturumun
    // profili ekrandan hemen kalkar, yoldaki yanıtı yazılmaz; `kusak` değişince etki yeniden
    // kurulur ve yeni oturumla bir kez okunur (sahip farklı: sessiz tazeleme sayılmaz). Okuma
    // belgeyi çıkış/giriş yazımlarının ARDINDAN okur (`kaymakSocial` → `oturumDiskIsi`).
    const kusakAboneligi = onOturumKusagiDegisti(() => {
      sonIstek++;
      ekrandaki.current = null;
      setKaymakProfil(null);
      setKaymakHata(null);
      setKaymakYukleniyor(true);
      setKusak(oturumKusagi());
    });
    return () => {
      cancelled = true;
      abonelik.remove();
      kusakAboneligi();
    };
  }, [username, isGuest, kusak]));

  // Misafir izleme verisi görmez (K-39): kimlik bütün ekranlar için BURADA kapanır.
  const traktSlug = isGuest ? null : kaymakProfil?.profile.traktSlug ?? null;
  // PROFIL-AD-01 (M519): Trakt profili artık ÇEKİLMİYOR — tek kullanımı açıklama yedeğiydi.

  const profile: ProfilKimligi | null = kaymakProfil
    ? {
        username: kaymakProfil.profile.username,
        // 🪪 §C24 · `053` — AD VE FOTOĞRAF YALNIZCA BİZDEN (2026-09-18).
        // ⛔ Eskiden ikisi de bizde yoksa Trakt'ınkine düşüyordu. Artık Worker
        // Trakt'taki ad/fotoğrafı ilk istekte bir kez kopyalıyor; kullanıcı
        // fotoğrafını KALDIRDIYSA bizdeki `null` gerçektir — Trakt'ınkini
        // göstermek kaldırmayı başkasının ekranında geri almak olurdu (K3).
        // Bedeli: deploy'dan sonra uygulamayı henüz açmamış bir Trakt'lı
        // kullanıcı, açana kadar harfli daire ve yalnızca @adıyla görünür.
        name: kaymakProfil.profile.displayName ?? null,
        // PROFIL-AD-01 (M519, kullanıcı 2026-10-15): açıklama YALNIZ bizden. Trakt'ın
        // `about`'una DÜŞÜLMEZ — *«Bizde açıklama boşsa ekranda da boş kalacak; Trakt'tan
        // kesinlikle metin çekilmeyecek.»* (Silinen açıklamanın Trakt'tan geri gelmesi de biter.)
        about: kaymakProfil.profile.bio ?? null,
        images: kaymakProfil.profile.avatarUrl
          ? { avatar: { full: kaymakProfil.profile.avatarUrl } }
          : undefined,
      }
    : null;

  return {
    kaymakProfil,
    profile,
    followersCount: kaymakProfil?.followersCount ?? 0,
    /** Sayının ölçüldüğü andaki ilişki; ekran `gosterilenTakipci` ile düğmeyle eşitler. */
    takipIliskisi: kaymakProfil?.iliski ?? null,
    followingCount: kaymakProfil?.followingCount ?? 0,
    isPrivate: kaymakProfil?.profile.isPrivate ?? false,
    /**
     * 🔒 §C29 (M409) — gizli hesap + takipçi değil + kendi profili değil.
     * `true` ise ekran sekmeleri KİLİTLER ve kütüphane/aktivite için HİÇ istek
     * atmaz. Kullanıcı gözlemi: *"hesabı gizliye almama rağmen takip etmediğim
     * kişiler profilimi ve akışı her yeri görüyor."* Sebep: Diziler/Filmler
     * sekmeleri Trakt'ın açık API'sinden okunuyor ve BİZİM gizlilik ayarımızı
     * bilmiyor (Trakt gizliliği yönettiği dönemin kalıntısı). Aktivite 057'yle
     * zaten boş dönüyordu; kilit ikisini birden kapatıyor.
     * Yükleme sürerken (`kaymakProfil` yok) kilit YOK — sekmeler de boş ve
     * hook'lar `null` kimlikle istek atmıyor.
     */
    gizliKilitli:
      !!kaymakProfil &&
      !!kaymakProfil.profile.isPrivate &&
      !kaymakProfil.kendisi &&
      kaymakProfil.iliski !== 'takip',
    /** Açıklama var mı? M519'dan beri gösterilen açıklama HER ZAMAN bizim (raporlanabilir). */
    bioBizden: !!kaymakProfil?.profile.bio,
    /** Trakt okumalarının TEK geçerli anahtarı. `null` = Trakt verisi yok. */
    traktSlug,
    // Kimlik tamamen bizden (M519) — Trakt isteği beklenmez.
    isLoading: kaymakYukleniyor,
    error: kaymakHata,
    /** Aşağı çekip yenileme: ekrandaki profil silinmeden tazelenir. */
    yenile: useCallback(() => tazeleRef.current(), []),
  };
}
