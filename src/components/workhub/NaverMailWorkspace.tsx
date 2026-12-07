import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FilePlus2,
  ListPlus,
  LoaderCircle,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { HubWorkItem } from '../../types/workHub';
import {
  buildBlogItemFromMail,
  buildBlogItemFromTriage,
  buildTodoItemFromMail,
  buildTodoItemFromTriage,
  classifyMailAdCategory,
  extractRegisteredMailRefs,
  fetchNaverMailMessageDetail,
  fetchNaverMailMessages,
  fetchNaverMailTriage,
  formatMailDate,
  getNaverMailConnection,
  mailRefKey,
  retryFailedNaverMailTriage,
  syncNaverMailTriage,
  verifyNaverMailConnection,
} from '../../api/naverMailApi';
import type {
  NaverMailAdCategory,
  NaverMailboxOption,
  NaverMailConnection,
  NaverMailMessage,
  NaverMailMessageDetail,
  NaverMailTriageCounts,
  NaverMailTriageItem,
} from '../../api/naverMailApi';
import './NaverMailWorkspace.css';

type NaverMailWorkspaceProps = {
  items: HubWorkItem[];
  token?: string | null;
  testMode: boolean;
  onEdit: (item: HubWorkItem) => void;
  onSave: (item: HubWorkItem) => Promise<void>;
};

type WorkspaceMode = 'ai' | 'live';
type TriageFilter = 'sponsorship' | 'all' | 'pending';
type MailCategoryFilter = 'all' | 'beauty' | 'food' | 'other_ad';

const AD_CATEGORY_LABELS: Record<MailCategoryFilter, string> = {
  all: '전체 메일함',
  beauty: '뷰티',
  food: '맛집',
  other_ad: '기타 광고',
};

const AD_BADGE_LABELS: Record<NaverMailAdCategory, string> = {
  beauty: '뷰티',
  food: '맛집',
  other_ad: '기타 광고',
  none: '일반',
};

interface SelectedMailPreview {
  uid: string;
  folder: string;
  subject: string;
  senderName: string;
  senderEmail: string;
  receivedAt: string;
  snippet: string;
  adCategory: NaverMailAdCategory;
  blogDraft: HubWorkItem;
  todoDraft: HubWorkItem;
  todoKey: string;
}

const EMPTY_COUNTS: NaverMailTriageCounts = {
  total: 0,
  verified: 0,
  sponsorship: 0,
  non_sponsorship: 0,
  pending: 0,
  failed: 0,
};

const CONFIDENCE_LABEL: Record<string, string> = {
  high: '확실',
  medium: '보통',
  low: '참고',
};

export function NaverMailWorkspace({
  items,
  token,
  testMode,
  onEdit,
  onSave,
}: NaverMailWorkspaceProps) {
  const isPreviewSession = !token || token.startsWith('test-preview-');
  const [mode, setMode] = useState<WorkspaceMode>('ai');
  const [connection, setConnection] = useState<NaverMailConnection | null>(null);
  const [verified, setVerified] = useState(false);
  const [mailboxes, setMailboxes] = useState<NaverMailboxOption[]>([
    { id: 'INBOX', label: '받은메일함 (INBOX)' },
  ]);
  const [folder, setFolder] = useState('INBOX');
  const [limit, setLimit] = useState(30);
  const [sponsorshipOnly, setSponsorshipOnly] = useState(false);
  const [triageFilter, setTriageFilter] = useState<TriageFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<MailCategoryFilter>('all');
  const [selectedMail, setSelectedMail] = useState<SelectedMailPreview | null>(null);
  const [mailDetail, setMailDetail] = useState<NaverMailMessageDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<NaverMailMessage[]>([]);
  const [nextOffset, setNextOffset] = useState(0);
  const [totalMailCount, setTotalMailCount] = useState(0);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [triageItems, setTriageItems] = useState<NaverMailTriageItem[]>([]);
  const [triageCounts, setTriageCounts] = useState<NaverMailTriageCounts>(EMPTY_COUNTS);
  const [loading, setLoading] = useState(false);
  const [syncingAi, setSyncingAi] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [addingKey, setAddingKey] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const fetchAbortRef = useRef<AbortController | null>(null);

  const registeredRefs = useMemo(() => extractRegisteredMailRefs(items), [items]);

  const loadTriage = useCallback(async () => {
    if (!token || isPreviewSession) return;
    try {
      const result = await fetchNaverMailTriage(token, { onlySponsorship: false, limit: 150 });
      setTriageCounts(result.counts);
      setTriageItems(result.items);
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
      setError(reason instanceof Error ? reason.message : 'AI 수주함 캐시를 불러오지 못했습니다.');
    }
  }, [token, isPreviewSession]);

  const loadMessages = useCallback(
    async (
      nextFolder: string,
      nextLimit: number,
      nextSponsorshipOnly: boolean,
      options: { offset?: number; append?: boolean } = {}
    ) => {
      if (!token || isPreviewSession) return;
      const offset = options.offset ?? 0;
      const append = options.append ?? false;
      if (!append) {
        fetchAbortRef.current?.abort();
      }
      const controller = new AbortController();
      if (!append) {
        fetchAbortRef.current = controller;
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError('');
      try {
        const result = await fetchNaverMailMessages(
          token,
          {
            folder: nextFolder,
            limit: nextLimit,
            offset,
            sponsorshipOnly: nextSponsorshipOnly,
            includeBody: true,
          },
          controller.signal
        );
        setTotalMailCount(result.total_count ?? result.count);
        setNextOffset(result.next_offset ?? offset + result.messages.length);
        setHasMoreMessages(Boolean(result.has_more));
        setMessages((prev) => {
          if (!append) return result.messages;
          const seen = new Set(prev.map((m) => `${m.uid}:${m.message_id}`));
          const extra = result.messages.filter((m) => !seen.has(`${m.uid}:${m.message_id}`));
          return [...prev, ...extra];
        });
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setError(reason instanceof Error ? reason.message : '메일을 불러오지 못했습니다.');
      } finally {
        if (!append && fetchAbortRef.current === controller) setLoading(false);
        if (append) setLoadingMore(false);
      }
    },
    [token, isPreviewSession]
  );

  useEffect(() => {
    if (!token || isPreviewSession) return;
    const controller = new AbortController();
    setError('');
    void getNaverMailConnection(token, controller.signal)
      .then((conn) => setConnection(conn))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setError(reason instanceof Error ? reason.message : '연결 상태를 확인하지 못했습니다.');
      });
    void loadTriage();
    return () => controller.abort();
  }, [token, isPreviewSession, loadTriage]);

  useEffect(() => {
    if (mode !== 'live' || !connection?.configured) return;
    void loadMessages(folder, limit, sponsorshipOnly);
    return () => fetchAbortRef.current?.abort();
  }, [mode, connection?.configured, folder, limit, sponsorshipOnly, loadMessages]);

  useEffect(() => {
    if (!token || isPreviewSession || triageCounts.pending <= 0) return;
    const timer = window.setInterval(() => void loadTriage(), 3000);
    return () => window.clearInterval(timer);
  }, [token, isPreviewSession, triageCounts.pending, loadTriage]);

  const handleVerify = async () => {
    if (!token || isPreviewSession) return;
    setVerifying(true);
    setError('');
    setStatusMessage('');
    try {
      const result = await verifyNaverMailConnection(token);
      setVerified(result.connected);
      if (result.mailbox_items && result.mailbox_items.length > 0) {
        setMailboxes(result.mailbox_items);
      } else if (result.mailboxes.length > 0) {
        setMailboxes(result.mailboxes.map((id) => ({ id, label: id })));
      }
      setStatusMessage(
        `네이버 IMAP 연결 확인 완료 (${result.email_hint} · 메일함 ${result.mailboxes.length}개)`
      );
    } catch (reason) {
      setVerified(false);
      setError(reason instanceof Error ? reason.message : '네이버 메일 연결 확인에 실패했습니다.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSyncTwoWeeksAi = async () => {
    if (!token || isPreviewSession) return;
    setSyncingAi(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await syncNaverMailTriage(token, { folder, days: 14, limit: 80 });
      setMode('ai');
      setStatusMessage(
        res.queued_new > 0
          ? `최근 2주 메일 ${res.fetched}건 중 신규 ${res.queued_new}건을 Codex 분석 대기열에 등록했습니다. (기존 캐시 ${res.already_cached}건)`
          : `최근 2주 메일 ${res.fetched}건이 모두 이미 검증·캐시되어 있습니다.`
      );
      await loadTriage();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '2주치 AI 검증 요청에 실패했습니다.');
    } finally {
      setSyncingAi(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!token || isPreviewSession) return;
    setError('');
    try {
      const res = await retryFailedNaverMailTriage(token);
      setStatusMessage(`실패한 ${res.requeued}건을 다시 분석 대기열에 넣었습니다.`);
      await loadTriage();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '재시도 요청에 실패했습니다.');
    }
  };

  const handleQuickAddTodo = async (key: string, title: string, item: HubWorkItem) => {
    setAddingKey(key);
    setError('');
    setStatusMessage('');
    try {
      await onSave(item);
      setStatusMessage(`'${title}'을(를) 해야 할 일에 추가했습니다.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '할 일을 추가하지 못했습니다.');
    } finally {
      setAddingKey('');
    }
  };

  const openMailDetail = useCallback(
    async (preview: SelectedMailPreview) => {
      setSelectedMail(preview);
      setMailDetail(null);
      setDetailError('');
      if (!token || isPreviewSession || !preview.uid) return;
      setDetailLoading(true);
      try {
        const detail = await fetchNaverMailMessageDetail(token, preview.uid, preview.folder || 'INBOX');
        setMailDetail(detail);
      } catch (reason) {
        setDetailError(
          reason instanceof Error ? reason.message : '메일 전체 본문을 불러오지 못했습니다.'
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [token, isPreviewSession]
  );

  const triageWithCategory = useMemo(
    () =>
      triageItems.map((item) => ({
        item,
        adCategory: classifyMailAdCategory({
          subject: item.subject,
          sender: `${item.sender_name} ${item.sender_email}`,
          text: `${item.summary} ${item.extracted.title || ''} ${item.extracted.agency || ''} ${item.snippet}`,
          isSponsorship: item.is_sponsorship,
        }),
      })),
    [triageItems]
  );

  const triageCategoryCounts = useMemo(() => {
    const counts = { all: triageWithCategory.length, beauty: 0, food: 0, other_ad: 0 };
    for (const entry of triageWithCategory) {
      if (entry.adCategory === 'beauty') counts.beauty += 1;
      else if (entry.adCategory === 'food') counts.food += 1;
      else if (entry.adCategory === 'other_ad') counts.other_ad += 1;
    }
    return counts;
  }, [triageWithCategory]);

  const visibleTriage = useMemo(() => {
    const q = query.trim().toLowerCase();
    return triageWithCategory.filter(({ item, adCategory }) => {
      if (categoryFilter !== 'all' && adCategory !== categoryFilter) return false;
      if (triageFilter === 'sponsorship' && !(item.status === 'verified' && item.is_sponsorship)) {
        return false;
      }
      if (triageFilter === 'pending' && item.status === 'verified') return false;
      if (!q) return true;
      return `${item.subject} ${item.sender_name} ${item.sender_email} ${item.summary} ${item.extracted.title || ''} ${item.extracted.agency || ''} ${item.snippet}`
        .toLowerCase()
        .includes(q);
    });
  }, [triageWithCategory, categoryFilter, triageFilter, query]);

  const liveStats = useMemo(() => {
    let candidates = 0;
    let registered = 0;
    for (const msg of messages) {
      if (msg.is_sponsorship_candidate) candidates += 1;
      if (registeredRefs.has(mailRefKey(msg))) registered += 1;
    }
    return { total: messages.length, candidates, registered };
  }, [messages, registeredRefs]);

  const messagesWithCategory = useMemo(
    () =>
      messages.map((msg) => ({
        msg,
        adCategory: classifyMailAdCategory({
          subject: msg.subject,
          sender: `${msg.sender_name} ${msg.sender_email}`,
          text: `${msg.snippet} ${msg.matched_keywords.join(' ')}`,
          isSponsorship: msg.is_sponsorship_candidate,
          adCategory: msg.ad_category,
        }),
      })),
    [messages]
  );

  const liveCategoryCounts = useMemo(() => {
    const counts = { all: messagesWithCategory.length, beauty: 0, food: 0, other_ad: 0 };
    for (const entry of messagesWithCategory) {
      if (entry.adCategory === 'beauty') counts.beauty += 1;
      else if (entry.adCategory === 'food') counts.food += 1;
      else if (entry.adCategory === 'other_ad') counts.other_ad += 1;
    }
    return counts;
  }, [messagesWithCategory]);

  const visibleMessages = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messagesWithCategory.filter(({ msg, adCategory }) => {
      if (categoryFilter !== 'all' && adCategory !== categoryFilter) return false;
      if (!q) return true;
      return `${msg.subject} ${msg.sender_name} ${msg.sender_email} ${msg.snippet} ${msg.matched_keywords.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [messagesWithCategory, categoryFilter, query]);

  const activeCategoryCounts = mode === 'ai' ? triageCategoryCounts : liveCategoryCounts;

  if (isPreviewSession) {
    return (
      <section className="naver-mail-workspace">
        <div className="naver-mail-connector">
          <div className="naver-mail-connector-head">
            <span>
              <Mail size={17} />
              <b>네이버 메일함 연동</b>
            </span>
          </div>
          <p className="naver-mail-desc">
            {testMode
              ? '테스트 모드(로그인 없이 입장)에서는 네이버 메일 IMAP에 접근할 수 없습니다. 실제 업무 허브 계정으로 로그인해 주세요.'
              : '네이버 메일함을 조회하려면 업무 허브에 로그인해 주세요.'}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="naver-mail-workspace">
      <div className="naver-mail-connector">
        <div className="naver-mail-connector-head">
          <span>
            <Mail size={17} />
            <b>네이버 메일 연동</b>
            {connection?.configured && (
              <em className={verified ? 'verified' : ''}>
                <ShieldCheck size={13} />
                {verified ? 'IMAP 확인됨' : '환경변수 설정됨'} · {connection.email_hint}
              </em>
            )}
            {triageCounts.pending > 0 && (
              <em className="analyzing">
                <LoaderCircle size={12} className="spin" />
                Codex 분석 중 ({triageCounts.pending}건 대기)
              </em>
            )}
          </span>
          <div className="naver-mail-connector-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => void handleVerify()}
              disabled={verifying || !connection?.configured}
            >
              {verifying ? <LoaderCircle size={14} className="spin" /> : <ShieldCheck size={14} />}
              연결 확인
            </button>
            <button
              type="button"
              className="primary-btn"
              onClick={() => void handleSyncTwoWeeksAi()}
              disabled={syncingAi || !connection?.configured}
            >
              {syncingAi ? <LoaderCircle size={14} className="spin" /> : <Sparkles size={14} />}
              2주치 AI 검증
            </button>
          </div>
        </div>
        <p className="naver-mail-desc">
          {connection?.configured
            ? `읽기 전용(BODY.PEEK)으로 조회하며, 이미 AI 검증된 메일은 PostgreSQL에 캐싱되어 재호출하지 않습니다. (${connection.imap_host}:${connection.imap_port})`
            : '백엔드 환경에 WORK_HUB_NAVER_MAIL_ID와 WORK_HUB_NAVER_MAIL_APP_PASSWORD를 설정하면 수주함을 바로 사용할 수 있습니다.'}
        </p>
        {statusMessage && (
          <p className="naver-mail-status" role="status">
            {statusMessage}
          </p>
        )}
        {error && (
          <p className="naver-mail-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="naver-mail-mode-tabs" role="tablist" aria-label="조회 모드">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'ai'}
          className={mode === 'ai' ? 'active' : ''}
          onClick={() => setMode('ai')}
        >
          <Sparkles size={14} /> AI 메일 분류 (2주 캐시 · {triageCounts.total}건)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'live'}
          className={mode === 'live' ? 'active' : ''}
          onClick={() => setMode('live')}
        >
          <RefreshCw size={14} /> 실시간 IMAP 조회
        </button>
      </div>

      <div className="naver-mail-category-tabs" role="tablist" aria-label="메일 분류">
        {(['all', 'beauty', 'food', 'other_ad'] as MailCategoryFilter[]).map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={categoryFilter === cat}
            className={categoryFilter === cat ? 'active' : ''}
            onClick={() => setCategoryFilter(cat)}
          >
            <span>{AD_CATEGORY_LABELS[cat]}</span>
            <b>{activeCategoryCounts[cat]}</b>
          </button>
        ))}
      </div>

      {mode === 'ai' ? (
        <>
          <div className="naver-mail-summary">
            <div className="naver-mail-summary-card candidate">
              <span>AI 수주 확정</span>
              <strong>{triageCounts.sponsorship}건</strong>
              <small>협찬·체험단·원고료 제안으로 판별됨</small>
            </div>
            <div className="naver-mail-summary-card">
              <span>검증 완료 / 제외</span>
              <strong>
                {triageCounts.verified}건 / {triageCounts.non_sponsorship}건
              </strong>
              <small>캐시된 메일은 토큰 재소모 없음</small>
            </div>
            <div className="naver-mail-summary-card registered">
              <span>분석 대기 · 실패</span>
              <strong>
                {triageCounts.pending}건 · {triageCounts.failed}건
              </strong>
              <small>Codex 워커가 15건씩 자동 배치 분석</small>
            </div>
          </div>

          <div className="panel naver-mail-panel">
            <div className="naver-mail-toolbar">
              <div className="naver-mail-filters" aria-label="AI 수주함 필터">
                <button
                  type="button"
                  className={triageFilter === 'sponsorship' ? 'active' : ''}
                  onClick={() => setTriageFilter('sponsorship')}
                >
                  AI 수주 확정 ({triageCounts.sponsorship})
                </button>
                <button
                  type="button"
                  className={triageFilter === 'all' ? 'active' : ''}
                  onClick={() => setTriageFilter('all')}
                >
                  전체 ({triageCounts.total})
                </button>
                <button
                  type="button"
                  className={triageFilter === 'pending' ? 'active' : ''}
                  onClick={() => setTriageFilter('pending')}
                >
                  대기·실패 ({triageCounts.pending + triageCounts.failed})
                </button>
              </div>

              {triageCounts.failed > 0 && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => void handleRetryFailed()}
                >
                  <RotateCcw size={13} /> 실패 재시도
                </button>
              )}

              <label className="naver-mail-search">
                <Search size={15} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="업체명, 대행사, 요약, 제목 검색"
                  aria-label="AI 수주함 검색"
                />
              </label>
            </div>

            <div className="naver-mail-list">
              {!visibleTriage.length ? (
                <div className="naver-mail-empty">
                  {triageCounts.total === 0
                    ? '아직 캐시된 메일이 없습니다. 상단의 [2주치 AI 검증] 버튼을 눌러 최근 2주 메일을 분석해 보세요.'
                    : triageCounts.pending > 0
                      ? `Codex 워커가 ${triageCounts.pending}건을 분석 중입니다. 잠시만 기다려 주세요…`
                      : '선택한 필터 조건에 맞는 메일이 없습니다.'}
                </div>
              ) : (
                visibleTriage.map(({ item, adCategory }) => {
                  const isRegistered = registeredRefs.has(item.mail_key);
                  const ext = item.extracted || {};
                  const valueNum = Number((ext.revenue || '').replace(/[^0-9]/g, ''));
                  const openPreview = () =>
                    void openMailDetail({
                      uid: item.uid,
                      folder: item.folder || 'INBOX',
                      subject: ext.title || item.subject,
                      senderName: item.sender_name,
                      senderEmail: item.sender_email,
                      receivedAt: item.received_at,
                      snippet: item.snippet,
                      adCategory,
                      blogDraft: buildBlogItemFromTriage(item),
                      todoDraft: buildTodoItemFromTriage(item),
                      todoKey: item.mail_key,
                    });
                  return (
                    <article
                      key={item.mail_key}
                      className={`naver-mail-item clickable ${isRegistered ? 'registered' : ''}`}
                    >
                      <div
                        className="naver-mail-item-main"
                        role="button"
                        tabIndex={0}
                        onClick={openPreview}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            openPreview();
                          }
                        }}
                      >
                        <div className="naver-mail-item-top">
                          <h3>{ext.title || item.subject}</h3>
                          {adCategory !== 'none' && (
                            <span className={`naver-mail-badge ad-${adCategory}`}>
                              {AD_BADGE_LABELS[adCategory]}
                            </span>
                          )}
                          {item.status === 'verified' && item.is_sponsorship && (
                            <span className="naver-mail-badge candidate">
                              AI 수주 · {CONFIDENCE_LABEL[item.confidence] || '보통'}
                            </span>
                          )}
                          {item.status === 'verified' && item.is_sponsorship === false && (
                            <span className="naver-mail-badge muted">비수주</span>
                          )}
                          {(item.status === 'queued' || item.status === 'analyzing') && (
                            <span className="naver-mail-badge analyzing">
                              <LoaderCircle size={10} className="spin" /> 분석 중
                            </span>
                          )}
                          {item.status === 'failed' && (
                            <span className="naver-mail-badge failed">분석 실패</span>
                          )}
                          {isRegistered && (
                            <span className="naver-mail-badge registered">
                              <CheckCircle2 size={11} /> 등록됨
                            </span>
                          )}
                        </div>
                        <div className="naver-mail-meta">
                          <span>{item.subject}</span>
                          <span>
                            {item.sender_name}
                            {item.sender_email && item.sender_email !== item.sender_name
                              ? ` <${item.sender_email}>`
                              : ''}
                          </span>
                          <time>{formatMailDate(item.received_at)}</time>
                        </div>
                        {item.summary && <p className="naver-mail-ai-summary">{item.summary}</p>}
                        {(ext.agency || ext.channel || ext.setup || ext.due || valueNum > 0 || ext.attachment) && (
                          <div className="naver-mail-keywords">
                            {ext.agency && <span>대행사: {ext.agency}</span>}
                            {ext.channel && <span>{ext.channel}</span>}
                            {ext.setup && <span>{ext.setup}</span>}
                            {ext.due && <span>마감 {ext.due}</span>}
                            {valueNum > 0 && <span>{valueNum.toLocaleString()}원</span>}
                            {ext.attachment && <span>제공: {ext.attachment}</span>}
                          </div>
                        )}
                      </div>
                      <div className="naver-mail-item-actions">
                        <button
                          type="button"
                          className="primary-btn"
                          onClick={() => onEdit(buildBlogItemFromTriage(item))}
                        >
                          <FilePlus2 size={14} /> 블로그 등록
                        </button>
                        <button
                          type="button"
                          className="secondary-btn"
                          disabled={addingKey === item.mail_key}
                          onClick={() =>
                            void handleQuickAddTodo(
                              item.mail_key,
                              ext.title || item.subject,
                              buildTodoItemFromTriage(item)
                            )
                          }
                        >
                          {addingKey === item.mail_key ? (
                            <LoaderCircle size={14} className="spin" />
                          ) : (
                            <ListPlus size={14} />
                          )}
                          할 일 추가
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="naver-mail-summary">
            <div className="naver-mail-summary-card">
              <span>불러온 메일</span>
              <strong>{liveStats.total}건</strong>
              <small>{folder} 폴더 실시간 조회</small>
            </div>
            <div className="naver-mail-summary-card candidate">
              <span>키워드 후보</span>
              <strong>{liveStats.candidates}건</strong>
              <small>협찬·체험단·원고료 등 1차 키워드</small>
            </div>
            <div className="naver-mail-summary-card registered">
              <span>허브 등록 완료</span>
              <strong>{liveStats.registered}건</strong>
              <small>블로그 또는 할 일로 전환된 메일</small>
            </div>
          </div>

          <div className="panel naver-mail-panel">
            <div className="naver-mail-toolbar">
              <div className="naver-mail-filters" aria-label="메일 필터">
                <button
                  type="button"
                  className={sponsorshipOnly ? 'active' : ''}
                  onClick={() => setSponsorshipOnly(true)}
                >
                  키워드 후보만
                </button>
                <button
                  type="button"
                  className={!sponsorshipOnly ? 'active' : ''}
                  onClick={() => setSponsorshipOnly(false)}
                >
                  전체 메일
                </button>
              </div>

              <select
                className="naver-mail-select"
                aria-label="메일함 선택"
                value={folder}
                onChange={(event) => setFolder(event.target.value)}
                disabled={loading}
              >
            {mailboxes.map((box) => (
              <option key={box.id} value={box.id}>
                {box.label}
              </option>
            ))}
              </select>

              <select
                className="naver-mail-select"
                aria-label="조회 건수"
                value={limit}
                onChange={(event) => setLimit(Number(event.target.value))}
                disabled={loading}
              >
                {[20, 30, 50].map((count) => (
                  <option key={count} value={count}>
                    최근 {count}건
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="secondary-btn"
                onClick={() => void loadMessages(folder, limit, sponsorshipOnly)}
                disabled={loading || !connection?.configured}
              >
                {loading ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} />}
                새로고침
              </button>

              <label className="naver-mail-search">
                <Search size={15} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="제목, 발신자, 키워드 검색"
                  aria-label="메일 검색"
                />
              </label>
            </div>

            <div className="naver-mail-list">
              {loading && !messages.length ? (
                <div className="naver-mail-empty">
                  <LoaderCircle size={18} className="spin" /> 메일을 불러오는 중입니다…
                </div>
              ) : !visibleMessages.length ? (
                <div className="naver-mail-empty">
                  {query
                    ? '검색 조건과 일치하는 메일이 없습니다.'
                    : sponsorshipOnly
                      ? '키워드 후보 메일이 없습니다. 전체 메일로 전환해 확인해 보세요.'
                      : '표시할 메일이 없습니다.'}
                </div>
              ) : (
                visibleMessages.map(({ msg, adCategory }) => {
                  const ref = mailRefKey(msg);
                  const isRegistered = registeredRefs.has(ref);
                  const openPreview = () =>
                    void openMailDetail({
                      uid: msg.uid,
                      folder,
                      subject: msg.subject,
                      senderName: msg.sender_name,
                      senderEmail: msg.sender_email,
                      receivedAt: msg.received_at,
                      snippet: msg.snippet,
                      adCategory,
                      blogDraft: buildBlogItemFromMail(msg),
                      todoDraft: buildTodoItemFromMail(msg),
                      todoKey: ref,
                    });
                  return (
                    <article
                      key={`${msg.uid}-${msg.message_id}`}
                      className={`naver-mail-item clickable ${isRegistered ? 'registered' : ''}`}
                    >
                      <div
                        className="naver-mail-item-main"
                        role="button"
                        tabIndex={0}
                        onClick={openPreview}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            openPreview();
                          }
                        }}
                      >
                        <div className="naver-mail-item-top">
                          <h3>{msg.subject}</h3>
                          {adCategory !== 'none' && (
                            <span className={`naver-mail-badge ad-${adCategory}`}>
                              {AD_BADGE_LABELS[adCategory]}
                            </span>
                          )}
                          {msg.is_sponsorship_candidate && (
                            <span className="naver-mail-badge candidate">키워드 후보</span>
                          )}
                          {isRegistered && (
                            <span className="naver-mail-badge registered">
                              <CheckCircle2 size={11} /> 등록됨
                            </span>
                          )}
                        </div>
                        <div className="naver-mail-meta">
                          <span>
                            {msg.sender_name}
                            {msg.sender_email && msg.sender_email !== msg.sender_name
                              ? ` <${msg.sender_email}>`
                              : ''}
                          </span>
                          <time>{formatMailDate(msg.received_at)}</time>
                        </div>
                        {msg.snippet && <p className="naver-mail-snippet">{msg.snippet}</p>}
                        {msg.matched_keywords.length > 0 && (
                          <div className="naver-mail-keywords">
                            {msg.matched_keywords.map((kw) => (
                              <span key={kw}>#{kw}</span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="naver-mail-item-actions">
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={openPreview}
                        >
                          <Eye size={14} /> 전체 보기
                        </button>
                        <button
                          type="button"
                          className="primary-btn"
                          onClick={() => onEdit(buildBlogItemFromMail(msg))}
                        >
                          <FilePlus2 size={14} /> 블로그 등록
                        </button>
                        <button
                          type="button"
                          className="secondary-btn"
                          disabled={addingKey === ref}
                          onClick={() =>
                            void handleQuickAddTodo(ref, msg.subject, buildTodoItemFromMail(msg))
                          }
                        >
                          {addingKey === ref ? (
                            <LoaderCircle size={14} className="spin" />
                          ) : (
                            <ListPlus size={14} />
                          )}
                          할 일 추가
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {hasMoreMessages && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={loadingMore || loading}
                  onClick={() =>
                    void loadMessages(folder, limit, sponsorshipOnly, {
                      offset: nextOffset,
                      append: true,
                    })
                  }
                >
                  {loadingMore ? (
                    <LoaderCircle size={14} className="spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  이전 메일 더 불러오기 ({messages.length}
                  {totalMailCount > 0 ? ` / 전체 ${totalMailCount}건` : '건 조회됨'})
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {selectedMail && (
        <div
          className="naver-mail-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="메일 전체 내용"
          onClick={() => setSelectedMail(null)}
        >
          <div className="naver-mail-modal" onClick={(event) => event.stopPropagation()}>
            <div className="naver-mail-modal-head">
              <div>
                <div className="naver-mail-modal-badges">
                  {selectedMail.adCategory !== 'none' && (
                    <span className={`naver-mail-badge ad-${selectedMail.adCategory}`}>
                      {AD_BADGE_LABELS[selectedMail.adCategory]}
                    </span>
                  )}
                  <time>{formatMailDate(mailDetail?.received_at || selectedMail.receivedAt)}</time>
                </div>
                <h3>{mailDetail?.subject || selectedMail.subject}</h3>
                <p className="naver-mail-modal-sender">
                  보낸 사람: {mailDetail?.sender_name || selectedMail.senderName}
                  {(mailDetail?.sender_email || selectedMail.senderEmail) &&
                  (mailDetail?.sender_email || selectedMail.senderEmail) !==
                    (mailDetail?.sender_name || selectedMail.senderName)
                    ? ` <${mailDetail?.sender_email || selectedMail.senderEmail}>`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                className="naver-mail-modal-close"
                aria-label="닫기"
                onClick={() => setSelectedMail(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="naver-mail-modal-body">
              {detailLoading ? (
                <div className="naver-mail-empty">
                  <LoaderCircle size={18} className="spin" /> 메일 전체 본문을 불러오는 중입니다…
                </div>
              ) : detailError ? (
                <>
                  <p className="naver-mail-error" role="alert">
                    {detailError}
                  </p>
                  <pre className="naver-mail-fulltext">{selectedMail.snippet || '본문 내용이 없습니다.'}</pre>
                </>
              ) : (
                <pre className="naver-mail-fulltext">
                  {mailDetail?.body_text || selectedMail.snippet || '본문 내용이 없습니다.'}
                </pre>
              )}
            </div>

            <div className="naver-mail-modal-foot">
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  onEdit(selectedMail.blogDraft);
                  setSelectedMail(null);
                }}
              >
                <FilePlus2 size={14} /> 블로그 등록
              </button>
              <button
                type="button"
                className="secondary-btn"
                disabled={addingKey === selectedMail.todoKey}
                onClick={() =>
                  void handleQuickAddTodo(
                    selectedMail.todoKey,
                    selectedMail.subject,
                    selectedMail.todoDraft
                  )
                }
              >
                <ListPlus size={14} /> 할 일 추가
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setSelectedMail(null)}
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
