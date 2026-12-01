export type HubArea = '개인' | '회사';
export type HubStatus = '할 일' | '진행 중' | '보류' | '완료';
export type HubPriority = '높음' | '보통' | '낮음';

export interface HubWorkItem {
  id: string;
  area: HubArea;
  category: string;
  title: string;
  status: HubStatus;
  priority: HubPriority;
  owner: string;
  due: string;
  memo: string;
  link: string;
  attachment: string;
  updated: string;
  channel: string;
  spend: string;
  revenue: string;
  roas: string;
  cvr: string;
  ctr: string;
  creative: string;
  setup: string;
  agency: string;
}

export interface LoginResponse {
  token: string;
  expires_at: number;
}

export interface WorkHubRepository {
  login(username: string, password: string): Promise<LoginResponse>;
  list(token: string): Promise<HubWorkItem[]>;
  save(token: string, item: HubWorkItem): Promise<HubWorkItem>;
  remove(token: string, id: string): Promise<void>;
}
