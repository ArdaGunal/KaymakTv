import { useCallback, useEffect, useRef, useState } from 'react';
import type { FlatList } from 'react-native';
import type { FeedComment } from '../services/feedSocial';
import { normalizeNotificationId } from '../../notifications/services/notificationRoutes';

type ScrollFailure = { index: number; averageItemLength: number };
type CommentList = Pick<FlatList<FeedComment>, 'scrollToIndex' | 'scrollToOffset'>;

export function createCommentScroll(
  list: () => CommentList | null, index: number, schedule = setTimeout, cancel = clearTimeout,
  onScrolled = () => {},
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;
  let active = true;
  let failed = false;
  const scroll = () => {
    const view = list();
    if (!active || !view) return;
    failed = false;
    view.scrollToIndex({ index, animated: true, viewPosition: 0.2 });
    // VirtualizedList ölçülmemiş bir hedefi aynı çağrıda bildirir.
    if (!failed) onScrolled();
  };
  return {
    start: () => { timer = schedule(scroll, 0); },
    failed: (info: ScrollFailure) => {
      if (!active || info.index !== index) return;
      failed = true;
      if (attempts >= 6) return;
      attempts++;
      list()?.scrollToOffset({ offset: info.averageItemLength * index, animated: false });
      cancel(timer);
      timer = schedule(scroll, 120);
    },
    stop: () => { active = false; cancel(timer); },
  };
}

export function useActivityCommentTarget(comments: readonly FeedComment[], target: string | null, ready: boolean) {
  const listRef = useRef<FlatList<FeedComment>>(null);
  const [laidOut, setLaidOut] = useState(false);
  const current = useRef<ReturnType<typeof createCommentScroll> | null>(null);
  const scrolledTargets = useRef(new Set<string>());
  const commentId = normalizeNotificationId(target);
  const index = ready && commentId ? comments.findIndex((comment) => normalizeNotificationId(comment.id) === commentId) : -1;
  useEffect(() => {
    if (!laidOut || index < 0 || !commentId || scrolledTargets.current.has(commentId)) return;
    const scroll = createCommentScroll(() => listRef.current, index, setTimeout, clearTimeout, () => {
      scrolledTargets.current.add(commentId);
    });
    current.current = scroll;
    scroll.start();
    return () => { scroll.stop(); current.current = null; };
  }, [index, laidOut, commentId]);
  return {
    listRef,
    onLayout: useCallback(() => setLaidOut(true), []),
    onScrollToIndexFailed: useCallback((info: ScrollFailure) => current.current?.failed(info), []),
  };
}
