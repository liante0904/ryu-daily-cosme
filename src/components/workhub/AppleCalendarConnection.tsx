import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarCheck2, Link2, LoaderCircle, RefreshCw, Unplug } from 'lucide-react';
import type { HubWorkItem } from '../../types/workHub';
import { API_BASE_URL } from '../../utils';
import './AppleCalendarConnection.css';

type CalendarOption = { id: string; name: string };
type Connection = {
  connected: boolean;
  credentials_configured?: boolean;
  apple_id_hint?: string | null;
  calendar_id?: string | null;
  calendar_name?: string | null;
  initial_import_completed?: boolean;
};

type SyncTrigger = 'manual' | 'automatic' | 'edit';
const SYNC_LOCK_KEY = 'ryu-workhub-apple-calendar-sync-lock-v1';
const SYNC_STATE_KEY = 'ryu-workhub-apple-calendar-sync-state-v1';

type PersistedSyncState = { lastAttemptAt: number; retryAfter: number; failures: number };

function readPersistedSyncState(): PersistedSyncState {
  try {
    const state = JSON.parse(localStorage.getItem(SYNC_STATE_KEY) || 'null') as Partial<PersistedSyncState> | null;
    return {
      lastAttemptAt: Number(state?.lastAttemptAt) || 0,
      retryAfter: Number(state?.retryAfter) || 0,
      failures: Number(state?.failures) || 0,
    };
  } catch { return { lastAttemptAt: 0, retryAfter: 0, failures: 0 }; }
}

function writePersistedSyncState(state: PersistedSyncState) {
  try { localStorage.setItem(SYNC_STATE_KEY, JSON.stringify(state)); }
  catch { /* ignore browser storage errors */ }
}

async function readResponse(response: Response) {
  if (response.status === 204) return null;
  return response.json().catch(() => null);
}

async function appleRequest<T>(token: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/ryu/workhub/apple-calendar${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('테스트 서버에 연결하지 못했어요. 네트워크를 확인해 주세요.');
  }
  const payload = await readResponse(response);
  if (!response.ok) throw new Error(payload?.detail || `요청이 실패했어요 (${response.status}).`);
  return payload as T;
}

async function fetchLatestSchedules(token: string): Promise<HubWorkItem[]> {
  const response = await fetch(`${API_BASE_URL}/ryu/workhub/items`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await readResponse(response);
  if (!response.ok) throw new Error(payload?.detail || `최신 사이트 일정을 읽지 못했어요 (${response.status}).`);
  return (payload?.items || []) as HubWorkItem[];
}

export function AppleCalendarConnection({
  token,
  items,
  testMode,
  onSave,
  onReload,
}: {
  token: string | null;
  items: HubWorkItem[];
  testMode: boolean;
  onSave: (item: HubWorkItem) => Promise<void>;
  onReload: () => Promise<void>;
}) {
  const isPreviewSession = !token || token.startsWith('test-preview-');
  const [testApiToken, setTestApiToken] = useState('');
  const apiToken = isPreviewSession ? testApiToken : token;
  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [workHubPassword, setWorkHubPassword] = useState('');
  const [connection, setConnection] = useState<Connection | null>(null);
  const [calendars, setCalendars] = useState<CalendarOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const syncInFlightRef = useRef(false);
  const pendingAutoSyncRef = useRef(false);
  const pendingEditSyncRef = useRef(false);
  const syncRunnerRef = useRef<(trigger: SyncTrigger) => Promise<void>>(async () => undefined);
  const autoSyncKeyRef = useRef('');
  const persistedSyncStateRef = useRef(readPersistedSyncState());
  const lastSyncAtRef = useRef(persistedSyncStateRef.current.lastAttemptAt);
  const lastActivityAtRef = useRef(Date.now());
  const retryAfterRef = useRef(persistedSyncStateRef.current.retryAfter);
  const failureCountRef = useRef(persistedSyncStateRef.current.failures);
  const tabIdRef = useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const autoTimerRef = useRef<number | null>(null);

  const schedules = useMemo(
    () => items.filter((item) => item.area === '개인' && item.category === 'SNS 캘린더' && /^\d{4}-\d{2}-\d{2}$/.test(item.due)),
    [items],
  );

  useEffect(() => {
    if (!apiToken) return;
    let cancelled = false;
    setBusy(true);
    void appleRequest<Connection>(apiToken, '/connection')
      .then(async (status) => {
        if (cancelled) return;
        setConnection(status);
        if (status.connected) {
          const found = await appleRequest<CalendarOption[]>(apiToken, '/calendars');
          if (!cancelled) setCalendars(found);
        }
      })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [apiToken]);

  const loginToTestApi = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/ryu/workhub/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: workHubPassword }),
      });
      const payload = await readResponse(response);
      if (!response.ok) throw new Error(payload?.detail || `테스트 서버 로그인 실패 (${response.status}).`);
      setTestApiToken(payload.token);
      setWorkHubPassword('');
      setLoginOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '테스트 서버에 로그인하지 못했어요.');
      setWorkHubPassword('');
    } finally { setBusy(false); }
  };

  const connectConfiguredApple = async () => {
    if (!apiToken) return;
    if (connection?.connected && !window.confirm('백엔드에 설정된 Apple 계정으로 다시 연결할까요? 선택된 달력은 다시 골라야 합니다.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await appleRequest<Connection & { calendars: CalendarOption[] }>(apiToken, '/connect/configured', 'POST');
      setConnection(result);
      setCalendars(result.calendars);
      setMessage('Apple 계정 연결 완료. 먼저 모든 달력을 가져온 뒤, 양방향 동기화용 저장 달력을 선택하면 돼요.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Apple 캘린더 연결에 실패했어요.');
    } finally { setBusy(false); }
  };

  const chooseCalendar = async (calendarId: string) => {
    if (!apiToken || !calendarId) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await appleRequest<Connection>(apiToken, '/calendar', 'PUT', { calendar_id: calendarId });
      setConnection((current) => ({ ...current, ...result, connected: true }));
      setMessage(`사이트에서 새로 만든 SNS 일정을 저장할 “${result.calendar_name}” 달력을 선택했어요. Apple 일정은 모든 달력에서 가져옵니다.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Apple 달력을 선택하지 못했어요.'); }
    finally { setBusy(false); }
  };

  const syncSchedules = async (trigger: SyncTrigger = 'manual') => {
    if (!apiToken || !connection?.connected) return;
    if (connection.initial_import_completed && !connection.calendar_id) {
      if (trigger === 'manual') setError('양방향 동기화를 위해 새 사이트 일정을 저장할 Apple 달력을 먼저 선택해 주세요.');
      return;
    }
    if (syncInFlightRef.current) {
      if (trigger === 'edit') pendingEditSyncRef.current = true;
      else if (trigger === 'automatic') pendingAutoSyncRef.current = true;
      return;
    }
    if (trigger !== 'manual' && Date.now() < retryAfterRef.current) return;
    if (trigger === 'automatic' && Date.now() - lastSyncAtRef.current < 15_000) return;

    const lockOwner = tabIdRef.current;
    try {
      const currentLock = JSON.parse(localStorage.getItem(SYNC_LOCK_KEY) || 'null') as { owner?: string; expiresAt?: number } | null;
      if (currentLock?.owner !== lockOwner && (currentLock?.expiresAt || 0) > Date.now()) {
        lastSyncAtRef.current = Date.now();
        if (trigger === 'manual') setMessage('다른 탭에서 동기화 중이에요. 끝나면 자동으로 다시 확인합니다.');
        return;
      }
      localStorage.setItem(SYNC_LOCK_KEY, JSON.stringify({ owner: lockOwner, expiresAt: Date.now() + 4 * 60_000 }));
    } catch {
      // Continue without a cross-tab lock when browser storage is unavailable.
    }

    const firstImport = !connection.initial_import_completed;
    const question = firstImport
      ? `처음 연결이에요. Apple의 모든 캘린더 일정을 사이트로 가져올까요? 이미 사이트에서 Apple로 보낸 일정은 중복으로 가져오지 않아요.`
      : `사이트의 SNS 일정 ${schedules.length}개와 Apple의 모든 캘린더에 있는 일정의 추가·수정을 서로 반영할까요? 사이트에서 새로 만든 일정은 “${connection.calendar_name}”에 저장해요.`;
    if (trigger === 'manual' && !window.confirm(question)) {
      try {
        const lock = JSON.parse(localStorage.getItem(SYNC_LOCK_KEY) || 'null') as { owner?: string } | null;
        if (lock?.owner === lockOwner) localStorage.removeItem(SYNC_LOCK_KEY);
      } catch { /* ignore storage errors */ }
      return;
    }
    syncInFlightRef.current = true;
    lastSyncAtRef.current = Date.now();
    writePersistedSyncState({
      lastAttemptAt: lastSyncAtRef.current,
      retryAfter: retryAfterRef.current,
      failures: failureCountRef.current,
    });
    setBusy(true); setError(''); setMessage(trigger !== 'manual' ? 'Apple 캘린더 자동 동기화 중…' : '');
    try {
      const currentItems = isPreviewSession ? schedules : await fetchLatestSchedules(apiToken);
      const currentSchedules = currentItems.filter((item) => item.area === '개인' && item.category === 'SNS 캘린더' && /^\d{4}-\d{2}-\d{2}$/.test(item.due));
      const result = await appleRequest<{
        mode?: 'initial_import'; created: number; updated: number;
        imported?: Array<HubWorkItem & { apple_uid?: string; apple_calendar_id?: string }>;
        items?: Array<HubWorkItem & { apple_uid?: string; apple_calendar_id?: string }>;
      }>(apiToken, '/sync', 'POST', {
        items: currentSchedules.map(({ id, area, category, title, due, status, memo, link, channel, updated }) => ({
          id, area, category, title, due, status, memo, link, channel, updated,
        })),
      });
      const incoming = result.imported ?? result.items ?? [];
      for (const incomingItem of incoming) {
        const item = { ...incomingItem } as HubWorkItem & { apple_uid?: string; apple_calendar_id?: string };
        delete item.apple_uid;
        delete item.apple_calendar_id;
        await onSave(item);
      }
      if (!isPreviewSession) await onReload();
      if (result.mode === 'initial_import') {
        setConnection((current) => current ? { ...current, initial_import_completed: true } : current);
        setMessage(`전체 달력 첫 가져오기 완료: Apple 일정 ${incoming.length}개를 사이트에 저장했어요.`);
      } else {
        setMessage(trigger !== 'manual'
          ? `자동 동기화 완료 · ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`
          : `양방향 동기화 완료: Apple에서 가져오거나 갱신한 일정 ${incoming.length}개, Apple에 새로 만든 일정 ${result.created}개, 수정한 일정 ${result.updated}개`);
      }
      failureCountRef.current = 0;
      retryAfterRef.current = 0;
      setLastSyncedAt(new Date());
    } catch (reason) {
      failureCountRef.current += 1;
      const backoffMinutes = Math.min(30, 3 * (2 ** Math.min(failureCountRef.current - 1, 4)));
      retryAfterRef.current = Date.now() + backoffMinutes * 60_000;
      setError(reason instanceof Error ? reason.message : '동기화하지 못했어요.');
    } finally {
      syncInFlightRef.current = false;
      lastSyncAtRef.current = Date.now();
      persistedSyncStateRef.current = {
        lastAttemptAt: lastSyncAtRef.current,
        retryAfter: retryAfterRef.current,
        failures: failureCountRef.current,
      };
      writePersistedSyncState(persistedSyncStateRef.current);
      setBusy(false);
      try {
        const lock = JSON.parse(localStorage.getItem(SYNC_LOCK_KEY) || 'null') as { owner?: string } | null;
        if (lock?.owner === lockOwner) localStorage.removeItem(SYNC_LOCK_KEY);
      } catch { /* ignore storage errors */ }
      if (pendingEditSyncRef.current || pendingAutoSyncRef.current) {
        const nextTrigger: SyncTrigger = pendingEditSyncRef.current ? 'edit' : 'automatic';
        pendingEditSyncRef.current = false;
        pendingAutoSyncRef.current = false;
        if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = window.setTimeout(() => void syncRunnerRef.current(nextTrigger), 500);
      }
    }
  };

  syncRunnerRef.current = syncSchedules;

  // Sync once when the connected calendar screen is entered or its destination becomes ready.
  useEffect(() => {
    if (!apiToken || !connection?.connected || calendars.length === 0) return;
    if (connection.initial_import_completed && !connection.calendar_id) return;
    const key = `${apiToken}:${connection.initial_import_completed ? 'synced' : 'initial'}:${connection.calendar_id || ''}`;
    if (autoSyncKeyRef.current === key) return;
    autoSyncKeyRef.current = key;
    void syncRunnerRef.current('automatic');
  }, [apiToken, connection?.connected, connection?.initial_import_completed, connection?.calendar_id, calendars.length]);

  // Poll only while the SNS calendar is mounted and visible. Recent activity uses 1 minute;
  // after 5 quiet minutes it falls back to 3 minutes. Repeated failures back off up to 30 minutes.
  useEffect(() => {
    if (!apiToken || !connection?.connected) return;
    const markActivity = () => { lastActivityAtRef.current = Date.now(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        markActivity();
        void syncRunnerRef.current('automatic');
      }
    };
    const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'scroll'];
    activityEvents.forEach((eventName) => window.addEventListener(eventName, markActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (connection.initial_import_completed && !connection.calendar_id) return;
      const sharedState = readPersistedSyncState();
      if (sharedState.lastAttemptAt > lastSyncAtRef.current) {
        persistedSyncStateRef.current = sharedState;
        lastSyncAtRef.current = sharedState.lastAttemptAt;
        retryAfterRef.current = sharedState.retryAfter;
        failureCountRef.current = sharedState.failures;
      }
      const active = Date.now() - lastActivityAtRef.current < 5 * 60_000;
      const interval = active ? 60_000 : 3 * 60_000;
      if (Date.now() - lastSyncAtRef.current >= interval) void syncRunnerRef.current('automatic');
    }, 10_000);
    return () => {
      window.clearInterval(timer);
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, markActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
    };
  }, [apiToken, connection?.connected, connection?.initial_import_completed, connection?.calendar_id]);

  useEffect(() => {
    const onSnsItemSaved = () => {
      if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = window.setTimeout(() => void syncRunnerRef.current('edit'), 700);
    };
    window.addEventListener('ryu-workhub-sns-item-saved', onSnsItemSaved);
    return () => {
      window.removeEventListener('ryu-workhub-sns-item-saved', onSnsItemSaved);
      if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
    };
  }, []);

  const disconnect = async () => {
    if (!apiToken || !window.confirm('저장된 Apple 연결 정보를 지울까요? 백엔드 설정값과 Apple 캘린더 일정은 그대로 남습니다.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await appleRequest<null>(apiToken, '/connection', 'DELETE');
      setConnection((current) => ({ connected: false, credentials_configured: current?.credentials_configured })); setCalendars([]);
      setMessage('저장된 연결 정보를 지웠어요. 다시 연결하면 백엔드 설정값을 사용합니다.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : '연결 정보를 지우지 못했어요.'); }
    finally { setBusy(false); }
  };

  return (
    <section className="apple-sns-connector" aria-label="Apple SNS 캘린더 연동">
      <div className="apple-sns-connector-heading">
        <span><CalendarCheck2 size={17} /><b>Apple의 SNS 캘린더에 연결</b></span>
        {connection?.connected && <em><Link2 size={13} /> 계정 확인됨</em>}
      </div>
      {isPreviewSession && !apiToken ? (
        <div className="apple-sns-login-gate">
          <p>{testMode ? '“로그인 없이 입장”한 일정은 이 브라우저에만 저장돼요. 먼저 업무 허브 테스트 계정으로 로그인하면, 다음 단계에서 Apple ID와 앱 전용 비밀번호를 입력할 수 있어요.' : 'Apple 연동 전에 업무 허브 테스트 계정으로 로그인해 주세요.'}</p>
          {!loginOpen ? <button type="button" onClick={() => setLoginOpen(true)}>업무 허브 테스트 로그인</button> : (
            <form className="apple-sns-login-form" onSubmit={(event) => void loginToTestApi(event)}>
              <label>업무 허브 테스트 아이디<input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
              <label>업무 허브 테스트 비밀번호<input type="password" autoComplete="current-password" value={workHubPassword} onChange={(event) => setWorkHubPassword(event.target.value)} required /></label>
              <div><button type="submit" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</button><button type="button" className="apple-sns-secondary" onClick={() => setLoginOpen(false)}>취소</button></div>
            </form>
          )}
        </div>
      ) : apiToken ? <>
        <p className="apple-sns-privacy">Apple 계정은 백엔드에서 안전하게 사용해요. 이 화면에 들어오면 자동 동기화하고, 일정 편집 뒤에도 반영해요. 열어둔 동안 최근 활동 시 1분, 5분간 조용하면 3분 간격으로 확인해요. 반복 오류 때는 재시도 간격을 늘립니다. 첫 가져오기는 모든 Apple 달력을 대상으로 하며, 이후 새 사이트 일정을 저장할 Apple 달력을 선택해요. 삭제·반복 일정은 자동 반영하지 않습니다.</p>
        {connection?.credentials_configured && <button type="button" className="apple-sns-sync" onClick={() => void connectConfiguredApple()} disabled={busy}>
          {busy ? <LoaderCircle className="spin" size={14} /> : <Link2 size={14} />}
          {connection.connected ? '백엔드 Apple 계정으로 다시 연결' : '백엔드 Apple 계정 연결'}
        </button>}
        {connection && !connection.credentials_configured && <p className="apple-sns-error">백엔드 secrets.json에 Apple 계정 변수를 설정해야 연결할 수 있어요.</p>}
        {connection?.connected && calendars.length > 0 && <div className="apple-sns-calendar-select">
          <label>사이트 새 일정을 저장할 Apple 달력
            <select value={connection.calendar_id || ''} onChange={(event) => void chooseCalendar(event.target.value)} disabled={busy}>
              <option value="">저장할 Apple 캘린더 선택</option>
              {calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}
            </select>
          </label>
          <button type="button" className="apple-sns-sync" onClick={() => void syncSchedules()} disabled={busy || (Boolean(connection.initial_import_completed) && !connection.calendar_id)}>
            {busy ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}
            {connection.initial_import_completed ? '양방향 동기화' : 'Apple 일정 처음 가져오기'}
          </button>
          <button type="button" className="apple-sns-disconnect" onClick={() => void disconnect()} disabled={busy}><Unplug size={13} />연결 정보 삭제</button>
        </div>}
        {connection?.connected && <p className="apple-sns-message" role="status">{lastSyncedAt ? `최근 성공 동기화 ${lastSyncedAt.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : 'SNS 캘린더 화면을 열어두면 자동으로 동기화합니다.'}</p>}
      </> : null}
      {message && <p className="apple-sns-message" role="status">{message}</p>}
      {error && <p className="apple-sns-error" role="alert">{error}</p>}
    </section>
  );
}
