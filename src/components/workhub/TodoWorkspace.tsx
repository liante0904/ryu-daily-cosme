import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import type { HubWorkItem } from '../../types/workHub';
import { createBlankWorkItem } from '../../workHubConfig';
import './TodoWorkspace.css';

type Props = {
  items: HubWorkItem[];
  onSave: (item: HubWorkItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
};

function TodoRow({
  item,
  onSave,
  onDelete,
}: {
  item: HubWorkItem;
  onSave: Props['onSave'];
  onDelete: Props['onDelete'];
}) {
  const [title, setTitle] = useState(item.title);
  const [due, setDue] = useState(item.due);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (changes: Partial<HubWorkItem>) => {
    setBusy(true);
    setError('');
    try {
      await onSave({ ...item, ...changes, updated: new Date().toISOString() });
    } catch {
      setError('저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`'${item.title || '이 할 일'}'을(를) 삭제할까요?`)) return;
    setBusy(true);
    setError('');
    try {
      await onDelete(item.id);
    } catch {
      setError('삭제하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <tr className={item.status === '완료' ? 'todo-done' : ''}>
      <td>
        <input
          type="checkbox"
          aria-label={`${item.title} 완료`}
          checked={item.status === '완료'}
          disabled={busy}
          onChange={(event) => void save({ status: event.target.checked ? '완료' : '할 일' })}
        />
      </td>
      <td>
        <input
          type="date"
          aria-label={`${item.title} 기한`}
          value={due}
          disabled={busy}
          onChange={(event) => setDue(event.target.value)}
          onBlur={() => {
            if (due !== item.due) void save({ due });
          }}
        />
      </td>
      <td>
        <input
          aria-label="해야 할 일 수정"
          value={title}
          disabled={busy}
          maxLength={180}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            if (title.trim() && title.trim() !== item.title) void save({ title: title.trim() });
            else if (!title.trim()) setTitle(item.title);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
        {error && (
          <span className="todo-error" role="alert">
            {error}
          </span>
        )}
      </td>
      <td className="todo-delete-cell">
        <button
          type="button"
          className="todo-delete-btn"
          aria-label={`${item.title || '할 일'} 삭제`}
          disabled={busy}
          onClick={() => void remove()}
        >
          <Trash2 size={15} />
        </button>
      </td>
    </tr>
  );
}

export function TodoWorkspace({ items, onSave, onDelete }: Props) {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [hideCompleted, setHideCompleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const allTasks = useMemo(
    () =>
      items
        .filter((item) => item.area === '개인' && item.category === '해야 할 일')
        .sort((a, b) => {
          const aDone = a.status === '완료';
          const bDone = b.status === '완료';
          if (aDone !== bDone) return aDone ? 1 : -1;
          if (a.due !== b.due) {
            if (!a.due) return 1;
            if (!b.due) return -1;
            return a.due.localeCompare(b.due);
          }
          return b.updated.localeCompare(a.updated);
        }),
    [items]
  );

  const completedCount = useMemo(
    () => allTasks.filter((item) => item.status === '완료').length,
    [allTasks]
  );

  const visibleTasks = useMemo(
    () => (hideCompleted ? allTasks.filter((item) => item.status !== '완료') : allTasks),
    [allTasks, hideCompleted]
  );

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave({ ...createBlankWorkItem('개인', '해야 할 일'), title: title.trim(), due });
      setTitle('');
      setDue('');
    } catch {
      setError('추가하지 못했어요. 입력한 내용은 유지돼요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="todo-workspace" aria-label="해야 할 일">
      <div className="todo-toolbar">
        <span className="todo-summary">
          미완료 {allTasks.length - completedCount}건 · 완료 {completedCount}건
        </span>
        <label className="todo-toggle">
          <input
            type="checkbox"
            checked={hideCompleted}
            onChange={(event) => setHideCompleted(event.target.checked)}
          />
          <span>완료 항목 숨기기</span>
        </label>
      </div>
      <form onSubmit={(event) => void add(event)}>
        <div className="todo-scroll">
          <table className="todo-table">
            <thead>
              <tr>
                <th scope="col">완료</th>
                <th scope="col">기한</th>
                <th scope="col">해야 할 일</th>
                <th scope="col" className="todo-delete-head">
                  삭제
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleTasks.map((item) => (
                <TodoRow
                  key={`${item.id}:${item.updated}`}
                  item={item}
                  onSave={onSave}
                  onDelete={onDelete}
                />
              ))}
              <tr>
                <td>
                  <input type="checkbox" disabled aria-label="새 할 일 완료" />
                </td>
                <td>
                  <input
                    type="date"
                    aria-label="새 할 일 기한"
                    value={due}
                    disabled={busy}
                    onChange={(event) => setDue(event.target.value)}
                  />
                </td>
                <td>
                  <input
                    aria-label="새 해야 할 일"
                    placeholder="해야 할 일을 입력하세요"
                    value={title}
                    required
                    maxLength={180}
                    disabled={busy}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <div className="todo-actions">
          <span>할 일과 기한은 표에서 수정하면 자동 저장되며, 기한이 빠른 미완료 항목이 위로 정렬돼요.</span>
          <button className="primary-btn" type="submit" disabled={busy || !title.trim()}>
            {busy ? '저장 중…' : '추가'}
          </button>
        </div>
        {error && (
          <p className="todo-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
