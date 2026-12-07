import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FilePlus2,
  ListPlus,
  LoaderCircle,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { HubWorkItem } from '../../types/workHub';
import {
  buildBlogItemFromMail,
  buildTodoItemFromMail,
  extractRegisteredMailRefs,
  fetchNaverMailMessages,
  formatMailDate,
  getNaverMailConnection,
  mailRefKey,
  verifyNaverMailConnection,
} from '../../api/naverMailApi';
import type { NaverMailConnection, NaverMailMessage } from '../../api/naverMailApi';
import './NaverMailWorkspace.css';

type NaverMailWorkspaceProps = {
  items: HubWorkItem[];
  token?: string | null;
  testMode: boolean;
  onEdit: (item: HubWorkItem) => void;
  onSave: (item: HubWorkItem) => Promise<void>;
};

export function NaverMailWorkspace({
  items,
  token,
  testMode,
  onEdit,
  onSave,
}: NaverMailWorkspaceProps) {
  const isPreviewSession = !token || token.startsWith('test-preview-');
  const [connection, setConnection] = useState<NaverMailConnection | null>(null);
  const [verified, setVerified] = useState(false);
  const [mailboxes, setMailboxes] = useState<string[]>(['INBOX']);
  const [folder, setFolder] = useState('INBOX');
  const [limit, setLimit] = useState(30);
  const [sponsorshipOnly, setSponsorshipOnly] = useState(true);
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<NaverMailMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [addingUid, setAddingUid] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const fetchAbortRef = useRef<AbortController | null>(null);

  const registeredRefs = useMemo(() => extractRegisteredMailRefs(items), [items]);

  const loadMessages = useCallback(
    async (nextFolder: string, nextLimit: number, nextSponsorshipOnly: boolean) => {
      if (!token || isPreviewSession) return;
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      setLoading(true);
      setError('');
      try {
        const result = await fetchNaverMailMessages(
          token,
          {
            folder: nextFolder,
            limit: nextLimit,
            sponsorshipOnly: nextSponsorshipOnly,
            includeBody: true,
          },
          controller.signal
        );
        setMessages(result.messages);
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setError(reason instanceof Error ? reason.message : '메일을 불러오지 못했습니다.');
      } finally {
        if (fetchAbortRef.current === controller) setLoading(false);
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
    return () => controller.abort();
  }, [token, isPreviewSession]);

  useEffect(() => {
    if (!connection?.configured) return;
    void loadMessages(folder, limit, sponsorshipOnly);
    return () => fetchAbortRef.current?.abort();
  }, [connection?.configured, folder, limit, sponsorshipOnly, loadMessages]);

  const handleVerify = async () => {
    if (!token || isPreviewSession) return;
    setVerifying(true);
    setError('');
    setStatusMessage('');
    try {
      const result = await verifyNaverMailConnection(token);
      setVerified(result.connected);
      if (result.mailboxes.length > 0) {
        setMailboxes(result.mailboxes);
      }
      setStatusMessage(
        `네이버 IMAP 연결 확인 완료 (${result.email_hint} · 메일함 ${result.mailboxes.length}개)`
      );
      await loadMessages(folder, limit, sponsorshipOnly);
    } catch (reason) {
      setVerified(false);
      setError(reason instanceof Error ? reason.message : '네이버 메일 연결 확인에 실패했습니다.');
    } finally {
      setVerifying(false);
    }
  };

  const handleQuickAddTodo = async (msg: NaverMailMessage) => {
    setAddingUid(msg.uid);
    setError('');
    setStatusMessage('');
    try {
      await onSave(buildTodoItemFromMail(msg));
      setStatusMessage(`'${msg.subject}'을(를) 해야 할 일에 추가했습니다.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '할 일을 추가하지 못했습니다.');
    } finally {
      setAddingUid('');
    }
  };

  const stats = useMemo(() => {
    let candidates = 0;
    let registered = 0;
    for (const msg of messages) {
      if (msg.is_sponsorship_candidate) candidates += 1;
      if (registeredRefs.has(mailRefKey(msg))) registered += 1;
    }
    return { total: messages.length, candidates, registered };
  }, [messages, registeredRefs]);

  const visibleMessages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((msg) =>
      `${msg.subject} ${msg.sender_name} ${msg.sender_email} ${msg.snippet} ${msg.matched_keywords.join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [messages, query]);

  if (isPreviewSession) {
    return (
      <section className="naver-mail-workspace">
        <div className="naver-mail-connector">
          <div className="naver-mail-connector-head">
            <span>
              <Mail size={17} />
              <b>네이버 메일 수주함 연동</b>
            </span>
          </div>
          <p className="naver-mail-desc">
            {testMode
              ? '테스트 모드(로그인 없이 입장)에서는 네이버 메일 IMAP에 접근할 수 없습니다. 실제 업무 허브 계정으로 로그인해 주세요.'
              : '네이버 메일 수주함을 조회하려면 업무 허브에 로그인해 주세요.'}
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
              onClick={() => void loadMessages(folder, limit, sponsorshipOnly)}
              disabled={loading || !connection?.configured}
            >
              {loading ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
              메일 불러오기
            </button>
          </div>
        </div>
        <p className="naver-mail-desc">
          {connection?.configured
            ? `읽기 전용(BODY.PEEK)으로 메일을 조회하므로 네이버 메일의 읽음 상태가 바뀌지 않습니다. (${connection.imap_host}:${connection.imap_port})`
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

      <div className="naver-mail-summary">
        <div className="naver-mail-summary-card">
          <span>불러온 메일</span>
          <strong>{stats.total}건</strong>
          <small>{folder} 폴더 최근 조회</small>
        </div>
        <div className="naver-mail-summary-card candidate">
          <span>수주·협찬 후보</span>
          <strong>{stats.candidates}건</strong>
          <small>협찬·체험단·원고료 등 키워드 감지</small>
        </div>
        <div className="naver-mail-summary-card registered">
          <span>허브 등록 완료</span>
          <strong>{stats.registered}건</strong>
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
              수주 후보만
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
              <option key={box} value={box}>
                {box}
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
                  ? '수주·협찬 후보 메일이 없습니다. 전체 메일로 전환해 확인해 보세요.'
                  : '표시할 메일이 없습니다.'}
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isRegistered = registeredRefs.has(mailRefKey(msg));
              return (
                <article
                  key={`${msg.uid}-${msg.message_id}`}
                  className={`naver-mail-item ${isRegistered ? 'registered' : ''}`}
                >
                  <div className="naver-mail-item-main">
                    <div className="naver-mail-item-top">
                      <h3>{msg.subject}</h3>
                      {msg.is_sponsorship_candidate && (
                        <span className="naver-mail-badge candidate">수주 후보</span>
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
                      className="primary-btn"
                      onClick={() => onEdit(buildBlogItemFromMail(msg))}
                    >
                      <FilePlus2 size={14} /> 블로그 등록
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={addingUid === msg.uid}
                      onClick={() => void handleQuickAddTodo(msg)}
                    >
                      {addingUid === msg.uid ? (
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
    </section>
  );
}
