import { useCallback, useEffect, useMemo, useState } from 'react';
import type { HubArea, HubWorkItem } from '../types/workHub';
import { LEGACY_BLOG_CATEGORY } from '../components/workhub/blogReviewConfig';
import { getIsoDateInDays, getTodayIsoDate } from '../workHubConfig';

export type HubDueFilter = '전체' | '오늘' | '마감 임박' | '기한 초과';

type WorkHubLocation = {
  area: HubArea;
  category: string;
  view: string;
};

const HISTORY_STATE_KEY = '__ryuWorkHubLocation';
const DEFAULT_LOCATION: WorkHubLocation = {
  area: '개인',
  category: '실험실',
  view: '대시보드',
};

function locationFromHistoryState(state: unknown): WorkHubLocation | null {
  if (!state || typeof state !== 'object') return null;
  const stored = (state as Record<string, unknown>)[HISTORY_STATE_KEY];
  if (!stored || typeof stored !== 'object') return null;
  const location = stored as Partial<WorkHubLocation>;
  if (typeof location.category !== 'string' || typeof location.view !== 'string') return null;
  return {
    area: location.area === '회사' ? '회사' : '개인',
    category: location.category,
    view: location.view,
  };
}

function initialLocation(): WorkHubLocation {
  if (typeof window === 'undefined') return DEFAULT_LOCATION;
  return locationFromHistoryState(window.history.state) ?? DEFAULT_LOCATION;
}

function withLocationInHistory(state: unknown, location: WorkHubLocation) {
  const base = state && typeof state === 'object' ? (state as Record<string, unknown>) : {};
  return { ...base, [HISTORY_STATE_KEY]: location };
}

export function useWorkHubNavigation(items: HubWorkItem[]) {
  const [location, setLocation] = useState<WorkHubLocation>(initialLocation);
  const { area, category, view } = location;
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('전체');
  const [dueFilter, setDueFilter] = useState<HubDueFilter>('전체');
  const [mobileNav, setMobileNav] = useState(false);

  const filteredItems = useMemo(() => {
    const today = getTodayIsoDate();
    const dueLimit = getIsoDateInDays(3);

    return items
      .filter(
        (item) =>
          (view === '대시보드' || view === '전체 업무'
            ? true
            : item.area === area &&
              (item.category === category ||
                (category === '블로그' && item.category === LEGACY_BLOG_CATEGORY))) &&
          (!query ||
            `${item.title} ${item.category} ${item.memo} ${item.channel} ${item.agency}`
              .toLowerCase()
              .includes(query.toLowerCase())) &&
          (statusFilter === '전체' || item.status === statusFilter) &&
          (dueFilter === '전체' ||
            (dueFilter === '오늘' && item.status !== '완료' && item.due === today) ||
            (dueFilter === '마감 임박' && item.status !== '완료' && Boolean(item.due) && item.due <= dueLimit) ||
            (dueFilter === '기한 초과' && item.status !== '완료' && Boolean(item.due) && item.due < today))
      )
      .sort((a, b) => b.updated.localeCompare(a.updated));
  }, [items, view, area, category, query, statusFilter, dueFilter]);

  useEffect(() => {
    if (!locationFromHistoryState(window.history.state)) {
      window.history.replaceState(
        withLocationInHistory(window.history.state, DEFAULT_LOCATION),
        '',
        window.location.href
      );
    }

    const restoreLocation = (event: PopStateEvent) => {
      const nextLocation = locationFromHistoryState(event.state) ?? DEFAULT_LOCATION;
      if (!locationFromHistoryState(event.state)) {
        window.history.replaceState(
          withLocationInHistory(event.state, nextLocation),
          '',
          window.location.href
        );
      }
      setLocation(nextLocation);
      setQuery('');
      setStatusFilter('전체');
      setDueFilter('전체');
      setMobileNav(false);
    };

    window.addEventListener('popstate', restoreLocation);
    return () => window.removeEventListener('popstate', restoreLocation);
  }, []);

  const navigate = useCallback((nextLocation: WorkHubLocation) => {
    if (
      location.area !== nextLocation.area ||
      location.category !== nextLocation.category ||
      location.view !== nextLocation.view
    ) {
      window.history.pushState(
        withLocationInHistory(window.history.state, nextLocation),
        '',
        window.location.href
      );
      setLocation(nextLocation);
    }
    setMobileNav(false);
  }, [location]);

  const chooseArea = useCallback(
    (nextArea: HubArea) => {
      setDueFilter('전체');
      navigate({
        area: nextArea,
        category: nextArea === '개인' ? '실험실' : '더샘 마케팅',
        view: '대시보드',
      });
    },
    [navigate]
  );

  const changeArea = useCallback(
    (nextArea: HubArea) => navigate({ ...location, area: nextArea }),
    [location, navigate]
  );

  const go = useCallback(
    (nextView: string, nextCategory?: string, nextArea?: HubArea) => {
      if (nextView !== '전체 업무') {
        setDueFilter('전체');
      }
      navigate({
        area: nextArea ?? location.area,
        category: nextCategory ?? location.category,
        view: nextView,
      });
    },
    [location, navigate]
  );

  return {
    area,
    category,
    view,
    query,
    setQuery,
    statusFilter,
    setStatusFilter,
    dueFilter,
    setDueFilter,
    mobileNav,
    setMobileNav,
    filteredItems,
    chooseArea,
    changeArea,
    go,
  };
}
