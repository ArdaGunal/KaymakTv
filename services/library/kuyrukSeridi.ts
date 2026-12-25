/**
 * v1.0.4 · P2 · Kalıcı kuyrukların bekleme saati. Bir şerit = tek hedefe (KaymakTV ya da Trakt) giden sıralı iş.
 *
 *   gecici  ağ hatası, 5xx, 401…     aralık büyür, tavanlı; ağ geri gelince ya da «Tekrar dene»de hemen denenir
 *   sinir   429 / 503                Retry-After (en az 30 sn); «Tekrar dene»de hemen denenir
 *   kilit   423 (Trakt hesabı kilitli) ya da yenilenen erişim de 401   1 → 6 → 24 saat; yalnız yeni girişte sıfırlanır
 */
const SN = 1000, DK = 60 * SN, SAAT = 60 * DK;
export const GECICI_ARALIKLARI_MS = [5 * SN, 30 * SN, DK, 2 * DK, 5 * DK];
export const KILIT_ARALIKLARI_MS = [SAAT, 6 * SAAT, 24 * SAAT];

export type Bekleme = {
  tur: 'gecici' | 'sinir' | 'kilit';
  /** Bu andan önce denenmez (ms). */
  sonra: number;
  /** Başarıya kadar art arda hata ve kilit sayısı. */
  hata: number;
  kilit: number;
  durum?: number;
  /** 401'den sonra erişim yenilendi; bir 401 daha gelirse yenilemek çözüm değildir. */
  tazelendi?: boolean;
};

const adim = (araliklar: number[], sayi: number) => araliklar[Math.min(sayi, araliklar.length) - 1];

function istenenBekleme(error: any, simdi: number): number | null {
  const ham = error?.response?.headers?.['retry-after'];
  const saniye = Number(ham);
  const ms = Number.isFinite(saniye) ? saniye * SN : Date.parse(ham) - simdi;
  return Number.isFinite(ms) ? ms : null;
}

/** SAF — hatadan sonraki bekleme. */
export function sonrakiBekleme(onceki: Bekleme | null, error: any, simdi: number): Bekleme {
  const durum: number | undefined = error?.response?.status;
  const hata = (onceki?.hata ?? 0) + 1;
  const tazelendi = onceki?.tazelendi;
  const ortak = { hata, durum, kilit: onceki?.kilit ?? 0, ...(tazelendi && { tazelendi }) };
  if (durum === 423 || (durum === 401 && tazelendi)) {
    const kilit = ortak.kilit + 1;
    return { ...ortak, tur: 'kilit', kilit, sonra: simdi + adim(KILIT_ARALIKLARI_MS, kilit) };
  }
  const artan = adim(GECICI_ARALIKLARI_MS, hata);
  if (durum === 429 || durum === 503) {
    const istenen = istenenBekleme(error, simdi) ?? (durum === 503 ? 30 * SN : DK);
    return { ...ortak, tur: 'sinir', sonra: simdi + Math.max(30 * SN, istenen, artan) };
  }
  return { ...ortak, tur: 'gecici', sonra: simdi + artan };
}

/** SAF — diskten okunan kilit beklemesi. Bozuk kayıt yok sayılır; saat geri alınmışsa bekleme 24 saati geçmez. */
export function beklemeyiOku(ham: unknown, simdi: number): Bekleme | null {
  const b = ham as Bekleme | null | undefined;
  if (!b || typeof b !== 'object' || !Number.isFinite(b.sonra) || !Number.isInteger(b.kilit) || b.kilit < 1) return null;
  return { tur: 'kilit', kilit: b.kilit, hata: b.kilit, sonra: Math.min(b.sonra, simdi + adim(KILIT_ARALIKLARI_MS, b.kilit)),
    ...(Number.isInteger(b.durum) && { durum: b.durum }), ...(b.tazelendi === true && { tazelendi: true }) };
}

type Secenek = {
  calis: () => Promise<void>;
  basarili?: () => void;
  /** Bekleme kurulduktan sonra çağrılır. */
  hata: (error: any, bekleme: Bekleme) => void;
  /** Bekleme değişti (kalıcı saklama ve ekran için). */
  degisti?: (bekleme: Bekleme | null) => void;
};

export function kuyrukSeridi({ calis, basarili, hata, degisti }: Secenek) {
  let bekleme: Bekleme | null = null;
  let surum = 0;
  let kosan = -1;
  const yaz = (yeni: Bekleme | null) => {
    if (bekleme === yeni) return;
    bekleme = yeni;
    degisti?.(yeni);
  };
  const bekliyor = () => !!bekleme && Date.now() < bekleme.sonra;
  const hemen = (...turler: Bekleme['tur'][]) => {
    if (bekleme && turler.includes(bekleme.tur)) bekleme = { ...bekleme, sonra: 0 };
  };
  return {
    dene() {
      // Aynı turun hatası bir kez sayılsın: süren tur varken ikinci dinleyici eklenmez.
      if (kosan === surum || bekliyor()) return;
      const benim = kosan = surum;
      void calis().then(() => {
        if (benim !== surum) return;
        kosan = -1;
        yaz(null);
        basarili?.();
      }, (error) => {
        if (benim !== surum) return;
        kosan = -1;
        const yeni = sonrakiBekleme(bekleme, error, Date.now());
        yaz(yeni);
        hata(error, yeni);
      });
    },
    bekliyor,
    bekleme: () => bekleme,
    /** Süren turun sonucu artık sayılmaz; bekleme KALIR (belge yenilenince kuyruk aynı sahiple yeniden başlar). */
    durdur() { surum++; kosan = -1; },
    /** Yeni giriş ya da sahip değişimi: temiz sayfa (varsa diskteki kilitle). */
    kur(yeni: Bekleme | null) { bekleme = yeni; },
    agGeldi: () => hemen('gecici'),
    elleDene: () => hemen('gecici', 'sinir'),
    /** Erişim yenilendi: 401 beklemesi bir kez kalkar; yenisi de 401 alırsa sıradaki deneme kilit aralığında. */
    erisimYenilendi() {
      if (bekleme?.durum === 401 && !bekleme.tazelendi) bekleme = { ...bekleme, sonra: 0, tazelendi: true };
    },
  };
}

/** Bağlantı koptuktan sonra geri geldiyse `true`. İlk olay ve wifi/hücresel geçişi dönüş sayılmaz. */
export function agDonusu() {
  let koptu = false;
  return (bagli: boolean): boolean => {
    const dondu = bagli && koptu;
    koptu = !bagli;
    return dondu;
  };
}
