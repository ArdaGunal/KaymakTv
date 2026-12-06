import { useState } from 'react';
import { useMyUserId } from '../features/feed/hooks/useMyUserId';
import { listeOlustur, uyelikleriYaz, type ListeFormu, type ListeOzeti, type ListeUyelikleri } from '../services/api/kaymakListeler';
import { traktKonumu } from '../services/api/traktKonumu';
import { listeKapsaminiGecersizKil, listeUyeliginiOnayla } from '../store/kaymakListeStore';
import { useKaymakListeleri, useKaymakUyelikleri } from './useKaymakListeleri';
import { useListeIslemi } from './useListeIslemi';

export function useListeUyelikSecici(mediaId: number, mediaType: 'show' | 'movie') {
  const benimId = useMyUserId();
  const raf = useKaymakListeleri();
  // Pencere her açılışta üyeliği tazeler: kayıt tüm kümeyi yazar, bayat önbellek başka cihazdaki eklemeyi silebilir.
  const sorgu = useKaymakUyelikleri(mediaId, mediaType, true);
  const uyelik = !sorgu.hata && !sorgu.yukleniyor ? sorgu.veri : undefined;
  const { calistir, hata, mesgul, temizle } = useListeIslemi();
  const [taslak, setTaslak] = useState<{ taban: ListeUyelikleri; ids: string[] }>();
  const secili = taslak && taslak.taban === sorgu.veri ? taslak.ids : sorgu.veri?.listeler ?? [];
  const limit = raf.veri?.limitler;
  const sayi = raf.veri?.sayi ?? 0;
  const kotaDolu = !!limit && sayi >= limit.en_cok_liste;
  const hazir = !raf.misafir && !!raf.veri && !raf.hata && !raf.yukleniyor && !!uyelik;
  const degisti = !!uyelik && (secili.length !== uyelik.listeler.length || secili.some(id => !uyelik.listeler.includes(id)));

  function eklemeKotasinda(liste: ListeOzeti) {
    return !!limit && liste.oge_sayisi >= limit.liste_basi_oge;
  }

  function satirKapali(liste: ListeOzeti) {
    return !hazir || mesgul || (eklemeKotasinda(liste)
      && !secili.includes(liste.id) && !uyelik?.listeler.includes(liste.id));
  }

  function degistir(liste: ListeOzeti) {
    if (!uyelik || satirKapali(liste)) return;
    setTaslak(onceki => {
      const ids = onceki?.taban === uyelik ? onceki.ids : uyelik.listeler;
      return { taban: uyelik, ids: ids.includes(liste.id) ? ids.filter(id => id !== liste.id) : [...ids, liste.id] };
    });
    if (hata) temizle();
  }

  function kaydet(tamam: () => void) {
    if (!uyelik || !hazir || !degisti || mesgul) return;
    const yapim = uyelik.kaymak_id == null ? { trakt: traktKonumu(mediaId, mediaType) } : { kaymakId: uyelik.kaymak_id };
    void calistir(() => uyelikleriYaz(yapim, secili), ({ kaymak_id, listeler, eklenen, cikarilan }) => {
      listeUyeliginiOnayla(mediaType, mediaId, { kaymak_id, listeler });
      const etkilenen = [...eklenen, ...cikarilan];
      // Kimlik henüz çözülmediyse sahibi raftaki satırdan al: `user:<ben>` rafı bayat kalmasın (M725).
      const sahipId = benimId ?? raf.veri?.listeler.find(l => etkilenen.includes(l.id))?.sahip_id;
      if (etkilenen.length) listeKapsaminiGecersizKil(sahipId, etkilenen);
      tamam();
    });
  }

  function olustur(form: ListeFormu, tamam: () => void) {
    if (!uyelik || !hazir || kotaDolu || mesgul) return;
    void calistir(() => listeOlustur(form), ({ liste }) => {
      setTaslak({ taban: uyelik, ids: [...secili, liste.id] });
      tamam();
      listeKapsaminiGecersizKil(liste.sahip_id, []);
    });
  }

  return { raf, sorgu, uyelik, hazir, limit, sayi, kotaDolu, mesgul, hata, temizle,
    secili, degisti, satirKapali, degistir, kaydet, olustur };
}
