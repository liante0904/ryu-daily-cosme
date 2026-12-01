import { useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { arrayMove } from '@dnd-kit/sortable';
import { Download, GripVertical, Pencil, Save, Search, Trash2, X } from 'lucide-react';
import type { Keyword } from '../KeywordItem';

type KeywordListPanelProps = {
  keywords: Keyword[];
  isLoading: boolean;
  onAddFromBulk: (keywords: string[]) => void;
  onClearAll: () => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, value: string) => void;
  onReorder: (keywords: Keyword[]) => void;
  onRunSearch: () => void;
};

function SortableKeywordRow({
  keyword,
  isLoading,
  onRemove,
  onUpdate,
}: {
  keyword: Keyword;
  isLoading: boolean;
  onRemove: (id: string) => void;
  onUpdate: (id: string, value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(keyword.text);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: keyword.id,
    disabled: editing || isLoading,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };

  const save = () => {
    const value = draft.trim();
    if (value) onUpdate(keyword.id, value);
    else setDraft(keyword.text);
    setEditing(false);
  };

  return (
    <li ref={setNodeRef} style={style} className={`kt-keyword-row ${isDragging ? 'dragging' : ''}`}>
      <button className="kt-drag-handle" aria-label={`${keyword.text} 순서 이동`} {...attributes} {...listeners} disabled={isLoading}>
        <GripVertical size={17} />
      </button>
      {editing ? (
        <input
          className="kt-keyword-edit"
          value={draft}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save();
            if (event.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <span className="kt-keyword-text">{keyword.text}</span>
      )}
      <div className="kt-row-actions">
        {editing ? (
          <>
            <button aria-label="수정 저장" onClick={save}><Save size={16} /></button>
            <button aria-label="수정 취소" onClick={() => setEditing(false)}><X size={16} /></button>
          </>
        ) : (
          <>
            <button aria-label={`${keyword.text} 수정`} disabled={isLoading} onClick={() => { setDraft(keyword.text); setEditing(true); }}><Pencil size={15} /></button>
            <button aria-label={`${keyword.text} 삭제`} disabled={isLoading} onClick={() => onRemove(keyword.id)}><Trash2 size={15} /></button>
          </>
        )}
      </div>
    </li>
  );
}

export function KeywordListPanel({
  keywords,
  isLoading,
  onAddFromBulk,
  onClearAll,
  onRemove,
  onUpdate,
  onReorder,
  onRunSearch,
}: KeywordListPanelProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = keywords.findIndex((item) => item.id === active.id);
    const newIndex = keywords.findIndex((item) => item.id === over.id);
    if (oldIndex >= 0 && newIndex >= 0) onReorder(arrayMove(keywords, oldIndex, newIndex));
  };

  const exportAll = () => {
    onAddFromBulk(keywords.map((keyword) => keyword.text));
  };

  const clearAll = () => {
    if (!window.confirm('전체 삭제할까요? 삭제 전에 키워드 목록을 일괄 입력 칸에 보관합니다.')) return;
    exportAll();
    onClearAll();
  };

  return (
    <section className="kt-card kt-list-card" aria-label="키워드 목록">
      <div className="kt-card-heading kt-list-heading">
        <div>
          <span className="kt-eyebrow">YOUR KEYWORDS</span>
          <h2>키워드 목록 <span className="kt-count">{keywords.length}</span></h2>
        </div>
        <div className="kt-list-actions">
          <button onClick={exportAll} disabled={!keywords.length}><Download size={15} /> 목록 보관</button>
          <button className="kt-danger-action" onClick={clearAll} disabled={!keywords.length || isLoading}><Trash2 size={15} /> 전체 삭제</button>
        </div>
      </div>
      {keywords.length ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={keywords.map((keyword) => keyword.id)} strategy={verticalListSortingStrategy}>
            <ul className="kt-keyword-list">
              {keywords.map((keyword) => (
                <SortableKeywordRow
                  key={keyword.id}
                  keyword={keyword}
                  isLoading={isLoading}
                  onRemove={onRemove}
                  onUpdate={onUpdate}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      ) : (
        <div className="kt-empty-state">
          <SearchIcon />
          <strong>아직 키워드가 없어요</strong>
          <span>위 입력 칸에서 키워드를 추가해 주세요.</span>
        </div>
      )}
      <div className="kt-search-footer">
        <span>드래그로 순서를 바꾸고, 연필 아이콘으로 키워드를 수정할 수 있어요.</span>
        <button className="primary-btn" onClick={onRunSearch} disabled={isLoading || !keywords.length}>
          <SearchIcon /> {isLoading ? '조회 중…' : '키워드 검색량 조회'}
        </button>
      </div>
    </section>
  );
}

function SearchIcon() {
  return <Search className="kt-empty-icon" size={19} />;
}
