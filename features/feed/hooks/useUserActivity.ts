import { useAuth } from '../../../context/AuthContext';
import { useMyUserIdDurumu } from './useMyUserId';
import { useAkisSayfasi } from './useAkisSayfasi';

export function useUserActivity(etkin: boolean) {
  const { accessToken, isGuest } = useAuth();
  const { id: yazar, bekliyor, yenidenDene } = useMyUserIdDurumu();
  const liste = useAkisSayfasi(etkin && !isGuest && yazar ? { yazar } : null);
  const kimlikGerekli = etkin && !!accessToken && !isGuest && !yazar;
  return { ...liste, isLoading: liste.isLoading || kimlikGerekli && bekliyor,
    hasError: liste.hasError || kimlikGerekli && !bekliyor,
    refresh: kimlikGerekli ? async () => yenidenDene() : liste.refresh };
}
