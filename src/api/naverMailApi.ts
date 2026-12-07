import type { HubWorkItem } from '../types/workHub';
import { API_BASE_URL } from '../utils';
import { createBlankWorkItem } from '../workHubConfig';
import { BLOG_REVIEW_AGENCIES } from '../components/workhub/blogReviewConfig';

export interface NaverMailConnection {
  configured: boolean;
  email_hint: string | null;
  imap_host: string;
  imap_port: number;
}

export interface NaverMailboxOption {
  id: string;
  label: string;
}

export interface NaverMailVerifyResponse {
  connected: boolean;
  email_hint: string;
  mailboxes: string[];
  mailbox_items?: NaverMailboxOption[];
}

export type NaverMailAdCategory = 'beauty' | 'food' | 'other_ad' | 'none';

export interface NaverMailMessage {
  uid: string;
  message_id: string;
  subject: string;
  sender_name: string;
  sender_email: string;
  received_at: string;
  snippet: string;
  is_sponsorship_candidate: boolean;
  matched_keywords: string[];
  ad_category?: NaverMailAdCategory;
}

export interface NaverMailMessageDetail extends NaverMailMessage {
  folder: string;
  to: string;
  body_text: string;
}

export interface NaverMailMessagesResponse {
  folder: string;
  count: number;
  total_count?: number;
  offset?: number;
  next_offset?: number;
  has_more?: boolean;
  messages: NaverMailMessage[];
}

export interface NaverMailTriageExtracted {
  title?: string;
  agency?: string;
  due?: string;
  channel?: string;
  setup?: string;
  revenue?: string;
  attachment?: string;
  link?: string;
}

export interface NaverMailTriageItem {
  mail_key: string;
  uid: string;
  folder: string;
  subject: string;
  sender_name: string;
  sender_email: string;
  received_at: string;
  snippet: string;
  status: 'queued' | 'analyzing' | 'verified' | 'failed';
  is_sponsorship: boolean | null;
  confidence: string;
  summary: string;
  extracted: NaverMailTriageExtracted;
  updated_at: string;
}

export interface NaverMailTriageCounts {
  total: number;
  verified: number;
  sponsorship: number;
  non_sponsorship: number;
  pending: number;
  failed: number;
}

export interface NaverMailTriageResponse {
  counts: NaverMailTriageCounts;
  items: NaverMailTriageItem[];
}

export interface NaverMailTriageSyncResponse {
  fetched: number;
  queued_new: number;
  already_cached: number;
  pending_total: number;
}

export interface FetchNaverMailParams {
  folder?: string;
  limit?: number;
  offset?: number;
  sponsorshipOnly?: boolean;
  includeBody?: boolean;
}

const MAIL_REF_PATTERN = /\[naver-mail:([^\]]+)\]/g;
const ISO_DATE_PATTERN = /\b(20\d{2})[-./](0?[1-9]|1[0-2])[-./](0?[1-9]|[12]\d|3[01])\b/;

async function naverMailRequest<T>(
  token: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/ryu/workhub/naver-mail${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.headers ?? {}),
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('네이버 메일 서버에 연결하지 못했습니다. 네트워크를 확인해 주세요.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.detail || `요청이 실패했습니다 (${response.status}).`);
  }
  return payload as T;
}

export function getNaverMailConnection(
  token: string,
  signal?: AbortSignal
): Promise<NaverMailConnection> {
  return naverMailRequest<NaverMailConnection>(token, '/connection', { signal });
}

export function fetchNaverMailMessageDetail(
  token: string,
  uid: string,
  folder = 'INBOX',
  signal?: AbortSignal
): Promise<NaverMailMessageDetail> {
  const qs = new URLSearchParams({ folder });
  return naverMailRequest<NaverMailMessageDetail>(
    token,
    `/messages/${encodeURIComponent(uid)}?${qs.toString()}`,
    { signal }
  );
}

const BEAUTY_KEYWORDS = [
  '화장품', '코스메틱', '뷰티', '스킨케어', '메이크업', '선크림', '세럼', '앰플',
  '크림', '토너', '클렌징', '마스크팩', '파운데이션', '쿠션', '립스틱', '틴트',
  '피부과', '에스테틱', '클리닉', '성형외과', '리프팅', '레이저', '보톡스', '필러',
  '올리브영', '더샘', '화해', '미용', '헤어', '향수',
];
const FOOD_KEYWORDS = [
  '맛집', '음식점', '식당', '레스토랑', '카페', '베이커리', '디저트', '브런치',
  '고기집', '삼겹살', '한우', '초밥', '스시', '오마카세', '이자카야', '술집',
  '치킨', '피자', '파스타', '한식', '중식', '일식', '양식', '식사권', '다이닝',
  '베이글', '커피', '와인바', '포차', '국밥', '라멘',
];
const OTHER_AD_KEYWORDS = [
  '협찬', '체험단', '광고', '제안', '원고료', '캠페인', '리뷰', '브랜디드',
  '유가', '수주', '제휴', '서포터즈', '인플루언서', '스레드', 'threads', '트위터',
  '유튜브', 'youtube', '틱톡', 'tiktok', '릴스', '인스타', '블로그', '제품',
  '브랜드', '공구', '공동구매', '파트너스',
];

export function classifyMailAdCategory(input: {
  subject?: string;
  sender?: string;
  text?: string;
  isSponsorship?: boolean | null;
  adCategory?: NaverMailAdCategory;
}): NaverMailAdCategory {
  if (input.adCategory && input.adCategory !== 'none') return input.adCategory;
  const haystack = `${input.subject || ''} ${input.sender || ''} ${input.text || ''}`.toLowerCase();
  if (BEAUTY_KEYWORDS.some((kw) => haystack.includes(kw))) return 'beauty';
  if (FOOD_KEYWORDS.some((kw) => haystack.includes(kw))) return 'food';
  if (input.isSponsorship || OTHER_AD_KEYWORDS.some((kw) => haystack.includes(kw))) {
    return 'other_ad';
  }
  return 'none';
}

export function verifyNaverMailConnection(
  token: string,
  signal?: AbortSignal
): Promise<NaverMailVerifyResponse> {
  return naverMailRequest<NaverMailVerifyResponse>(token, '/verify', {
    method: 'POST',
    signal,
  });
}

export function fetchNaverMailMessages(
  token: string,
  params: FetchNaverMailParams = {},
  signal?: AbortSignal
): Promise<NaverMailMessagesResponse> {
  const query = new URLSearchParams();
  if (params.folder) query.set('folder', params.folder);
  if (params.limit) query.set('limit', String(params.limit));
  if (typeof params.offset === 'number' && params.offset > 0) {
    query.set('offset', String(params.offset));
  }
  if (typeof params.sponsorshipOnly === 'boolean') {
    query.set('sponsorship_only', String(params.sponsorshipOnly));
  }
  if (typeof params.includeBody === 'boolean') {
    query.set('include_body', String(params.includeBody));
  }
  const qs = query.toString();
  return naverMailRequest<NaverMailMessagesResponse>(
    token,
    `/messages${qs ? `?${qs}` : ''}`,
    { signal }
  );
}

export function syncNaverMailTriage(
  token: string,
  params: { folder?: string; days?: number; limit?: number } = {},
  signal?: AbortSignal
): Promise<NaverMailTriageSyncResponse> {
  const query = new URLSearchParams();
  if (params.folder) query.set('folder', params.folder);
  if (params.days) query.set('days', String(params.days));
  if (params.limit) query.set('limit', String(params.limit));
  const qs = query.toString();
  return naverMailRequest<NaverMailTriageSyncResponse>(
    token,
    `/triage/sync${qs ? `?${qs}` : ''}`,
    { method: 'POST', signal }
  );
}

export function fetchNaverMailTriage(
  token: string,
  params: { onlySponsorship?: boolean; limit?: number } = {},
  signal?: AbortSignal
): Promise<NaverMailTriageResponse> {
  const query = new URLSearchParams();
  if (typeof params.onlySponsorship === 'boolean') {
    query.set('only_sponsorship', String(params.onlySponsorship));
  }
  if (params.limit) query.set('limit', String(params.limit));
  const qs = query.toString();
  return naverMailRequest<NaverMailTriageResponse>(
    token,
    `/triage${qs ? `?${qs}` : ''}`,
    { signal }
  );
}

export function retryFailedNaverMailTriage(
  token: string,
  signal?: AbortSignal
): Promise<{ requeued: number }> {
  return naverMailRequest<{ requeued: number }>(token, '/triage/retry-failed', {
    method: 'POST',
    signal,
  });
}

export function mailRefKey(msg: Pick<NaverMailMessage, 'uid' | 'message_id'>): string {
  return (msg.message_id || msg.uid).trim();
}

export function extractRegisteredMailRefs(items: HubWorkItem[]): Set<string> {
  const refs = new Set<string>();
  for (const item of items) {
    if (!item.memo) continue;
    for (const match of item.memo.matchAll(MAIL_REF_PATTERN)) {
      if (match[1]) refs.add(match[1].trim());
    }
  }
  return refs;
}

export function formatMailDate(iso: string): string {
  if (!iso) return '날짜 없음';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function extractIsoDateFromText(text: string): string {
  const match = text.match(ISO_DATE_PATTERN);
  if (!match) return '';
  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
}

export function detectAgencyFromMail(msg: NaverMailMessage): string {
  const haystack = `${msg.subject} ${msg.sender_name} ${msg.sender_email}`.toLowerCase();
  const matched = BLOG_REVIEW_AGENCIES.find(
    (agency) => agency !== '기타' && haystack.includes(agency.toLowerCase())
  );
  return matched || msg.sender_name || msg.sender_email || '';
}

function buildMailMemo(msg: NaverMailMessage): string {
  const sender = msg.sender_email && msg.sender_name !== msg.sender_email
    ? `${msg.sender_name} <${msg.sender_email}>`
    : msg.sender_name || msg.sender_email || '발신자 미상';
  const lines = [
    `발신: ${sender}`,
    `수신: ${formatMailDate(msg.received_at)}`,
  ];
  if (msg.snippet) lines.push('', msg.snippet);
  lines.push('', `[naver-mail:${mailRefKey(msg)}]`);
  return lines.join('\n');
}

export function buildBlogItemFromMail(msg: NaverMailMessage): HubWorkItem {
  const base = createBlankWorkItem('개인', '블로그');
  return {
    ...base,
    title: msg.subject,
    agency: detectAgencyFromMail(msg),
    due: extractIsoDateFromText(`${msg.subject} ${msg.snippet}`),
    memo: buildMailMemo(msg),
  };
}

export function buildTodoItemFromMail(msg: NaverMailMessage): HubWorkItem {
  const base = createBlankWorkItem('개인', '해야 할 일');
  return {
    ...base,
    title: `[메일] ${msg.subject}`,
    due: extractIsoDateFromText(`${msg.subject} ${msg.snippet}`),
    memo: buildMailMemo(msg),
  };
}

export function buildBlogItemFromTriage(item: NaverMailTriageItem): HubWorkItem {
  const base = createBlankWorkItem('개인', '블로그');
  const ext = item.extracted || {};
  const memoLines = [
    item.summary ? `AI 요약: ${item.summary}` : '',
    `발신: ${item.sender_name || item.sender_email || '발신자 미상'}`,
    `수신: ${formatMailDate(item.received_at)}`,
    item.snippet ? `\n${item.snippet}` : '',
    `\n[naver-mail:${item.mail_key}]`,
  ].filter(Boolean);
  return {
    ...base,
    title: ext.title || item.subject,
    agency: ext.agency || item.sender_name || item.sender_email || '',
    due: ext.due || extractIsoDateFromText(`${item.subject} ${item.snippet}`),
    channel: ext.channel || '',
    setup: ext.setup || '미정',
    revenue: ext.revenue ? ext.revenue.replace(/[^0-9]/g, '') : '',
    attachment: ext.attachment || '',
    link: ext.link || '',
    memo: memoLines.join('\n'),
  };
}

export function buildTodoItemFromTriage(item: NaverMailTriageItem): HubWorkItem {
  const base = createBlankWorkItem('개인', '해야 할 일');
  const ext = item.extracted || {};
  const memoLines = [
    item.summary ? `AI 요약: ${item.summary}` : '',
    `발신: ${item.sender_name || item.sender_email || '발신자 미상'}`,
    item.snippet ? `\n${item.snippet}` : '',
    `\n[naver-mail:${item.mail_key}]`,
  ].filter(Boolean);
  return {
    ...base,
    title: `[수주] ${ext.title || item.subject}`,
    due: ext.due || extractIsoDateFromText(`${item.subject} ${item.snippet}`),
    memo: memoLines.join('\n'),
  };
}
