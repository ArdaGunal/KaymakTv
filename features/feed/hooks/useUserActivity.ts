import { useAuth } from '../../../context/AuthContext';
import { useMyUserId } from './useMyUserId';
import { useAkisSayfasi } from './useAkisSayfasi';

export function useUserActivity(etkin: boolean) {
  const { isGuest } = useAuth();
  const yazar = useMyUserId();
  return useAkisSayfasi(etkin && !isGuest && yazar ? { yazar } : null);
}
