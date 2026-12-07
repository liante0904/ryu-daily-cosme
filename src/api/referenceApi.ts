import { API_BASE_URL } from '../utils';

export const REFERENCE_CATEGORIES = [
  '블로그 부수입',
  '신혼집 매수후기',
  '재테크 꿀팁',
  '인테리어',
] as const;

export type ReferenceCategory = (typeof REFERENCE_CATEGORIES)[number];

export interface InspectReferencePayload {
  url: string;
  category: ReferenceCategory;
  manual_thumbnail_text?: string;
  manual_video_text?: string;
  manual_caption?: string;
}

export interface InspectReferenceResponse {
  url: string;
  title: string;
  thumbnail_url: string;
  fetch_warning: string;
  thumbnail_analysis: string;
  video_analysis: string;
  caption_analysis: string;
}

export interface ReferenceInsightsResponse {
  category: string;
  count: number;
  top_keywords: string[];
  common_patterns: string[];
  action_tip: string;
}

export async function inspectReferenceUrl(
  token: string,
  body: InspectReferencePayload
): Promise<InspectReferenceResponse> {
  const response = await fetch(`${API_BASE_URL}/ryu/workhub/reference/inspect`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.detail || `레퍼런스 분석 요청에 실패했습니다 (${response.status}).`);
  }
  return payload as InspectReferenceResponse;
}

export async function fetchReferenceInsights(
  token: string,
  category: ReferenceCategory,
  items: Array<{
    title: string;
    thumbnail_analysis: string;
    video_analysis: string;
    caption_analysis: string;
  }>
): Promise<ReferenceInsightsResponse> {
  const response = await fetch(`${API_BASE_URL}/ryu/workhub/reference/insights`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ category, items }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.detail || `공통 인사이트 분석에 실패했습니다 (${response.status}).`);
  }
  return payload as ReferenceInsightsResponse;
}
