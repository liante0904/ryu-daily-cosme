import type { HubWorkItem } from '../types/workHub';
import { normalizeWorkHubItem } from '../domain/workHubItem';

export const LEGACY_ITEMS_KEY = 'jiyoung-work-hub-v1';
export const LEGACY_IMPORT_KEY = 'jiyoung-work-hub-pg-imported-v1';

export function readLegacyWorkHubItems(): HubWorkItem[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LEGACY_ITEMS_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is Partial<HubWorkItem> => Boolean(entry && typeof entry === 'object'))
      .map(normalizeWorkHubItem);
  } catch {
    return [];
  }
}
