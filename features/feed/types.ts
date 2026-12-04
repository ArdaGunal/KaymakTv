export type FeedActivityType =
  | 'watched_episode' | 'watched_movie' | 'started_show' | 'completed_show'
  | 'rated' | 'posted' | 'reviewed';

export type FeedMediaType = 'show' | 'movie';

export interface FeedUser {
  id: string;
  traktSlug: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface FeedActivity {
  id: string;
  kartTuru: 'gonderi' | 'sistem';
  user: FeedUser;
  activityType: FeedActivityType;
  showId?: number;
  mediaType?: FeedMediaType;
  tmdbId?: number;
  showTitle?: string;
  showPosterUrl: string | null;
  episodeNumber?: string;
  rating?: number;
  activityAt: string;
  tekrar?: boolean;
  kaynakOlayId?: string;
  note?: string | null;
  noteSpoiler?: boolean;
  likeCount: number;
  commentCount: number;
  isLikedByMe?: boolean;
}

export interface MarathonActivity {
  id: string;
  kartTuru: 'maraton';
  user: FeedUser;
  showId?: number;
  mediaType: 'show';
  tmdbId?: number;
  showTitle: string;
  showPosterUrl: string | null;
  episodeCount: number;
  episodeRange: string;
  firstEpisode: string;
  lastEpisode: string;
  activityAt: string;
  tekrar?: boolean;
  tekrarSayisi: number;
  originalActivityIds: string[];
}

export type FeedItem = FeedActivity | MarathonActivity;

export function isMarathonActivity(item: FeedItem): item is MarathonActivity {
  return item.kartTuru === 'maraton';
}
