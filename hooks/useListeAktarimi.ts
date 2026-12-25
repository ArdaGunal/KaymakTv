import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useLibraryActions } from '../context/LibraryContext';
import { useMyUserId } from '../features/feed/hooks/useMyUserId';
import { onOturumKusagiDegisti, oturumKorumasiniAl, oturumKusagi } from '../services/auth/sessionEpoch';
import { listeAktarimKaydiniOku, listeAktariminiYurut, type AktarimKaydi } from '../services/lists/listeAktarimi';
import { listeDavetiniYaz } from '../services/lists/listeDaveti';
import { listeKapsaminiGecersizKil } from '../store/kaymakListeStore';

function useAktarimSahibi() {
  const { accessToken, authProvider, isGuest, isLoading } = useAuth();
  const id = useMyUserId();
  return !isLoading && !isGuest && accessToken && authProvider === 'trakt' ? id : null;
}

/** Yarım kalmış liste aktarımı var mı? Ayarlar satırı söyler; ekrana dönünce yeniden okunur. */
export function useYarimListeAktarimi(): boolean {
  const sahip = useAktarimSahibi();
  const [yarimSahibi, setYarimSahibi] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!sahip) return;
    let etkin = true;
    void listeAktarimKaydiniOku(sahip).then((kayit) => {
      if (etkin) setYarimSahibi(kayit?.durum === 'suruyor' ? sahip : null);
    }, () => {});
    return () => { etkin = false; };
  }, [sahip]));
  return !!sahip && yarimSahibi === sahip;
}

let ucus: { kusak: number; sonuc: Promise<void> } | undefined;
export function useListeAktarimi() {
  const sahip = useAktarimSahibi();
  const { refreshLibrary } = useLibraryActions();
  const kusak = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const [is, setIs] = useState<{ kusak: number; kayit?: AktarimKaydi; calisiyor: boolean; hata?: unknown }>();
  useEffect(() => {
    if (!sahip) return;
    const guncel = oturumKorumasiniAl(kusak);
    let etkin = true;
    void listeAktarimKaydiniOku(sahip).then((kayit) => {
      if (etkin && guncel() && kayit) setIs(s => s?.kusak === kusak && s.calisiyor ? s : { kusak, kayit, calisiyor: false });
    }, (hata) => { if (etkin && guncel()) setIs({ kusak, calisiyor: false, hata }); });
    return () => { etkin = false; };
  }, [sahip, kusak]);

  async function baslat() {
    if (!sahip || ucus?.kusak === kusak) return;
    const guncel = oturumKorumasiniAl(kusak);
    if (!guncel()) return;
    setIs(s => ({ kusak, kayit: s?.kusak === kusak ? s.kayit : undefined, calisiyor: true }));
    let yeniVeri = false;
    const listeIds = new Set<string>();
    const traktListeIds = new Set<number>();
    const sonuc = listeAktariminiYurut(sahip, kayit => {
      // Elle içe alan da davetli sayılır: başka cihazda sorulmaz.
      if (kayit.durum === 'bitti') void listeDavetiniYaz(sahip, 'tamamlandi');
      for (const { sonuc } of kayit.satirlar) {
        if (!sonuc) continue;
        if (sonuc.tur === 'liste') traktListeIds.add(sonuc.traktListId);
        if (sonuc.zaten) continue;
        yeniVeri = true;
        if (sonuc.tur === 'liste') listeIds.add(sonuc.listId);
      }
      if (guncel()) setIs({ kusak, kayit, calisiyor: true });
    });
    ucus = { kusak, sonuc };
    try {
      await sonuc;
    } catch (hata) {
      if (guncel()) setIs(s => ({ ...s, kusak, calisiyor: false, hata }));
    } finally {
      if (ucus?.sonuc === sonuc) ucus = undefined;
      if (guncel()) {
        setIs(s => ({ ...s, kusak, calisiyor: false }));
        if (traktListeIds.size) listeKapsaminiGecersizKil(sahip, [...listeIds], [...traktListeIds]);
        if (yeniVeri) void refreshLibrary().catch(() => {});
      }
    }
  }
  return { uygun: !!sahip, durum: is?.kusak === kusak ? is : undefined, baslat };
}
