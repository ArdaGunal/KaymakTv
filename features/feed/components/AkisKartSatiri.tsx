import React from 'react';
import { isMarathonActivity, type FeedItem } from '../types';
import FeedCard from './FeedCard';
import MarathonFeedCard from './MarathonFeedCard';

export default function AkisKartSatiri({ kart, onDelete }: {
  kart: FeedItem;
  onDelete?: (kart: FeedItem) => Promise<unknown>;
}) {
  const onDeleteActivity = onDelete ? async () => { await onDelete(kart); } : undefined;
  return isMarathonActivity(kart)
    ? <MarathonFeedCard activity={kart} onDeleteActivity={onDeleteActivity} />
    : <FeedCard activity={kart} onDeleteActivity={onDeleteActivity} />;
}
