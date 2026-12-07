import type { HubArea, HubPriority, HubStatus, HubWorkItem } from './types/workHub';
import { createUuid } from './utils';

export const HUB_CATEGORIES: Record<HubArea, string[]> = {
  개인: ['해야 할 일', '실험실', '레퍼런스', '경제 인스타', '블로그', '네이버 메일함', '여행·호캉스', '집', '차량', '통신', '캘린더', 'SNS 캘린더'],
  회사: ['더샘 마케팅', 'mafia'],
};

export const LIFE_CATEGORIES = ['여행·호캉스', '집', '차량', '통신'] as const;
export const LIFE_CYCLES = ['일회성', '월간', '연간', '수시', '미정'] as const;
export const isLifeCategory = (area: HubArea, category: string): boolean =>
  area === '개인' && (LIFE_CATEGORIES as readonly string[]).includes(category);

export const HUB_STATUSES: HubStatus[] = ['할 일', '진행 중', '보류', '완료'];
export const HUB_PRIORITIES: HubPriority[] = ['높음', '보통', '낮음'];
export const HUB_SETUP_OPTIONS = ['미정', '직접 확인 필요', '준비 중', '운영 중', '중단'] as const;

export function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayIsoDate(): string {
  return toLocalIsoDate(new Date());
}

export function getIsoDateInDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toLocalIsoDate(date);
}

export function getTodayEnglishWeekday(): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(new Date()).toUpperCase();
}

export function createBlankWorkItem(area: HubArea, category: string): HubWorkItem {
  return {
    id: createUuid(),
    area,
    category,
    title: '',
    status: '할 일',
    priority: '보통',
    owner: '지영',
    due: '',
    memo: '',
    link: '',
    attachment: '',
    updated: new Date().toISOString(),
    channel: '',
    spend: '',
    revenue: '',
    roas: '',
    cvr: '',
    ctr: '',
    creative: '',
    setup: '미정',
    agency: '',
  };
}

export function calcAverageMetric(items: HubWorkItem[], key: 'roas' | 'cvr' | 'ctr'): string {
  const nums = items.map((item) => Number(item[key])).filter((value) => value > 0);
  return nums.length ? (nums.reduce((sum, value) => sum + value, 0) / nums.length).toFixed(1) : '—';
}
