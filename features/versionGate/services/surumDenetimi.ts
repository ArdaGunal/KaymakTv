import { oturumIciKarar, surumKarari, type SurumKarari, type SurumOnbellegi } from './surumKarari';

/**
 * Zorunlu güncelleme denetleyicisi (K-71). React'siz; `useVersionGate` ince kabuğudur.
 *  - Açılış AĞI BEKLEMEZ (M458): karar cihazdaki kayıtla verilir, sunucu arkada sorulur.
 *  - Engel yalnız açılışta ve arka plandan dönüşte gelir; kullanım sürerken ekran kesilmez
 *    (2.6.5 madde 8). Dönüşte önce eldeki sınır uygulanır, sonra gerekiyorsa sunucuya sorulur.
 *  - FAIL-OPEN: ağ/RLS/satır hatası kimseyi engellemez, kayıtlı geçerli sınır ise ağ yokken de geçerlidir.
 *  - Kullanım sırasında öğrenilen sınır kaydedilir; o ana kadar zorunlu bant görünür (`useSoftUpdate`).
 */
export const EN_AZ_ARKA_PLAN_MS = 15000;
export const EN_AZ_ARALIK_MS = 15 * 60 * 1000;
/** Dönüş yanıtı bundan geç gelirse kişi artık kullanıyordur; engel sonraki dönüşe kalır. */
export const DONUS_ENGEL_PENCERESI_MS = 3000;

type Durum = SurumKarari | { durum: 'checking' };
type Abone = (durum: Durum) => void;

interface Bagimliliklar {
  simdi: () => number;
  oku: () => Promise<SurumOnbellegi | null>;
  yaz: (kayit: SurumOnbellegi) => Promise<void>;
  sil: () => Promise<void>;
  getir: (kaynak: 'acilis' | 'donus') => Promise<SurumOnbellegi | null>;
  kurulu: number | null;
}

export function surumDenetimi({ simdi, oku, yaz, sil, getir, kurulu }: Bagimliliklar) {
  let durum: Durum = { durum: 'checking' };
  let sinir: SurumOnbellegi | null = null;
  let baslangic: Promise<void> | null = null;
  let sonDeneme: number | null = null;
  let istekSuruyor = false;
  let onde = true;
  let arkaPlan: { baslangic: number; bitis?: number } | null = null;
  let arkaPlanSayisi = 0;
  const aboneler = new Set<Abone>();

  function uygula(karar: SurumKarari) {
    durum = karar;
    for (const abone of aboneler) abone(durum);
  }

  async function sorgula(donusAni?: number) {
    const sorguArkaPlanSayisi = arkaPlanSayisi;
    sonDeneme = simdi();
    istekSuruyor = true;
    try {
      const yeni = await getir(donusAni === undefined ? 'acilis' : 'donus');
      if (!yeni) return;
      sinir = yeni;
      const gecen = donusAni === undefined ? -1 : simdi() - donusAni;
      const hemen = onde && sorguArkaPlanSayisi === arkaPlanSayisi
        && gecen >= 0 && gecen <= DONUS_ENGEL_PENCERESI_MS;
      const karar = surumKarari(kurulu, yeni);
      uygula(hemen || durum.durum === 'checking' ? karar : oturumIciKarar(durum, karar));
      await yaz(yeni);
    } catch {
      // Okuma veya yazma hatası mevcut kararı geri almaz.
    } finally {
      istekSuruyor = false;
    }
  }

  async function acilis() {
    try {
      sinir = await oku();
    } catch {
      // Okunamayan kayıt yok sayılır.
    }
    const karar = surumKarari(kurulu, sinir);
    uygula(karar);
    if (sinir && kurulu !== null && karar.durum === 'ok') {
      try {
        await sil();
      } catch {
        // Silme hatası açılış sorgusunu engellemez.
      }
    }
    await sorgula();
  }

  return {
    durum: () => durum,
    aboneOl(abone: Abone) {
      aboneler.add(abone);
      return () => { aboneler.delete(abone); };
    },
    basla() {
      baslangic ??= Promise.resolve().then(acilis);
      return baslangic;
    },
    arkayaGitti() {
      onde = false;
      if (arkaPlan && arkaPlan.bitis === undefined) return;
      arkaPlan = { baslangic: simdi() };
      arkaPlanSayisi++;
    },
    etkinligiAskida() {
      onde = false;
      if (arkaPlan) arkaPlan.bitis ??= simdi();
    },
    oneGeldi() {
      onde = true;
      const ayrilik = arkaPlan;
      arkaPlan = null;
      const donusAni = simdi();
      if (!ayrilik || (ayrilik.bitis ?? donusAni) - ayrilik.baslangic < EN_AZ_ARKA_PLAN_MS) return;
      if (durum.durum === 'checking') return;
      uygula(surumKarari(kurulu, sinir));
      if (istekSuruyor || sonDeneme === null) return;
      const aralik = donusAni - sonDeneme;
      if (aralik < 0 || aralik >= EN_AZ_ARALIK_MS) return sorgula(donusAni);
    },
  };
}
