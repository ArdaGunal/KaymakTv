import React, { memo, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  RefreshControl,
  StyleSheet,
  Animated,
  Easing,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { ChevronDown, PlayCircle, Bookmark, PauseCircle } from '../icons';
import EpisodeCard from '../EpisodeCard';
import KartKaymasiWeb, { kartIsareti } from './KartKaymasiWeb';
import type { Tasinan } from '../../utils/kartSirasi';
import type { ShowCategories, TrackingCard } from '../../store/tracking/trackingLogic';
import type { TrackingCategoryKey, CollapsedMap } from '../../store/tracking/useTrackingStore';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';

const SECTION_META: Record<TrackingCategoryKey, { Icon: React.ComponentType<any>; tint: string; bg: string }> = {
  upNext: { Icon: PlayCircle, tint: MOBILE_PALETTE.steel, bg: MOBILE_PALETTE.steelTint },
  paused: { Icon: PauseCircle, tint: MOBILE_PALETTE.steel, bg: MOBILE_PALETTE.steelTint },
  notStarted: { Icon: Bookmark, tint: MOBILE_PALETTE.steel, bg: MOBILE_PALETTE.steelTint },
};

const SECTION_ORDER: TrackingCategoryKey[] = ['upNext', 'paused', 'notStarted'];
// Web'de kartlar tek sütun yerine grid'e (yan yana) dizilir.
const CARD_MIN_WIDTH = 340;

interface SectionBlock {
  key: TrackingCategoryKey;
  title: string;
  items: TrackingCard[];
  collapsed: boolean;
}

interface TrackingAccordionListWebProps {
  categories: ShowCategories;
  tasinan: Tasinan | null;
  collapsed: CollapsedMap;
  onToggle: (key: TrackingCategoryKey) => void;
  labels: Record<TrackingCategoryKey, string>;
  onToggleDropped: (id: number) => void;
  refreshing: boolean;
  onRefresh: () => void;
  insets: EdgeInsets;
  bos: React.ReactElement;
}

const SectionHeader = memo(function SectionHeader({
  sectionKey,
  title,
  count,
  collapsed,
  onToggle,
  compact,
}: {
  sectionKey: TrackingCategoryKey;
  title: string;
  count: number;
  collapsed: boolean;
  onToggle: (key: TrackingCategoryKey) => void;
  compact: boolean;
}) {
  const rotateAnim = useRef(new Animated.Value(collapsed ? 0 : 1)).current;

  React.useEffect(() => {
    Animated.timing(rotateAnim, {
      toValue: collapsed ? 0 : 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [collapsed, rotateAnim]);

  const rotate = rotateAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const meta = SECTION_META[sectionKey];
  const Icon = meta.Icon;

  return (
    <TouchableOpacity style={[styles.categoryHeader, compact && styles.categoryHeaderMobile]} activeOpacity={0.75} onPress={() => onToggle(sectionKey)}>
      <View style={[styles.categoryHeaderLeft, compact && styles.categoryHeaderLeftMobile]}>
        <View style={[styles.categoryIconBox, compact && styles.categoryIconBoxMobile, { backgroundColor: meta.bg }]}>
          <Icon size={compact ? 16 : 18} color={meta.tint} />
        </View>
        <Text style={[styles.categoryTitle, compact && styles.categoryTitleMobile]}>{title}</Text>
        <View style={[styles.badgeContainer, compact && styles.badgeContainerMobile]}>
          <Text style={[styles.badgeText, compact && styles.badgeTextMobile]}>{count}</Text>
        </View>
      </View>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <ChevronDown size={compact ? 20 : 22} color={MOBILE_PALETTE.mutedDeep} />
      </Animated.View>
    </TouchableOpacity>
  );
});

// Bir kategori bloğu: başlık + (açıksa) kartların grid dizilimi. Web'de geniş
// ekran avantajını kullanmak için kartlar flexWrap ile yan yana tile edilir.
const SectionBlockView = memo(function SectionBlockView({
  block,
  onToggle,
  onToggleDropped,
  compact,
}: {
  block: SectionBlock;
  onToggle: (key: TrackingCategoryKey) => void;
  onToggleDropped: (id: number) => void;
  compact: boolean;
}) {
  return (
    <View style={[styles.sectionBlock, compact && styles.sectionBlockMobile]}>
      <View {...kartIsareti(`#${block.key}`)}>
        <SectionHeader
          sectionKey={block.key}
          title={block.title}
          count={block.items.length}
          collapsed={block.collapsed}
          onToggle={onToggle}
          compact={compact}
        />
      </View>
      {!block.collapsed && (
        <View style={[styles.grid, compact && styles.gridMobile]}>
          {block.items.map((card) => (
            <View key={`${block.key}-${card.id}`} style={[styles.gridCell, compact && styles.gridCellMobile]} {...kartIsareti(card.id)}>
              <EpisodeCard data={card} progressStatus={block.key} onToggleDropped={onToggleDropped} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
});

function TrackingAccordionListWeb({
  categories,
  tasinan,
  collapsed,
  onToggle,
  labels,
  onToggleDropped,
  refreshing,
  onRefresh,
  insets,
  bos,
}: TrackingAccordionListWebProps) {
  const { width } = useWindowDimensions();
  const compact = width < 768;

  const blocks = useMemo<SectionBlock[]>(() => {
    const out: SectionBlock[] = [];
    for (const key of SECTION_ORDER) {
      const items = categories[key];
      if (items.length === 0) continue;
      out.push({ key, title: labels[key], items, collapsed: collapsed[key] });
    }
    return out;
  }, [categories, collapsed, labels]);

  const renderItem = useCallback(
    ({ item }: { item: SectionBlock }) => (
      <SectionBlockView block={item} onToggle={onToggle} onToggleDropped={onToggleDropped} compact={compact} />
    ),
    [compact, onToggle, onToggleDropped]
  );

  const keyExtractor = useCallback((item: SectionBlock) => item.key, []);

  return (
    <KartKaymasiWeb tasinan={tasinan} style={styles.list}>
      <FlatList
        data={blocks}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        style={styles.list}
        contentContainerStyle={[styles.content, compact && styles.contentMobile, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
        windowSize={5}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={MOBILE_PALETTE.steel} />}
        ListEmptyComponent={bos}
      />
    </KartKaymasiWeb>
  );
}

export default memo(TrackingAccordionListWeb);

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: {
    paddingTop: 12,
    paddingHorizontal: 24,
    maxWidth: 1280,
    width: '100%',
    alignSelf: 'center',
  },
  sectionBlock: { marginBottom: 20 },
  sectionBlockMobile: { marginBottom: 0 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  gridMobile: { gap: 0 },
  gridCell: {
    flexGrow: 1,
    flexBasis: CARD_MIN_WIDTH,
    maxWidth: 520,
  },
  gridCellMobile: { flexGrow: 1, flexBasis: '100%', maxWidth: '100%' },
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 14,
    backgroundColor: MOBILE_PALETTE.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    ...(Platform.OS === 'web' && { cursor: 'pointer' } as any),
  },
  categoryHeaderMobile: { paddingHorizontal: 14, paddingVertical: 13, marginBottom: 12 },
  categoryHeaderLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  categoryHeaderLeftMobile: { flex: 1 },
  categoryIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  categoryIconBoxMobile: { width: 30, height: 30, borderRadius: 9, marginRight: 10 },
  categoryTitle: { color: MOBILE_PALETTE.text, fontSize: 17, fontWeight: '700', letterSpacing: 0.2 },
  categoryTitleMobile: { fontSize: 15 },
  badgeContainer: {
    backgroundColor: MOBILE_PALETTE.raised,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 12,
    minWidth: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeContainerMobile: { paddingHorizontal: 8, marginLeft: 10, minWidth: 26 },
  badgeText: { color: MOBILE_PALETTE.body, fontSize: 13, fontWeight: '700' },
  badgeTextMobile: { color: MOBILE_PALETTE.muted, fontSize: 12 },
  contentMobile: { paddingHorizontal: 12, maxWidth: '100%' },
});
