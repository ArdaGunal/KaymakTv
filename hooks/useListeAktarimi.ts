import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useLibraryActions } from '../context/LibraryContext';
import { useMyUserId } from '../features/feed/hooks/useMyUserId';
import { onOturumKusagiDegisti, oturumKorumasiniAl, oturumKusagi } from '../services/auth/sessionEpoch';
import { listeAktarimKaydiniOku, listeAktarimKaydiniYaz, listeAktariminiYurut, type AktarimKaydi } from '../services/lists/listeAktarimi';
import { listeKapsaminiGecersizKil } from '../store/kaymakListeStore';
import { confirmAsync } from '../utils/confirmDialog';

function useAktarimSahibi() {
  const { accessToken, authProvider, isGuest, isLoading } = useAuth();
  const id = useMyUserId();
  return !isLoading && !isGuest && accessToken && authProvider === 'trakt' ? id : null;
}

export function useListeAktarimDaveti(hazir: boolean) {
  const sahip = useAktarimSahibi();
  const router = useRouter();
  const { t } = useTranslation('media');
  const sonSahip = useRef<string | null>(null);
  useEffect(() => {
    if (!sahip) { sonSahip.current = null; return; }
    if (!hazir || sonSahip.current === sahip) return;
    sonSahip.current = sahip;
    const guncel = oturumKorumasiniAl();
    void (async () => {
      const kayit = await listeAktarimKaydiniOku(sahip);
      if (!guncel()) return;
      if (kayit?.durum === 'suruyor') router.navigate('/liste-aktar');
      if (kayit) return;
      await listeAktarimKaydiniYaz(sahip, { durum: 'sonra', satirlar: [] });
      if (!guncel()) return;
      const onay = await confirmAsync(t('listeAktarBaslik'), t('listeAktarDavet'), t('listeAktarBaslat'), t('listeAktarSonra'));
      if (onay && guncel()) {
        await listeAktarimKaydiniYaz(sahip, { durum: 'suruyor', satirlar: [] });
        if (guncel()) router.navigate('/liste-aktar');
      }
    })().catch(() => { if (guncel()) sonSahip.current = null; });
  }, [hazir, sahip, router, t]);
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
