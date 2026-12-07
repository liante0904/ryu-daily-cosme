import { API_BASE_URL } from '../utils';

export interface InstagramFeedItem {
  id: string;
  caption: string;
  media_type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM' | string;
  image_url: string;
  permalink: string;
  timestamp: string;
}

export interface InstagramFeedResponse {
  configured: boolean;
  username: string;
  env_path: string;
  items: InstagramFeedItem[];
  message?: string;
}

export async function fetchInstagramFeed(
  token: string,
  limit = 18,
  signal?: AbortSignal
): Promise<InstagramFeedResponse> {
  const response = await fetch(
    `${API_BASE_URL}/ryu/workhub/instagram/feed?limit=${encodeURIComponent(String(limit))}`,
    {
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.detail || `인스타그램 피드 조회에 실패했습니다 (${response.status}).`);
  }
  return payload as InstagramFeedResponse;
}
