import { useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, Server } from 'lucide-react';
import { GenerationProgress } from '../GenerationProgress';
import type { ServerCsvFile, ServerProgress } from '../../types';
import type { ApiResult } from '../../types';

const INITIAL_VISIBLE_FILES = 8;
const FILES_PER_PAGE = 8;

type KeywordServerPanelProps = {
  files: ServerCsvFile[];
  progress: ServerProgress;
  apiResult: ApiResult | null;
  isLoading: boolean;
  hasGenerationRun: boolean;
  onClearResult: () => void;
  onRefresh: () => void;
  onCancel: () => Promise<void>;
  onDownload: (filename: string) => Promise<boolean>;
};

export function KeywordServerPanel({
  files,
  progress,
  apiResult,
  isLoading,
  hasGenerationRun,
  onClearResult,
  onRefresh,
  onCancel,
  onDownload,
}: KeywordServerPanelProps) {
  const [downloading, setDownloading] = useState('');
  const [visibleFileCount, setVisibleFileCount] = useState(INITIAL_VISIBLE_FILES);
  const fileListRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const visibleFiles = files.slice(0, visibleFileCount);
  const hasMoreFiles = visibleFiles.length < files.length;
  const isRunning = isLoading || progress.status === 'running' || progress.status === 'cancelling';

  useEffect(() => {
    const root = fileListRef.current;
    const sentinel = loadMoreRef.current;
    if (!root || !sentinel || !hasMoreFiles || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisibleFileCount((count) => Math.min(count + FILES_PER_PAGE, files.length));
        }
      },
      { root, rootMargin: '80px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [files.length, hasMoreFiles, visibleFiles.length]);

  const download = async (filename: string) => {
    setDownloading(filename);
    try {
      await onDownload(filename);
    } finally {
      setDownloading('');
    }
  };

  return (
    <section className="kt-card kt-server-card" aria-label="생성 결과와 서버 파일">
      <div className="kt-card-heading">
        <div>
          <span className="kt-eyebrow">RESULTS</span>
          <h2><Server size={18} /> 조회 결과</h2>
        </div>
        <button className="kt-icon-button" onClick={onRefresh} aria-label="파일 목록 새로고침" title="파일 목록 새로고침">
          <RefreshCw size={16} />
        </button>
      </div>

      {(hasGenerationRun || apiResult) && (
        <div className="kt-progress">
          {hasGenerationRun && (
            <GenerationProgress progress={progress} isRequestActive={isLoading} onCancel={onCancel} />
          )}
          {apiResult && !isRunning && (
            <div className={`kt-result-message ${apiResult.error ? 'error' : 'success'}`} role="status">
              <span>{String(apiResult.error || apiResult.message || '')}</span>
              {typeof apiResult.filename === 'string' && <small>파일: {apiResult.filename}</small>}
              <button onClick={onClearResult} aria-label="결과 닫기">닫기</button>
            </div>
          )}
        </div>
      )}

      <div className="kt-file-heading">
        <strong>저장된 CSV</strong>
        <span>생성 후에도 다시 내려받을 수 있어요.</span>
      </div>
      {files.length ? (
        <div className="kt-file-list-scroll" ref={fileListRef} role="region" aria-label="다운로드 파일 목록" tabIndex={0}>
          <ul className="kt-file-list">
            {visibleFiles.map((file) => (
              <li key={file.filename}>
                <span className="kt-file-icon"><Download size={15} /></span>
                <div className="kt-file-info">
                  <strong>{file.filename}</strong>
                  <small>{new Date(file.created_at * 1000).toLocaleString('ko-KR')}</small>
                </div>
                <button onClick={() => void download(file.filename)} disabled={Boolean(downloading)}>
                  {downloading === file.filename ? '받는 중…' : '다운로드'}
                </button>
              </li>
            ))}
          </ul>
          {hasMoreFiles && (
            <div className="kt-file-list-sentinel" ref={loadMoreRef} role="status">
              스크롤하면 파일 {Math.min(FILES_PER_PAGE, files.length - visibleFiles.length)}개를 더 불러옵니다.
            </div>
          )}
          <p className="kt-file-list-count" aria-live="polite">
            {visibleFiles.length}개 표시 중 · 전체 {files.length}개
          </p>
        </div>
      ) : (
        <p className="kt-no-files">아직 저장된 CSV 파일이 없습니다.</p>
      )}
    </section>
  );
}
