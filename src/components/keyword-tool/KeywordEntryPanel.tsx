import type { RefObject } from 'react';
import { Plus, Type, ListPlus } from 'lucide-react';

type KeywordEntryPanelProps = {
  isBulkMode: boolean;
  onModeChange: (isBulk: boolean) => void;
  singleInput: string;
  onSingleInputChange: (value: string) => void;
  bulkInput: string;
  onBulkInputChange: (value: string) => void;
  singleRef: RefObject<HTMLTextAreaElement | null>;
  bulkRef: RefObject<HTMLTextAreaElement | null>;
  onAddSingle: () => void;
  onAddBulk: () => void;
};

export function KeywordEntryPanel({
  isBulkMode,
  onModeChange,
  singleInput,
  onSingleInputChange,
  bulkInput,
  onBulkInputChange,
  singleRef,
  bulkRef,
  onAddSingle,
  onAddBulk,
}: KeywordEntryPanelProps) {
  return (
    <section className="kt-card kt-entry-card" aria-label="키워드 입력">
      <div className="kt-card-heading">
        <div>
          <span className="kt-eyebrow">KEYWORD INPUT</span>
          <h2>키워드 추가</h2>
        </div>
        <div className="kt-mode-toggle" role="group" aria-label="입력 방식">
          <button className={!isBulkMode ? 'selected' : ''} onClick={() => onModeChange(false)}>
            <Type size={15} /> 하나씩
          </button>
          <button className={isBulkMode ? 'selected' : ''} onClick={() => onModeChange(true)}>
            <ListPlus size={15} /> 여러 개
          </button>
        </div>
      </div>
      <div className="kt-entry-row">
        <textarea
          ref={isBulkMode ? bulkRef : singleRef}
          value={isBulkMode ? bulkInput : singleInput}
          onChange={(event) =>
            isBulkMode ? onBulkInputChange(event.target.value) : onSingleInputChange(event.target.value)
          }
          onKeyDown={(event) => {
            if (!isBulkMode && event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              onAddSingle();
            }
          }}
          placeholder={isBulkMode ? '쉼표 또는 줄바꿈으로 구분해 입력하세요' : '키워드를 입력하세요'}
          rows={isBulkMode ? 4 : 1}
        />
        <button className="primary-btn kt-add-button" onClick={isBulkMode ? onAddBulk : onAddSingle}>
          <Plus size={17} /> {isBulkMode ? '여러 개 추가' : '키워드 추가'}
        </button>
      </div>
      <p className="kt-helper-text">
        {isBulkMode ? '쉼표나 줄바꿈으로 여러 키워드를 한 번에 추가할 수 있어요.' : 'Enter 키를 눌러 바로 추가할 수 있어요.'}
      </p>
    </section>
  );
}
