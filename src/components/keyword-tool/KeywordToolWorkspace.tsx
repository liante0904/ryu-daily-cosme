import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FileSpreadsheet, Maximize2, Menu, Minimize2, Search, Sparkles } from 'lucide-react';
import { KeywordEntryPanel } from './KeywordEntryPanel';
import { KeywordListPanel } from './KeywordListPanel';
import { KeywordServerPanel } from './KeywordServerPanel';
import { useKeywords } from '../../hooks/useKeywords';
import { adjustHeight } from '../../utils';
import './KeywordToolWorkspace.css';

type KeywordToolWorkspaceProps = { onBack: () => void; onOpenMobileNav: () => void };

export function KeywordToolWorkspace({ onBack, onOpenMobileNav }: KeywordToolWorkspaceProps) {
  const {
    keywords,
    setKeywords,
    apiResult,
    setApiResult,
    isLoading,
    addKeywords,
    removeKeyword,
    updateKeyword,
    clearKeywords,
    callMafiaApi,
    serverFiles,
    refreshServerFiles,
    downloadServerFile,
    serverProgress,
    hasGenerationRun,
    refreshServerProgress,
    cancelServerGeneration,
  } = useKeywords();
  const [isBulkMode, setIsBulkMode] = useState(false);
  const [isWideMode, setIsWideMode] = useState(false);
  const [singleInput, setSingleInput] = useState('');
  const [bulkInput, setBulkInput] = useState('');
  const singleRef = useRef<HTMLTextAreaElement>(null);
  const bulkRef = useRef<HTMLTextAreaElement>(null);
  const isServerGenerating =
    isLoading || serverProgress.status === 'running' || serverProgress.status === 'cancelling';

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      adjustHeight(isBulkMode ? bulkRef.current : singleRef.current);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isBulkMode, singleInput, bulkInput]);

  const addSingle = () => {
    if (!singleInput.trim()) return;
    addKeywords([singleInput]);
    setSingleInput('');
  };

  const addBulk = () => {
    const entries = bulkInput.split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean);
    if (!entries.length) return;
    addKeywords(entries);
    setBulkInput('');
    setIsBulkMode(false);
  };

  const keepBulkCopy = (entries: string[]) => {
    setBulkInput(entries.join(', '));
    setIsBulkMode(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hasGenerationStatus =
    hasGenerationRun &&
    (isServerGenerating ||
      serverProgress.status === 'completed' ||
      serverProgress.status === 'cancelled' ||
      serverProgress.status === 'unknown');

  return (
    <main className="hub-main">
        <header className="hub-topbar kt-topbar">
          <button className="mobile-menu kt-mobile-menu" onClick={onOpenMobileNav} aria-label="메뉴 열기">
            <Menu size={18} />
          </button>
          <button className="kt-back-button" onClick={onBack}>
            <ArrowLeft size={16} /> 업무 허브
          </button>
          <div className="breadcrumbs">회사 <span>/</span> 키워드 도구(신규)</div>
          <div className="kt-topbar-actions">
            <button
              className="kt-layout-toggle"
              onClick={() => setIsWideMode((wide) => !wide)}
              aria-pressed={isWideMode}
            >
              {isWideMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {isWideMode ? '일반 모드' : '와이드 모드'}
            </button>
            <span className="kt-topbar-tag"><Sparkles size={14} /> 새 화면</span>
          </div>
        </header>

        <section className={`hub-content kt-content ${isWideMode ? 'kt-content-wide' : ''}`}>
          <div className="welcome-row">
            <div>
              <div className="eyebrow">KEYWORD WORKSPACE</div>
              <h1>키워드 도구(신규)</h1>
              <p>기존 키워드와 조회 기능은 그대로 쓰고, 새 화면에서 편하게 관리하세요.</p>
            </div>
            <span className="kt-shared-note"><FileSpreadsheet size={15} /> 기존 도구와 키워드 목록 공유</span>
          </div>

          <div className="kt-summary-grid">
            <div className="kt-summary-card"><span>등록 키워드</span><strong>{keywords.length}</strong></div>
            <div className="kt-summary-card"><span>조회 상태</span><strong>{isServerGenerating ? '조회 중' : hasGenerationStatus ? '결과 확인' : '대기 중'}</strong></div>
            <div className="kt-summary-card"><span>저장된 CSV</span><strong>{serverFiles.length}</strong></div>
          </div>

          <KeywordEntryPanel
            isBulkMode={isBulkMode}
            onModeChange={setIsBulkMode}
            singleInput={singleInput}
            onSingleInputChange={setSingleInput}
            bulkInput={bulkInput}
            onBulkInputChange={setBulkInput}
            singleRef={singleRef}
            bulkRef={bulkRef}
            onAddSingle={addSingle}
            onAddBulk={addBulk}
          />

          <div className="kt-workspace-grid">
            <KeywordListPanel
              keywords={keywords}
              isLoading={isLoading}
              onAddFromBulk={keepBulkCopy}
              onClearAll={clearKeywords}
              onRemove={removeKeyword}
              onUpdate={updateKeyword}
              onReorder={setKeywords}
              onRunSearch={callMafiaApi}
            />
            <KeywordServerPanel
              files={serverFiles}
              progress={serverProgress}
              apiResult={apiResult}
              isLoading={isLoading}
              hasGenerationRun={
                hasGenerationStatus ||
                ['running', 'cancelling', 'completed', 'cancelled', 'unknown'].includes(
                  serverProgress.status
                )
              }
              onClearResult={() => setApiResult(null)}
              onRefresh={() => {
                void refreshServerFiles();
                void refreshServerProgress();
              }}
              onCancel={cancelServerGeneration}
              onDownload={downloadServerFile}
            />
          </div>
          <footer className="hub-footer">
            <span><Search size={13} /> 키워드 목록과 조회 결과는 기존 도구와 함께 사용합니다.</span>
            <span>새 화면 · 테스트 중</span>
          </footer>
        </section>
      </main>
  );
}
