import { useEffect, useState } from 'react';
import { Bot, Check, ChevronDown, ChevronUp, LoaderCircle, NotebookPen, RotateCcw, Trash2 } from 'lucide-react';
import { API_BASE_URL } from '../../utils';

type Proposal = {
  action: 'create' | 'update' | 'delete' | 'clarify';
  summary: string;
  question?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
};

type AssistantJob = {
  id: string;
  status: string;
  proposal?: Proposal | null;
  error?: string | null;
};

type BlogReviewMemoPanelProps = {
  token?: string | null;
  testMode: boolean;
  onApplied: () => Promise<void>;
};

const MEMO_STORAGE_KEY = 'ryu-blog-quick-memo-v1';

const FIELD_LABELS: Record<string, string> = {
  title: '업체명',
  status: '리뷰 완료여부',
  due: '리뷰 기한',
  agency: '대행사',
  channel: '카테고리',
  setup: '진행 방식',
  attachment: '제공 내역',
  revenue: '제공 가치',
  link: '신청 링크',
  creative: '포스팅 링크',
  memo: '메모',
};

const DISPLAY_ORDER = ['title', 'status', 'due', 'agency', 'channel', 'setup', 'attachment', 'revenue', 'link', 'creative', 'memo'];

async function assistantRequest(token: string, path: string, method = 'GET', body?: unknown) {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/ryu/workhub/assistant${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.detail || `요청이 처리되지 않았어요 (${response.status}). 다시 시도해 주세요.`);
  }
  return payload;
}

export function BlogReviewMemoPanel({ token, testMode, onApplied }: BlogReviewMemoPanelProps) {
  const [open, setOpen] = useState(true);
  const [memo, setMemo] = useState(() => {
    try {
      return window.localStorage.getItem(MEMO_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [lastMemo, setLastMemo] = useState('');
  const [job, setJob] = useState<AssistantJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(MEMO_STORAGE_KEY, memo);
    } catch {
      // Ignore storage quota errors.
    }
  }, [memo]);

  useEffect(() => {
    if (!token || !job?.id || !['queued', 'planning'].includes(job.status)) return;
    const timer = window.setInterval(() => {
      void assistantRequest(token, `/jobs/${job.id}`)
        .then(setJob)
        .catch((reason: Error) => setError(reason.message));
    }, 1600);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status, token]);

  const buildCommand = (rawText: string) =>
    [
      '현재 화면: 영역=개인, 분류=블로그',
      '사용자 요청: 아래 메모 내용을 개인 > 블로그 체험단 항목으로 등록해줘.',
      '리뷰 완료여부(status), 리뷰기한(due), 업체명(title), 대행사(agency), 분야(channel), 진행방식(setup), 제공내역(attachment), 제공가치(revenue), 신청링크(link), 메모(memo)를 추출해서 정리해줘.',
      '',
      '[메모]',
      rawText,
    ].join('\n');

  const submitMemo = async (sourceText?: string) => {
    const target = (sourceText ?? memo).trim();
    if (!target) return;
    if (testMode || !token) {
      setError('AI 자동 정리는 로그인된 API 세션에서만 사용할 수 있어요.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await assistantRequest(token, '/jobs', 'POST', {
        command: buildCommand(target),
      });
      setJob(created);
      setLastMemo(target);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'AI 분석 요청에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (choice: 'approve' | 'reject') => {
    if (!job || !token) return;
    setBusy(true);
    setError('');
    try {
      await assistantRequest(token, `/jobs/${job.id}/${choice}`, 'POST');
      setJob({ ...job, status: choice === 'approve' ? 'completed' : 'rejected' });
      if (choice === 'approve') {
        await onApplied();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '처리에 실패했어요.');
    } finally {
      setBusy(false);
    }
  };

  const proposal = job?.proposal;
  const after = proposal?.after || {};
  const previewKeys = DISPLAY_ORDER.filter((key) => {
    const val = after[key];
    return val !== undefined && val !== null && String(val).trim() !== '';
  });

  return (
    <div className="panel blog-memo-panel">
      <div className="blog-memo-header">
        <div className="blog-memo-title">
          <NotebookPen size={16} />
          <div>
            <strong>블로그 빠른 입력 메모장 (AI 자동 정리)</strong>
            <small>체험단 내용을 자유롭게 적어두면 AI가 업체명·기한·대행사·제공내역·완료여부를 정리해 드려요.</small>
          </div>
        </div>
        <button
          type="button"
          className="blog-memo-toggle"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
        >
          {open ? (
            <>
              접기 <ChevronUp size={15} />
            </>
          ) : (
            <>
              열기 <ChevronDown size={15} />
            </>
          )}
        </button>
      </div>

      {open && (
        <div className="blog-memo-body">
          <textarea
            className="blog-memo-textarea"
            value={memo}
            onChange={(event) => setMemo(event.target.value)}
            maxLength={12000}
            rows={5}
            placeholder={
              '예시:\n리뷰노트 / 성수 파스타집 / 12월 20일까지 / 5만원 식사권 / 미완료\n또는 체험단 안내 문구를 그대로 복사해서 붙여넣어 주세요.'
            }
          />

          <div className="blog-memo-actions">
            <span className="blog-memo-meta">
              {memo.length.toLocaleString()} / 12,000자 · 임시 자동 저장됨
              {(testMode || !token) && ' · 로그인 필요'}
            </span>
            <div className="blog-memo-buttons">
              <button
                type="button"
                className="blog-memo-clear"
                disabled={busy || !memo}
                onClick={() => {
                  setMemo('');
                  setJob(null);
                  setError('');
                }}
              >
                <Trash2 size={14} /> 비우기
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={busy || !memo.trim()}
                onClick={() => void submitMemo()}
              >
                {busy ? <LoaderCircle className="spin" size={15} /> : <Bot size={15} />}
                AI로 정리하기
              </button>
            </div>
          </div>

          {error && (
            <div className="blog-review-error" role="alert">
              {error}
            </div>
          )}

          {job && (
            <div className="blog-memo-result">
              {['queued', 'planning'].includes(job.status) && (
                <div className="blog-memo-status">
                  <LoaderCircle className="spin" size={15} />
                  <span>AI가 메모 내용을 분석해 블로그 항목을 정리하고 있어요…</span>
                </div>
              )}

              {job.status === 'awaiting_approval' && proposal && (
                <div className="blog-memo-proposal">
                  <div className="blog-memo-proposal-head">
                    <strong>AI 정리 결과 미리보기</strong>
                    <span>{proposal.action === 'create' ? '새 블로그 건 추가' : '내용 수정'}</span>
                  </div>
                  <p className="blog-memo-summary">{proposal.summary}</p>
                  {previewKeys.length > 0 && (
                    <div className="blog-memo-preview-grid">
                      {previewKeys.map((key) => (
                        <div className="blog-memo-preview-row" key={key}>
                          <b>{FIELD_LABELS[key] || key}</b>
                          <span>
                            {key === 'status'
                              ? String(after[key]) === '완료'
                                ? '완료'
                                : `미완료 (${String(after[key])})`
                              : String(after[key])}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="blog-memo-decisions">
                    <button
                      type="button"
                      className="blog-memo-reject"
                      disabled={busy}
                      onClick={() => void decide('reject')}
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      className="primary-btn"
                      disabled={busy}
                      onClick={() => void decide('approve')}
                    >
                      <Check size={15} /> 승인하고 블로그에 추가
                    </button>
                  </div>
                </div>
              )}

              {job.status === 'needs_input' && (
                <div className="blog-memo-notice">
                  <p>{proposal?.question || '메모에 업체명이나 기한 정보를 조금 더 구체적으로 적어주세요.'}</p>
                </div>
              )}

              {job.status === 'completed' && (
                <div className="blog-memo-success">
                  블로그 목록에 성공적으로 추가되었어요.
                </div>
              )}

              {job.status === 'rejected' && (
                <div className="blog-memo-notice">정리안을 취소했어요. 메모를 수정한 뒤 다시 요청할 수 있어요.</div>
              )}

              {(job.status === 'failed' || job.status === 'expired') && (
                <div className="blog-memo-notice">
                  <p>
                    {job.status === 'expired'
                      ? '요청 시간이 만료됐어요. 다시 시도해 주세요.'
                      : job.error || '정리안을 만들지 못했어요.'}
                  </p>
                  <button
                    type="button"
                    className="blog-memo-retry"
                    disabled={busy || !lastMemo}
                    onClick={() => void submitMemo(lastMemo)}
                  >
                    <RotateCcw size={13} /> 다시 시도
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
