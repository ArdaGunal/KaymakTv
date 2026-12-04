import { nativeColor } from '../../../constants/mobilePalette';
import React, { useState } from 'react';
import { Text, StyleSheet, TouchableOpacity } from 'react-native';
import SpoilerMetin from '../../../components/SpoilerMetin';
import { spoilerMaskele } from '../../../utils/spoiler';
import { useTranslation } from 'react-i18next';
import NoteFullTextModal from './NoteFullTextModal';

interface FeedActivityNoteProps {
  note: string;
  spoiler: boolean;
  /** C4 · Yazıya dokunma — inceleme ise yapım sayfasındaki o incelemeye,
   *  değilse detay sayfasına (karar FeedCard'ın değil `useActivityActions.openText`'in).
   *  Eskiden kendi notuna dokunmak düzenleme açıyordu; düzenleme artık menüde
   *  («Düzenle») — kullanıcı kararı: «yoruma basınca yoruma gider». */
  onPressText?: () => void;
}

const TRUNCATE_CHAR_THRESHOLD = 220;

export default function FeedActivityNote({ note, spoiler, onPressText }: FeedActivityNoteProps) {
  const { t } = useTranslation('feed');
  const [fullTextVisible, setFullTextVisible] = useState(false);
  const isLong = spoilerMaskele(note).length > TRUNCATE_CHAR_THRESHOLD;
  return (
    <SpoilerMetin metin={note} perde={spoiler} onPressText={onPressText}
      style={styles.note} metinKabiStili={styles.wrap} perdeStili={styles.spoilerWrap} perdeIkonBoyutu={12}
      numberOfLines={isLong ? 4 : undefined}
      acikEk={isLong && <>
        <TouchableOpacity onPress={() => setFullTextVisible(true)} hitSlop={6} style={styles.readMoreBtn}>
          <Text style={styles.readMoreText}>{t('readMore', 'Devamını gör')}</Text>
        </TouchableOpacity>
        {fullTextVisible && <NoteFullTextModal visible metin={note} onClose={() => setFullTextVisible(false)} />}
      </>}
    />
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
    paddingLeft: 10,
    borderLeftWidth: 3,
    borderLeftColor: nativeColor('steel', '#3b82f6'),
  },
  // Kartın en göz alıcı metni — büyük, dolgun renk, italik DEĞİL (italik
  // "ikincil/aside" hissi veriyordu, birincil içerik böyle görünmemeli).
  note: {
    flex: 1,
    color: nativeColor('text', '#f1f5f9'),
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  readMoreBtn: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingLeft: 10,
  },
  readMoreText: {
    color: nativeColor('steel', '#60a5fa'),
    fontSize: 12,
    fontWeight: '700',
  },
  spoilerWrap: { marginTop: 4, paddingVertical: 4 },
});
