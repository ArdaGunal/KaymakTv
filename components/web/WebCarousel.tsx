import React, { useRef, useState, useCallback, memo } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable } from 'react-native';
import { ChevronLeft, ChevronRight } from '../icons';

interface WebCarouselProps {
  title: string;
  data: any[];
  renderItem: (info: {item: any, index: number}) => React.ReactElement;
  viewAllText?: string;
  onViewAll?: () => void;
}

const keyExtractor = (item: any, index: number) => (item.id ? item.id.toString() : index.toString());

function WebCarouselInner({ title, data, renderItem, viewAllText, onViewAll }: WebCarouselProps) {
  const flatListRef = useRef<FlatList>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(data.length > 5); // Rough estimate, updated on content size change
  const [isHovered, setIsHovered] = useState(false);

  const offsetRef = useRef(0);
  const layoutWidthRef = useRef(0);
  const contentWidthRef = useRef(0);

  const handleScroll = useCallback((event: any) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    offsetRef.current = contentOffset.x;
    layoutWidthRef.current = layoutMeasurement.width;
    contentWidthRef.current = contentSize.width;

    // Aynı boolean değeri tekrar set edilirse React render'ı zaten atlar (bail-out).
    setShowLeftArrow(contentOffset.x > 20);
    setShowRightArrow(contentOffset.x + layoutMeasurement.width < contentSize.width - 20);
  }, []);

  const handleContentSizeChange = useCallback((w: number) => {
    contentWidthRef.current = w;
    if (layoutWidthRef.current > 0) {
      setShowRightArrow(offsetRef.current + layoutWidthRef.current < w - 20);
    }
  }, []);

  const handleLayout = useCallback((event: any) => {
    layoutWidthRef.current = event.nativeEvent.layout.width;
    if (contentWidthRef.current > 0) {
      setShowRightArrow(offsetRef.current + layoutWidthRef.current < contentWidthRef.current - 20);
    }
  }, []);

  const scrollLeft = useCallback(() => {
    const scrollAmount = layoutWidthRef.current * 0.8; // Scroll 80% of visible width
    flatListRef.current?.scrollToOffset({
      offset: Math.max(0, offsetRef.current - scrollAmount),
      animated: true,
    });
  }, []);

  const scrollRight = useCallback(() => {
    const scrollAmount = layoutWidthRef.current * 0.8;
    flatListRef.current?.scrollToOffset({
      offset: Math.min(contentWidthRef.current - layoutWidthRef.current, offsetRef.current + scrollAmount),
      animated: true,
    });
  }, []);

  if (!data || data.length === 0) return null;

  return (
    <View
      style={styles.carouselSection}
      // @ts-ignore - Web specific
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <View style={styles.headerRow}>
        {onViewAll ? (
          // Başlık da hedefe gider (ör. tek listede liste adı → listenin kendisi).
          <Pressable onPress={onViewAll} accessibilityRole="link">
            <Text style={styles.categoryTitle}>{title}</Text>
          </Pressable>
        ) : <Text style={styles.categoryTitle}>{title}</Text>}

        {onViewAll && (
          <Pressable
            onPress={onViewAll}
            accessibilityLabel={viewAllText}
            // @ts-ignore
            style={({hovered}) => [styles.viewAllButton, hovered && styles.viewAllHovered]}
          >
            {!!viewAllText && <Text style={styles.viewAllText}>{viewAllText}</Text>}
            <ChevronRight color="#a3a3a3" size={24} />
          </Pressable>
        )}
      </View>

      <View style={styles.listContainer}>
        <FlatList
          ref={flatListRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          data={data}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={{ paddingRight: 32 }}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          onContentSizeChange={handleContentSizeChange}
          onLayout={handleLayout}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={5}
        />

        {/* Left Arrow */}
        {showLeftArrow && (
          <Pressable
            style={[styles.arrowButton, styles.leftArrow, { opacity: isHovered ? 1 : 0 }]}
            onPress={scrollLeft}
          >
            <ChevronLeft color="#fff" size={32} />
          </Pressable>
        )}

        {/* Right Arrow */}
        {showRightArrow && (
          <Pressable
            style={[styles.arrowButton, styles.rightArrow, { opacity: isHovered ? 1 : 0 }]}
            onPress={scrollRight}
          >
            <ChevronRight color="#fff" size={32} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

// onViewAll bilinçli olarak karşılaştırma DIŞI: parent'lar onu genelde inline arrow
// olarak verir (her render'da yeni referans) ama closure'ın yakaladığı title/data zaten
// burada karşılaştırılıyor — onlar aynıysa onViewAll davranışı da aynıdır.
const WebCarousel = memo(WebCarouselInner, (prev, next) =>
  prev.title === next.title &&
  prev.data === next.data &&
  prev.renderItem === next.renderItem &&
  prev.viewAllText === next.viewAllText &&
  !!prev.onViewAll === !!next.onViewAll
);

export default WebCarousel;

const styles = StyleSheet.create({
  carouselSection: {
    marginBottom: 40,
    position: 'relative',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 16,
    paddingRight: 16, // to align view all nicely if there's an arrow
  },
  categoryTitle: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 4,
    borderRadius: 20,
    ...( { cursor: 'pointer', transition: 'all 0.2s ease' } as any)
  },
  viewAllText: {
    color: '#8CA5B5',
    fontSize: 14,
    fontWeight: '600',
    paddingLeft: 8,
  },
  viewAllHovered: {
    backgroundColor: '#1f2937',
  },
  listContainer: {
    position: 'relative',
  },
  arrowButton: {
    position: 'absolute',
    top: '40%', // Roughly vertically centered on the poster
    transform: [{ translateY: -24 }], // half of its height
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 20,
    transition: 'opacity 0.3s ease, background-color 0.2s ease',
    // @ts-ignore
    cursor: 'pointer',
  } as any,
  leftArrow: {
    left: -20, // Pull out slightly
  },
  rightArrow: {
    right: 12, // Pull out slightly
  }
});
