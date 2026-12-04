import { useMemo } from 'react';
import { CalendarDays, CircleHelp, Filter, FlaskConical, Plus, Search } from 'lucide-react';
import type { HubArea, HubWorkItem } from '../../types/workHub';
import type { HubDueFilter } from '../../hooks/useWorkHubNavigation';
import { calcAverageMetric, getIsoDateInDays, HUB_STATUSES, isLifeCategory } from '../../workHubConfig';
import { EmptyState, PriorityLabel, StatusPill } from './WorkHubBadges';

const DUE_FILTERS: HubDueFilter[] = ['전체', '오늘', '마감 임박', '기한 초과'];

type WorkHubTableViewProps = {
  area: HubArea;
  category: string;
  allItems: HubWorkItem[];
  filteredItems: HubWorkItem[];
  query: string;
  statusFilter: string;
  dueFilter?: HubDueFilter;
  onQueryChange: (query: string) => void;
  onStatusFilterChange: (status: string) => void;
  onDueFilterChange?: (due: HubDueFilter) => void;
  onAddNew: () => void;
  onEditItem: (item: HubWorkItem) => void;
};

export function WorkHubTableView({
  area,
  category,
  allItems,
  filteredItems,
  query,
  statusFilter,
  dueFilter = '전체',
  onQueryChange,
  onStatusFilterChange,
  onDueFilterChange,
  onAddNew,
  onEditItem,
}: WorkHubTableViewProps) {
  const isCompanyMarketing = category === '더샘 마케팅' && area === '회사';
  const isPersonalLab = category === '실험실' && area === '개인';
  const isLife = isLifeCategory(area, category);

  const lifeStats = useMemo(() => {
    if (!isLife) return null;
    const dueWeek = getIsoDateInDays(7);
    let active = 0;
    let upcoming = 0;
    let budget = 0;
    for (const item of filteredItems) {
      if (item.status !== '완료') {
        active += 1;
        if (item.due && item.due <= dueWeek) upcoming += 1;
      }
      const amount = Number(item.spend);
      if (amount > 0) budget += amount;
    }
    return { total: filteredItems.length, active, upcoming, budget };
  }, [isLife, filteredItems]);

  return (
    <>
      {isLife && lifeStats && (
        <div className="metrics-grid">
          {[
            ['전체 기록', `${lifeStats.total}건`],
            ['진행·예정', `${lifeStats.active}건`],
            ['7일 이내 일정', `${lifeStats.upcoming}건`],
            ['예산 · 지출 합계', `${lifeStats.budget.toLocaleString()}원`],
          ].map(([label, value]) => (
            <div className="metric" key={label}>
              <small>{label}</small>
              <b>{value}</b>
            </div>
          ))}
        </div>
      )}

      {isCompanyMarketing && (
        <div className="metrics-grid">
          {[
            ['광고비', `${filteredItems.reduce((sum, item) => sum + (Number(item.spend) || 0), 0).toLocaleString()}원`],
            ['매출', `${filteredItems.reduce((sum, item) => sum + (Number(item.revenue) || 0), 0).toLocaleString()}원`],
            ['평균 ROAS', `${calcAverageMetric(filteredItems, 'roas')}x`],
            ['평균 CVR / CTR', `${calcAverageMetric(filteredItems, 'cvr')}% / ${calcAverageMetric(filteredItems, 'ctr')}%`],
          ].map(([label, value]) => (
            <div className="metric" key={label}>
              <small>{label}</small>
              <b>{value}</b>
            </div>
          ))}
        </div>
      )}

      {isPersonalLab && (
        <div className="lab-banner">
          <span className="lab-symbol">
            <FlaskConical size={20} />
          </span>
          <div>
            <b>지영의 실험실</b>
            <p>아이디어를 작게 시험하고, 결과를 기록해 다음 시도로 연결해 보세요.</p>
          </div>
          <span className="lab-tag">
            실험 기록 {allItems.filter((item) => item.category === '실험실').length}
          </span>
        </div>
      )}

      <div className="panel table-panel">
        <div className="toolbar">
          <div className="searchbox">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="제목, 메모, 채널 검색"
            />
          </div>
          <div className="filterbox">
            <Filter size={15} />
            <select
              value={statusFilter}
              onChange={(event) => onStatusFilterChange(event.target.value)}
            >
              {['전체', ...HUB_STATUSES].map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </div>
          {onDueFilterChange && (
            <div className="filterbox">
              <CalendarDays size={15} />
              <select
                aria-label="마감 기한 필터"
                value={dueFilter}
                onChange={(event) => onDueFilterChange(event.target.value as HubDueFilter)}
              >
                {DUE_FILTERS.map((option) => (
                  <option key={option} value={option}>
                    {option === '전체' ? '기한 전체' : option}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button className="primary-btn compact-btn" onClick={onAddNew}>
            <Plus size={16} /> 항목 추가
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{isLife ? '항목' : '업무'}</th>
                <th>상태</th>
                {!isLife && <th>우선순위</th>}
                <th>{isLife ? '주기' : '담당자'}</th>
                {isLife && <th>예산 · 금액</th>}
                <th>{isLife ? '결제 · 갱신일' : '마감일'}</th>
                {isCompanyMarketing && (
                  <>
                    <th>채널 / 소재</th>
                    <th>광고비</th>
                    <th>매출</th>
                    <th>ROAS</th>
                    <th>CVR · CTR</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => (
                <tr key={item.id} onClick={() => onEditItem(item)}>
                  <td>
                    <div className="task-title">{item.title || '제목 없음'}</div>
                    <div className="task-meta">
                      {item.category}
                      {item.memo && ` · ${item.memo}`}
                    </div>
                  </td>
                  <td>
                    <StatusPill status={item.status} />
                  </td>
                  {!isLife && (
                    <td>
                      <PriorityLabel priority={item.priority} />
                    </td>
                  )}
                  <td>{isLife ? (item.setup || '미정') : (item.owner || '—')}</td>
                  {isLife && <td>{item.spend ? `${Number(item.spend).toLocaleString()}원` : '—'}</td>}
                  <td>{item.due || '—'}</td>
                  {isCompanyMarketing && (
                    <>
                      <td>
                        {item.channel || '—'}
                        {item.creative && <small className="table-sub">{item.creative}</small>}
                      </td>
                      <td>{item.spend ? `${Number(item.spend).toLocaleString()}원` : '—'}</td>
                      <td>{item.revenue ? `${Number(item.revenue).toLocaleString()}원` : '—'}</td>
                      <td>{item.roas ? `${item.roas}x` : '—'}</td>
                      <td>
                        {item.cvr || '—'}% · {item.ctr || '—'}%
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!filteredItems.length && (
            <EmptyState text="조건에 맞는 항목이 없습니다. 새 항목을 추가해 보세요." />
          )}
        </div>

        {isCompanyMarketing && (
          <div className="integration-note">
            <CircleHelp size={15} />
            <span>
              광고 플랫폼 자동 연동·수치 수집 방식: <b>미정</b> · 현재 입력 데이터 기준으로 요약합니다.
            </span>
          </div>
        )}
      </div>
    </>
  );
}
