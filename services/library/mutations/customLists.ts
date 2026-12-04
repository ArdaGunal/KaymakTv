import { oturumKorumasiniAl } from '../../auth/sessionEpoch';
import { createCustomList, deleteCustomList, addMediaToCustomList, removeMediaFromCustomList } from '../../traktApi';
import { CACHE_KEYS, safeStorageSet, setCustomLists } from '../utils';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { logError } from '../../../utils/errorLog';
import { recordMutationResult } from '../../../utils/metrics';
import { kaymakYoluMu } from './yazimKapisi';
import { DEFAULT_LIST_NAME, MAX_USER_LISTS, MAX_LIST_ITEMS, ListLimitError } from '../../../utils/listHelpers';

/**
 * Kaymak kullanıcısında henüz arkasında altyapı olmayan bir eylem denendi.
 *
 * Ayrı bir sınıf çünkü çağıran taraf bunu bir AĞ hatasından ayırt edebilmeli:
 * yeniden denemek ya da "bağlantını kontrol et" demek anlamsız — özellik
 * henüz yok. `ListLimitError` ile aynı desen (`utils/listHelpers.ts`).
 */
export class KaymakDesteklenmiyorError extends Error {
  constructor(public readonly ozellik: string) {
    super(`Bu özellik Kaymak hesabında henüz desteklenmiyor: ${ozellik}`);
    this.name = 'KaymakDesteklenmiyorError';
  }
}

/**
 * Liste fonksiyonlarının savunma hattı. UI zaten butonları gizliyor
 * (`useKaymakYetenekleri`); buraya ulaşan bir çağrı ya yeni eklenmiş bir
 * çağrı yeridir ya da gizleme kaçağıdır — ikisi de sessizce Trakt'a gidip
 * 401 almamalı.
 */
const listeKapisi = async (ozellik: string) => {
  if (await kaymakYoluMu()) throw new KaymakDesteklenmiyorError(ozellik);
};


export const createNewList = async (name: string, description?: string) => {
  const guncel = oturumKorumasiniAl();
  await listeKapisi('createNewList');
  guncel.dogrula();
  // Trakt limiti: kullanıcıya en fazla MAX_USER_LISTS izin verilir (1 slot favori
  // listesine rezerve). Kontrol store'daki (favori zaten süzülmüş) sayı üzerinden
  // yapılır — ekstra ağ isteği gerektirmez.
  const currentUserLists = useLibraryStore.getState().customLists || [];
  if (currentUserLists.length >= MAX_USER_LISTS) {
    throw new ListLimitError('maxLists');
  }

  try {
    const newList = await createCustomList(name, description);
    guncel.dogrula();
    setCustomLists((prev: any) => {
      const updated = [newList, ...prev];
      safeStorageSet(CACHE_KEYS.customLists, JSON.stringify(updated));
      return updated;
    });
    recordMutationResult('createNewList', true);
    return newList;
  } catch (err) {
    guncel.dogrula();
    console.error('Liste oluşturma hatası:', err);
    logError('mutations.collections.createNewList', err);
    recordMutationResult('createNewList', false);
    throw err;
  }
};

// "Listeye ekle" akışının varsayılan hedefi. Varsa mevcut "Koleksiyonum"u döndürür,
// yoksa oluşturur (limit createNewList içinde uygulanır).
export const getOrCreateDefaultList = async () => {
  const lists = useLibraryStore.getState().customLists || [];
  const existing = lists.find((l: any) => l.name === DEFAULT_LIST_NAME);
  if (existing) return existing;
  return await createNewList(DEFAULT_LIST_NAME, 'Kaydettiğim içerikler.');
};

export const toggleMediaInList = async (listId: number, mediaId: number, type: 'show' | 'movie', isAdding: boolean) => {
  const guncel = oturumKorumasiniAl();
  await listeKapisi('toggleMediaInList');
  guncel.dogrula();
  // Ekleme öncesi 250 öğe limitini uygula (Trakt liste başına sınır).
  if (isAdding) {
    const list = (useLibraryStore.getState().customLists || []).find((l: any) => l.ids?.trakt === listId);
    if (list && (list.item_count || 0) >= MAX_LIST_ITEMS) {
      throw new ListLimitError('maxItems');
    }
  }

  // İyimser güncelleme: item_count'u ANINDA değiştir, hata olursa geri al.
  let previousLists: any[] | null = null;
  setCustomLists((prev: any) => {
    previousLists = prev;
    const updated = prev.map((list: any) => {
      if (list.ids?.trakt === listId) {
        return {
          ...list,
          item_count: isAdding ? (list.item_count || 0) + 1 : Math.max(0, (list.item_count || 0) - 1)
        };
      }
      return list;
    });
    safeStorageSet(CACHE_KEYS.customLists, JSON.stringify(updated));
    return updated;
  });

  try {
    if (isAdding) {
      await addMediaToCustomList(listId, mediaId, type);
    } else {
      await removeMediaFromCustomList(listId, mediaId, type);
    }
    recordMutationResult('toggleMediaInList', true);
  } catch (err) {
    guncel.dogrula();
    console.error('Liste medyası ekle/çıkar hatası, geri alınıyor:', err);
    logError('mutations.collections.toggleMediaInList', err);
    recordMutationResult('toggleMediaInList', false);
    if (previousLists !== null) {
      setCustomLists(previousLists);
      safeStorageSet(CACHE_KEYS.customLists, JSON.stringify(previousLists));
    }
    throw err;
  }
};

// Listeyi Trakt'tan siler ve store'dan iyimser olarak kaldırır.
export const deleteListById = async (listId: number | string) => {
  const guncel = oturumKorumasiniAl();
  await listeKapisi('deleteListById');
  guncel.dogrula();
  let previousLists: any[] | null = null;
  setCustomLists((prev: any) => {
    previousLists = prev;
    const updated = prev.filter((l: any) => String(l.ids?.trakt) !== String(listId));
    safeStorageSet(CACHE_KEYS.customLists, JSON.stringify(updated));
    return updated;
  });

  try {
    await deleteCustomList(listId);
    guncel.dogrula();
    recordMutationResult('deleteListById', true);
  } catch (err) {
    guncel.dogrula();
    console.error('Liste silme hatası, geri alınıyor:', err);
    logError('mutations.collections.deleteListById', err);
    recordMutationResult('deleteListById', false);
    if (previousLists !== null) {
      setCustomLists(previousLists);
      safeStorageSet(CACHE_KEYS.customLists, JSON.stringify(previousLists));
    }
    throw err;
  }
};
