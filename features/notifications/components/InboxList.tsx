import { spoilerMaskele } from '../../../utils/spoiler';
import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../../constants/mobilePalette';
import { Inbox, Trash2 } from '../../../components/icons';
import type { InboxRow } from '../services/notificationApi';
import type { EMPTY_INBOX } from '../store/notificationInbox';
import { createInboxDateFormatter } from '../services/inboxDate';

type Props = {
  inbox: typeof EMPTY_INBOX;
  showEmpty: boolean;
  enabled: boolean;
  refresh: () => void;
  more: () => void;
  readAll: () => void;
  remove: (id: string) => void;
  open: (row: InboxRow) => void;
};

export function InboxList({ inbox, showEmpty, enabled, refresh, more, readAll, remove, open }: Props) {
  const { t, i18n } = useTranslation('notifications');
  const { rows, next, busy, error, loaded, unread } = inbox;
  const language = i18n.resolvedLanguage ?? i18n.language;
  const formatDate = useMemo(() => createInboxDateFormatter(language), [language]);
  return (
    <View style={styles.list}>
      {unread > 0 && (
        <TouchableOpacity onPress={readAll} disabled={busy} style={styles.action} accessibilityRole="button">
          <Text style={styles.actionText}>{t('timeline.readAll')}</Text>
        </TouchableOpacity>
      )}
      {rows.map((row) => {
        const date = formatDate(row.createdAt);
        const govde = spoilerMaskele(row.body);
        const accessibilityLabel = [!row.read && t('timeline.unread'), row.title, govde, date].filter(Boolean).join('. ');
        return (
          <View key={row.id} style={styles.row}>
            <TouchableOpacity style={styles.rowText} onPress={() => open(row)}
              accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
              <View style={styles.titleLine}>
                {!row.read && <View style={styles.dot} />}
                <Text style={styles.title}>{row.title}</Text>
              </View>
              <Text style={styles.body}>{govde}</Text>
              {!!date && <Text style={styles.date}>{date}</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.remove} disabled={busy} onPress={() => remove(row.id)}
              accessibilityRole="button" accessibilityLabel={t('timeline.remove')}>
              <Trash2 color={nativeColor('muted', '#94a3b8')} size={18} />
            </TouchableOpacity>
          </View>
        );
      })}
      {busy && <ActivityIndicator color={nativeColor('steel', '#3b82f6')} />}
      {error && <Text style={styles.body}>{error === 'load' ? t('timeline.loadError') : t('timeline.changeError')}</Text>}
      {error === 'load' && !next && (
        <TouchableOpacity onPress={refresh} style={styles.action} accessibilityRole="button">
          <Text style={styles.actionText}>{t('retry')}</Text>
        </TouchableOpacity>
      )}
      {next && (
        <TouchableOpacity onPress={more} style={styles.action} disabled={busy} accessibilityRole="button">
          <Text style={styles.actionText}>{t('timeline.more')}</Text>
        </TouchableOpacity>
      )}
      {showEmpty && !error && !busy && (loaded || !enabled) && !rows.length && !next && (
        <View style={styles.empty}>
          <Inbox size={28} color={nativeColor('border', '#334155')} />
          <Text style={styles.title}>{t('timeline.emptyTitle')}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  row: { flexDirection: 'row', borderRadius: 14, backgroundColor: nativeColor('surface', '#111827') },
  rowText: { flex: 1, gap: 5, padding: 14 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexShrink: 1, color: nativeColor('text', '#f1f5f9'), fontSize: 14, fontWeight: '700' },
  body: { color: nativeColor('body', '#cbd5e1'), fontSize: 13 },
  date: { color: nativeColor('muted', '#94a3b8'), fontSize: 12 },
  dot: { backgroundColor: nativeColor('steel', '#3b82f6'), width: 7, height: 7, borderRadius: 4 },
  remove: { minHeight: 44, minWidth: 44, padding: 14, justifyContent: 'center', alignSelf: 'center' },
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, justifyContent: 'center', alignSelf: 'center' },
  actionText: { color: nativeColor('steel', '#60a5fa'), fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 10, padding: 28, borderRadius: 16, backgroundColor: nativeColor('surface', '#111827') },
});
