import { useEffect, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';

export function useUpcomingTab() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const router = useRouter();
  const initialTab = tab === 'yaklasan' ? 'yaklasan' : 'izleme';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [renderedTab, setRenderedTab] = useState(initialTab);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (tab !== 'yaklasan') return;
    clearTimeout(timer.current);
    setActiveTab('yaklasan');
    setRenderedTab('yaklasan');
  }, [tab]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const handleTabChange = (next: string) => {
    clearTimeout(timer.current);
    setActiveTab(next);
    timer.current = setTimeout(() => setRenderedTab(next), 50);
    if (tab === 'yaklasan' && next !== tab) router.setParams({ tab: undefined });
  };
  return { activeTab, renderedTab, handleTabChange };
}
