import { useState } from 'react';
import { Download, RefreshCw, Server } from 'lucide-react';
import { GenerationProgress } from '../GenerationProgress';
import type { ServerCsvFile, ServerProgress } from '../../types';
import type { ApiResult } from '../../types';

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
  const isRunning = isLoading || progress.status === 'running' || progress.status === 'cancelling';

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
        <ul className="kt-file-list">
          {files.map((file) => (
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
      ) : (
        <p className="kt-no-files">아직 저장된 CSV 파일이 없습니다.</p>
      )}
    </section>
  );
}
