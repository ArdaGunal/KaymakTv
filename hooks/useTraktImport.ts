import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import { ImportHatasi, traktImportAdimi } from '../services/api/traktImport';
import {
  AKTARIM_SIRASI,
  ARDISIK_HATA_TAVANI,
  aileIlerlemesi,
  ImportAdimSonucu,
  ImportAilesi,
  ImportHataBilgisi,
  ilerlemeYuzdesi,
  sonrakiBeklemeMs,
  tumunuDurdurur,
  yenidenDenenebilir,
} from '../services/api/traktImportCekirdek';
import { logError, logWarning } from '../utils/errorLog';
import { adimHatasiLogSeviyesi, sinirBeklemesiMi } from '../services/import/aktarimCekirdek';
import { kilitAl, kilitBirak } from '../services/import/aktarimKilidi';
import { kutuphaneyiTazele } from '../services/import/aktarimBaglanti';

export type ImportDurumu = 'bos' | 'suruyor' | 'duraklatildi' | 'bitti' | 'hata';

/**
 * TRAKT AKTARIM YÜRÜTÜCÜSÜ (Faz T · T5.4) — otomatik motor duruşta kaldıysa Ayarlar'dan elle sürdürme.
 *
 * Worker'ın `/import/trakt` ucunu bitene kadar ADIM ADIM çağırır. Kaldığı yer sunucuda (`user_import_state`);
 * bu hook durum SAKLAMAZ. On iki aileyi sırayla gezer (`AKTARIM_SIRASI`); biten aile için veri ÇEKİLMEZ.
 * Yalnız ekler: Trakt'ta silineni buradan da silen karşılaştırma turu v1.0.4'te kalktı.
 *
 * 🔴 ÜÇ KORUMA:
 * 1. **Ekran kapanınca döngü durur** (`iptalRef`): kullanıcının haberi olmadan Trakt kotası yenmez.
 *    Bekleyen döngü de hemen uyanır ve kilidi bırakır; 429'da kilit bir saate kadar tutulmaz.
 * 2. **Geçici hatada bekleyip devam, kalıcı hatada DUR.** Ardışık üç hatada (`ARDISIK_HATA_TAVANI`) durur.
 * 3. **Cihazda aynı anda tek döngü** — MODÜL kilidi (`aktarimKilidi.ts`, §C33), otomatik motorla PAYLAŞILIR.
 */
export function useTraktImport() {
  const { authProvider, isGuest } = useAuth();
  const uygun = authProvider === 'trakt' && !isGuest;

  const [durum, setDurum] = useState<ImportDurumu>('bos');
  const [son, setSon] = useState<ImportAdimSonucu | null>(null);
  const [hata, setHata] = useState<ImportHataBilgisi | null>(null);
  /** Hangi ailedeyiz (UI "3/12" gösterebilsin). */
  const [aile, setAile] = useState<ImportAilesi | null>(null);
  const [bitenAile, setBitenAile] = useState(0);
  /** Atlanan aileler — sonunda kullanıcıya İSİMLE söylenir, sessizce yutulmaz. */
  const [atlanan, setAtlanan] = useState<ImportAilesi[]>([]);
  /** İstek sınırı (429) beklemesinin bittiği an. Duraklatınca da kalır: ne zaman denenebileceği yazılsın. */
  const [bekleme, setBekleme] = useState<number | null>(null);

  const iptalRef = useRef(false);
  const kosuAktif = useRef(false);
  const uyandir = useRef<() => void>(() => {});

  const iptalEt = useCallback(() => {
    iptalRef.current = true;
    uyandir.current();
  }, []);

  useEffect(() => iptalEt, [iptalEt]);

  const durdur = useCallback(() => {
    iptalEt();
    setDurum((d) => (d === 'suruyor' ? 'duraklatildi' : d));
  }, [iptalEt]);

  const baslat = useCallback(async () => {
    if (!uygun) return;
    if (kosuAktif.current) {
      // Duraklatılan tur son isteğini bekliyor: yenisi açılmaz, aynı tur sürer.
      iptalRef.current = false;
      setDurum('suruyor');
      return;
    }
    if (!kilitAl('elle')) return;
    kosuAktif.current = true;
    iptalRef.current = false;
    setHata(null);
    setBekleme(null);
    setAtlanan([]);
    setBitenAile(0);
    setDurum('suruyor');

    const atlananlar: ImportAilesi[] = [];
    try {
      for (let i = 0; i < AKTARIM_SIRASI.length; i += 1) {
        const buAile = AKTARIM_SIRASI[i];
        setAile(buAile);
        // 🔑 Hata bütçesi AİLE BAŞINA sıfırlanır.
        let ardisikHata = 0;

        // eslint-disable-next-line no-constant-condition
        while (true) {
          if (iptalRef.current) {
            setDurum('duraklatildi');
            return;
          }

          let sonuc: ImportAdimSonucu | null = null;
          let adimHatasi: ImportHataBilgisi | null = null;
          try {
            sonuc = await traktImportAdimi(buAile);
            ardisikHata = 0;
          } catch (e) {
            adimHatasi = e instanceof ImportHatasi ? e.bilgi : { tur: 'genel', mesaj: (e as Error)?.message || 'Bilinmeyen hata.' };
            ardisikHata += 1;
            // 🔕 §C33 LOG POLİTİKASI: geçici hata döngüde yeniden deneniyor; yalnız beklenmeyen Discord'a gider.
            if (adimHatasiLogSeviyesi(adimHatasi) === 'hata') logError('useTraktImport.adim', e);
            else logWarning('useTraktImport.adim', e);
          }

          if (sonuc) {
            setSon(sonuc);
            if (sonuc.bitti) break;          // bu aile bitti → sıradakine
          } else if (adimHatasi) {
            // 🔴 Hata KULLANICIYA GÖRÜNÜR (AI_RULES §2).
            setHata(adimHatasi);

            // Oturum ve kilit sorunu TÜM aileleri ilgilendirir → hemen dur.
            if (tumunuDurdurur(adimHatasi.tur)) {
              setDurum('hata');
              return;
            }
            // Tek aileye özgü kalıcı sorun: o aileyi ATLA, diğerlerini feda etme (veri politikası).
            if (!yenidenDenenebilir(adimHatasi.tur) || ardisikHata >= ARDISIK_HATA_TAVANI) {
              atlananlar.push(buAile);
              setAtlanan([...atlananlar]);
              break;
            }
          }

          const ms = sonrakiBeklemeMs(adimHatasi, ardisikHata);
          const sinir = !!adimHatasi && sinirBeklemesiMi(adimHatasi);
          if (sinir) setBekleme(Date.now() + ms);
          if (ms > 0 && !iptalRef.current) {
            await new Promise<void>((coz) => {
              const zamanlayici = setTimeout(coz, ms);
              uyandir.current = () => { clearTimeout(zamanlayici); coz(); };
            });
          }
          if (sinir && !iptalRef.current) setBekleme(null);
        }

        setBitenAile(i + 1);
      }

      // Hepsi gezildi. Atlanan varsa bu bir BAŞARI DEĞİL — kullanıcı bilmeli.
      setDurum(atlananlar.length ? 'hata' : 'bitti');
    } finally {
      kosuAktif.current = false;
      kilitBirak('elle');
      // 🔴 YAZILAN SATIRLAR EKRANA GELSİN (§C33): duraklatmada ve hatada da, yazılan kadarı görünür.
      void kutuphaneyiTazele().catch((e) => logWarning('useTraktImport.tazele', e));
    }
  }, [uygun]);

  return {
    /** Yalnızca gerçek Trakt hesabında anlamlı; UI bölümü buna göre gizlenir. */
    uygun,
    durum,
    son,
    hata,
    /** Şu an işlenen aile (UI "geçmiş aktarılıyor…" diyebilsin). */
    aile,
    /** `{ biten, toplam }` — aile içi yüzdeyle KARIŞTIRILMAZ, aileler farklı boyutta. */
    aileler: aileIlerlemesi(bitenAile),
    /** Kalıcı hata yüzünden atlanan aileler; boş değilse aktarım EKSİK. */
    atlanan,
    yuzde: ilerlemeYuzdesi(son),
    bekleme,
    baslat,
    durdur,
  };
}
