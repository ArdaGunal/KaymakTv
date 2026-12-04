import type { FeedActivity } from '../types';

export function isUserPublished(activity: Pick<FeedActivity, 'kartTuru'>): boolean {
  return activity.kartTuru === 'gonderi';
}
