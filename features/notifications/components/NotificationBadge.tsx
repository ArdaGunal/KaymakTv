import { nativeColor } from '../../../constants/mobilePalette';
import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Bell } from '../../../components/icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../../context/AuthContext';
import { useFollowStore } from '../../../store/followStore';
import { inboxBelongsTo, useNotificationInbox } from '../store/notificationInbox';

export const NotificationBadge = () => {
  const requestCount = useFollowStore((state) => state.incomingRequestCount);
  const fetchFollowGraph = useFollowStore((state) => state.fetchFollowGraph);
  const { accessToken, isGuest } = useAuth();
  const unread = useNotificationInbox((state) => inboxBelongsTo(isGuest ? null : accessToken) ? state.unread : 0);
  const router = useRouter();

  // Bu bileşen yalnızca gerçek (misafir olmayan) kullanıcının profil
  // ekranlarında render oluyor (bkz. ProfileMobile.tsx/profile.web.tsx'teki
  // `!accessToken || isGuest` guard'ları), ama yine de burada da kontrol
  // ediliyor — Madde 89'daki AYNI hata sınıfını (misafirde token'sız istek →
  // sessizce oturumdan atılma) tekrar açmamak için.
  useEffect(() => {
    if (!accessToken || isGuest) return;
    void fetchFollowGraph();
  }, [accessToken, isGuest, fetchFollowGraph]);

  const handlePress = () => {
    router.push('/notifications');
  };

  const totalCount = requestCount + unread;
  const displayCount = totalCount > 99 ? '99+' : totalCount;

  return (
    <TouchableOpacity 
      style={styles.container} 
      onPress={handlePress}
      activeOpacity={0.7}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Bell size={20} color={nativeColor('body', "#cbd5e1")} />
      {totalCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{displayCount}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#ef4444',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: nativeColor('background', '#0B1120'), // Background color for cutout effect
  },
  badgeText: {
    color: 'white',
    fontSize: 10,
    fontWeight: '900',
  },
});
