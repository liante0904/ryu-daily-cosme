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

export interface NaverMailVerifyResponse {
  connected: boolean;
  email_hint: string;
  mailboxes: string[];
}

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
}

export interface NaverMailMessagesResponse {
  folder: string;
  count: number;
  messages: NaverMailMessage[];
}

export interface FetchNaverMailParams {
  folder?: string;
  limit?: number;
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
