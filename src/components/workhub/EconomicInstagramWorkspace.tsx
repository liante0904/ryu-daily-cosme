import { useState } from 'react';
import { CalendarDays, LayoutGrid, ListTodo } from 'lucide-react';
import type { HubWorkItem } from '../../types/workHub';
import { WorkHubCalendar } from './WorkHubCalendar';
import { WorkHubTableView } from './WorkHubTableView';
import { InstagramFeedPreview } from './InstagramFeedPreview';
import './EconomicInstagramWorkspace.css';

type EconomicInstagramWorkspaceProps = {
  items: HubWorkItem[];
  filteredItems: HubWorkItem[];
  query: string;
  statusFilter: string;
  token?: string | null;
  testMode?: boolean;
  onQueryChange: (query: string) => void;
  onStatusFilterChange: (status: string) => void;
  onAdd: (date: string) => void;
  onQuickAdd: (date: string, title: string, format: string) => Promise<void>;
  onEdit: (item: HubWorkItem) => void;
};

export function EconomicInstagramWorkspace({
  items,
  filteredItems,
  query,
  statusFilter,
  token,
  testMode,
  onQueryChange,
  onStatusFilterChange,
  onAdd,
  onQuickAdd,
  onEdit,
}: EconomicInstagramWorkspaceProps) {
  const [sheet, setSheet] = useState<'calendar' | 'feed' | 'list'>('calendar');

  return (
    <section className="instagram-workspace">
      <div className="instagram-sheet-tabs" role="tablist" aria-label="경제 인스타 시트">
        <button
          className={sheet === 'calendar' ? 'active' : ''}
          role="tab"
          aria-selected={sheet === 'calendar'}
          onClick={() => setSheet('calendar')}
        >
          <CalendarDays size={16} /> 캘린더
        </button>
        <button
          className={sheet === 'feed' ? 'active' : ''}
          role="tab"
          aria-selected={sheet === 'feed'}
          onClick={() => setSheet('feed')}
        >
          <LayoutGrid size={16} /> @studio_lamer_ 피드 미리보기
        </button>
        <button
          className={sheet === 'list' ? 'active' : ''}
          role="tab"
          aria-selected={sheet === 'list'}
          onClick={() => setSheet('list')}
        >
          <ListTodo size={16} /> 기록 목록
        </button>
      </div>

      {sheet === 'calendar' ? (
        <WorkHubCalendar
          category="경제 인스타"
          items={items}
          onAdd={onAdd}
          onQuickAdd={onQuickAdd}
          onEdit={onEdit}
        />
      ) : sheet === 'feed' ? (
        <InstagramFeedPreview token={token} testMode={testMode} />
      ) : (
        <WorkHubTableView
          area="개인"
          category="경제 인스타"
          allItems={items}
          filteredItems={filteredItems}
          query={query}
          statusFilter={statusFilter}
          onQueryChange={onQueryChange}
          onStatusFilterChange={onStatusFilterChange}
          onAddNew={() => onAdd('')}
          onEditItem={onEdit}
        />
      )}
    </section>
  );
}
