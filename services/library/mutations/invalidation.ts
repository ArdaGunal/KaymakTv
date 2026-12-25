import AsyncStorage from '@react-native-async-storage/async-storage';
import { detayAnahtarlari } from '../../../utils/icerikOnbellekAnahtari';

/**
 * Dizi/film detay ekranlarının kendi diskteki (AsyncStorage) önbelleklerini
 * tüm diller ve eski dilsiz kayıt için hedefe yönelik olarak temizler.
 *
 * Sorun: `useShowDetail`/`useMovieDetail`'in `refreshData()` fonksiyonu
 * eskiden yalnızca bir React state sayacını (`refreshTrigger`) artırıyordu —
 * ancak bu sayaç değiştiğinde tetiklenen `loadData`/`fetchDetails` HER ZAMAN
 * önce AsyncStorage'daki diski kontrol ediyor (`cacheManager.get` / doğrudan
 * `AsyncStorage.getItem`), TTL süresi (6 saat / 24 saat) henüz dolmadıysa
 * aynı bayat veriyi (`summary`, `seasons`, `cast`, `related`) geri
 * döndürüyordu. Sonuç: kullanıcı bir yorum yazıp/silip "yenile" akışını
 * tetiklediğinde (örn. yorum sayısının güncellenmesi için) `refreshData()`
 * TTL penceresi içindeyse SESSİZCE hiçbir şey yapmıyordu.
 *
 * Bu fonksiyonlar diski açıkça silerek bir sonraki `loadData`/`fetchDetails`
 * çağrısının cache-miss alıp GERÇEK bir ağ isteği atmasını garanti eder.
 * Silme başarısız olursa (örn. AsyncStorage geçici hatası) sessizce yoksayılır
 * — en kötü ihtimalle bir sonraki doğal TTL dolumuna kadar eski davranış sürer,
 * bu da zaten önceki durumdu (regresyon yok).
 */
const detayOnbelleginiSil = async (tur: 'show' | 'movie', id: number): Promise<void> => {
  try {
    await AsyncStorage.multiRemove(detayAnahtarlari(tur, id));
  } catch {
    // yoksay — bir sonraki TTL dolumunda kendiliğinden tazelenir.
  }
};

export const invalidateShowDetailCache = (showId: number) => detayOnbelleginiSil('show', showId);
export const invalidateMovieDetailCache = (movieId: number) => detayOnbelleginiSil('movie', movieId);
