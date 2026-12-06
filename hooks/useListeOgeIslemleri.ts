import { useEffect, useMemo, useState } from 'react';
import { listeOgesiniCikar, type ListeOgeleri } from '../services/api/kaymakListeler';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { listeUyelikleriniGecersizKil } from '../store/kaymakListeStore';

type Calistir = <T>(islem: () => Promise<T>, basari?: (veri: T) => void) => Promise<void>;

/**
 * Liste detayındaki öğe işlemleri: tek açık kaydırılmış satır, düzenleme kipi + seçim, iyimser çıkarma.
 * Çıkarılan satır İSTEKTEN ÖNCE yerinde gizlenir (sabit key, liste yeniden yüklenmez/yeniden bağlanmaz) — kaydırma
 * konumu korunur. İstek düşerse yalnız çıkarılamayan satırlar geri gelir ve hata `useListeIslemi` ile gösterilir.
 */
export function useListeOgeIslemleri(listId: string, ogeler: ListeOgeleri[], calistir: Calistir, mesgul: boolean,
  uygulandi: () => void) {
  const [gizlenen, setGizlenen] = useState<ReadonlySet<string>>(new Set());
  const [acikSatir, setAcikSatir] = useState<string | null>(null);
  const [duzenleme, setDuzenleme] = useState(false);
  const [secili, setSecili] = useState<ReadonlySet<string>>(new Set());

  // Sunucuda gerçekten kalkanlar (yenilenen veride yok) gizlenen kümesinden düşer.
  useEffect(() => {
    setGizlenen((onceki) => {
      if (!onceki.size) return onceki;
      const mevcut = new Set(ogeler.map((o) => o.kaymak_id));
      const kalan = new Set([...onceki].filter((id) => mevcut.has(id)));
      return kalan.size === onceki.size ? onceki : kalan;
    });
  }, [ogeler]);

  const gorunen = useMemo(() => (gizlenen.size ? ogeler.filter((o) => !gizlenen.has(o.kaymak_id)) : ogeler), [ogeler, gizlenen]);

  async function cikar(idler: string[]) {
    if (mesgul || !idler.length) return;
    const geriAl = (kalan: string[]) => setGizlenen((onceki) => {
      const yeni = new Set(onceki);
      kalan.forEach((id) => yeni.delete(id));
      return yeni;
    });
    setGizlenen((onceki) => new Set([...onceki, ...idler]));
    setAcikSatir(null);
    setSecili(new Set());
    let calisti = false;
    await calistir(async () => {
      calisti = true;
      const guncel = oturumKorumasiniAl();
      const bekleyen = [...idler];
      try {
        while (bekleyen.length) {
          guncel.dogrula();
          await listeOgesiniCikar(listId, bekleyen[0]);
          bekleyen.shift();
        }
      } catch (hata) {
        geriAl(bekleyen);
        throw hata;
      } finally {
        if (guncel() && bekleyen.length < idler.length) {
          listeUyelikleriniGecersizKil(listId, idler.slice(0, idler.length - bekleyen.length));
          uygulandi();
        }
      }
    });
    if (!calisti) geriAl(idler);
  }

  return {
    gorunen, acikSatir, duzenleme, secili, cikar,
    satiriDegistir: (id: string, acik: boolean) => setAcikSatir(acik ? id : (s) => (s === id ? null : s)),
    kapat: () => setAcikSatir(null),
    duzenlemeyiAc: () => { setAcikSatir(null); setDuzenleme(true); },
    duzenlemeyiKapat: () => { setDuzenleme(false); setSecili(new Set()); },
    secimiDegistir: (id: string) => setSecili((onceki) => {
      const yeni = new Set(onceki);
      if (yeni.has(id)) yeni.delete(id); else yeni.add(id);
      return yeni;
    }),
  };
}
