import type { HubWorkItem, WorkHubRepository } from '../types/workHub';
import { LEGACY_IMPORT_KEY, LEGACY_ITEMS_KEY, readLegacyWorkHubItems } from '../storage/legacyWorkHubStorage';

export async function migrateLegacyWorkHubItems(
  repository: WorkHubRepository,
  accessToken: string,
  remoteItems: HubWorkItem[]
): Promise<HubWorkItem[]> {
  if (localStorage.getItem(LEGACY_IMPORT_KEY) === '1') return remoteItems;

  const legacyItems = readLegacyWorkHubItems();
  const existingIds = new Set(remoteItems.map((item) => item.id));
  let importedAny = false;

  for (const item of legacyItems) {
    if (existingIds.has(item.id)) continue;
    await repository.save(accessToken, item);
    existingIds.add(item.id);
    importedAny = true;
  }

  localStorage.removeItem(LEGACY_ITEMS_KEY);
  localStorage.setItem(LEGACY_IMPORT_KEY, '1');
  return importedAny ? repository.list(accessToken) : remoteItems;
}
