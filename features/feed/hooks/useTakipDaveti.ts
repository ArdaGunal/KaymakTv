import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { oturumDiskIsi } from '../../../services/auth/sessionEpoch';
import { useFollowStore } from '../../../store/followStore';
import { CACHE_TTL } from '../../../utils/cacheTTL';
import { useMyUserId } from './useMyUserId';

/** Değeri kapatan hesabın kimliği. Çıkışta öteki kayıtlarla birlikte silinir. */
const KAPATILDI_ANAHTARI = 'akis.takipDaveti.kapatan.v1';

/**
 * Akışta kendi kartları olan ama kimseyi takip etmeyene gösterilen küçük davet.
 *
 * Yalnız takip listesi sunucudan YENİ okunduysa ve boşsa görünür: diskteki eski kayıt tek başına yetmez,
 * yoksa açılışta görünüp ağ yanıtıyla kaybolurdu. Bir kez göründükten sonra arka plandaki yenileme onu oynatmaz.
 */
export function useTakipDaveti() {
  const sahip = useMyUserId();
  const takipVar = useFollowStore((s) => Object.values(s.connectionStates).includes('following'));
  const okundu = useFollowStore((s) => s.isFetched);
  const okunmaAni = useFollowStore((s) => s.fetchedAt);
  const [bosListe, setBosListe] = useState(false);
  const [kayit, setKayit] = useState<{ sahip: string; kapali: boolean } | null>(null);

  useEffect(() => {
    if (takipVar || !okundu) setBosListe(false);
    else if (Date.now() - okunmaAni < CACHE_TTL.SYNC_INTERVAL) setBosListe(true);
  }, [takipVar, okundu, okunmaAni]);

  useEffect(() => {
    if (!sahip) return;
    let birakildi = false;
    AsyncStorage.getItem(KAPATILDI_ANAHTARI)
      .then((kapatan) => { if (!birakildi) setKayit({ sahip, kapali: kapatan === sahip }); })
      // Okunamadıysa gösterilmez: kapatılmış daveti geri getirmektense susmak yeğ.
      .catch((error) => console.warn('[Akış] Davet kaydı okunamadı:', error));
    return () => { birakildi = true; };
  }, [sahip]);

  const kapat = useCallback(() => {
    if (!sahip) return;
    setKayit({ sahip, kapali: true });
    void oturumDiskIsi(() => AsyncStorage.setItem(KAPATILDI_ANAHTARI, sahip))
      .catch((error) => console.warn('[Akış] Davet kaydı yazılamadı:', error));
  }, [sahip]);

  return { gorunur: bosListe && !takipVar && !!sahip && kayit?.sahip === sahip && !kayit.kapali, kapat };
}
