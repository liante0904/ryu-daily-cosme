import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarCheck2, Link2, LoaderCircle, LockKeyhole, RefreshCw, Unplug } from 'lucide-react';
import type { HubWorkItem } from '../../types/workHub';
import { API_BASE_URL } from '../../utils';
import './AppleCalendarConnection.css';

type CalendarOption = { id: string; name: string };
type Connection = {
  connected: boolean;
  apple_id_hint?: string | null;
  calendar_id?: string | null;
  calendar_name?: string | null;
  initial_import_completed?: boolean;
};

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

export function AppleCalendarConnection({
  token,
  items,
  testMode,
  onSave,
}: {
  token: string | null;
  items: HubWorkItem[];
  testMode: boolean;
  onSave: (item: HubWorkItem) => Promise<void>;
}) {
  const isPreviewSession = !token || token.startsWith('test-preview-');
  const [testApiToken, setTestApiToken] = useState('');
  const apiToken = isPreviewSession ? testApiToken : token;
  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [workHubPassword, setWorkHubPassword] = useState('');
  const [appleId, setAppleId] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [connection, setConnection] = useState<Connection | null>(null);
  const [calendars, setCalendars] = useState<CalendarOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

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

  const connectApple = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!apiToken) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await appleRequest<Connection & { calendars: CalendarOption[] }>(apiToken, '/connect', 'POST', {
        apple_id: appleId.trim(), app_password: appPassword,
      });
      setConnection(result);
      setCalendars(result.calendars);
      setAppleId('');
      setMessage('Apple 계정 확인을 마쳤어요. 아래에서 “SNS 캘린더”를 선택해 주세요.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Apple 캘린더 연결에 실패했어요.');
    } finally {
      setAppPassword('');
      setBusy(false);
    }
  };

  const chooseCalendar = async (calendarId: string) => {
    if (!apiToken || !calendarId) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await appleRequest<Connection>(apiToken, '/calendar', 'PUT', { calendar_id: calendarId });
      setConnection((current) => ({ ...current, ...result, connected: true }));
      setMessage(`Apple의 “${result.calendar_name}” 달력을 선택했어요.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Apple 달력을 선택하지 못했어요.'); }
    finally { setBusy(false); }
  };

  const syncSchedules = async () => {
    if (!apiToken || !connection?.calendar_id) return;
    const firstImport = !connection.initial_import_completed;
    const question = firstImport
      ? `처음 연결이에요. Apple 캘린더 “${connection.calendar_name}”의 일정을 사이트로 가져올까요? 이미 이 사이트에서 Apple로 보낸 일정은 중복으로 가져오지 않아요.`
      : `사이트의 SNS 일정 ${schedules.length}개와 Apple 캘린더 “${connection.calendar_name}”의 추가·수정 일정을 서로 반영할까요?`;
    if (!window.confirm(question)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await appleRequest<{
        mode?: 'initial_import'; created: number; updated: number;
        imported?: Array<HubWorkItem & { apple_uid?: string }>;
        items?: Array<HubWorkItem & { apple_uid?: string }>;
      }>(apiToken, '/sync', 'POST', {
        items: schedules.map(({ id, area, category, title, due, status, memo, link, channel }) => ({
          id, area, category, title, due, status, memo, link, channel,
        })),
      });
      const incoming = result.imported ?? result.items ?? [];
      for (const incomingItem of incoming) {
        const item = { ...incomingItem } as HubWorkItem & { apple_uid?: string };
        delete item.apple_uid;
        await onSave(item);
      }
      if (result.mode === 'initial_import') {
        setConnection((current) => current ? { ...current, initial_import_completed: true } : current);
        setMessage(`첫 가져오기 완료: Apple 일정 ${incoming.length}개를 사이트에 저장했어요.`);
      } else {
        setMessage(`양방향 동기화 완료: Apple에서 가져오거나 갱신한 일정 ${incoming.length}개, Apple에 새로 만든 일정 ${result.created}개, 수정한 일정 ${result.updated}개`);
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : '동기화하지 못했어요.'); }
    finally { setBusy(false); }
  };

  const disconnect = async () => {
    if (!apiToken || !window.confirm('테스트 서버에 저장된 Apple 연결 정보를 지울까요? Apple 캘린더에 이미 보낸 일정은 그대로 남습니다.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await appleRequest<null>(apiToken, '/connection', 'DELETE');
      setConnection({ connected: false }); setCalendars([]);
      setMessage('테스트 서버에서 Apple 연결 정보를 지웠어요.');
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
        <form className="apple-sns-credentials" onSubmit={(event) => void connectApple(event)}>
          <label>Apple ID<input type="email" autoComplete="username" value={appleId} onChange={(event) => setAppleId(event.target.value)} placeholder={connection?.apple_id_hint || 'Apple ID 이메일'} required /></label>
          <label>앱 전용 비밀번호<input type="password" autoComplete="new-password" value={appPassword} onChange={(event) => setAppPassword(event.target.value)} placeholder="xxxx-xxxx-xxxx-xxxx" required /></label>
          <button type="submit" disabled={busy || !appleId.trim() || !appPassword}><LockKeyhole size={14} />{busy ? '계정 확인 중…' : 'Apple 계정 확인'}</button>
        </form>
        <p className="apple-sns-privacy">비밀번호는 테스트 서버에 암호화해 보관합니다. 첫 동기화는 Apple 일정을 가져오고, 그다음부터 추가·수정을 양쪽에 반영해요. 사이트에서는 날짜만 보이며 삭제와 반복 일정은 자동 반영하지 않아요.</p>
        {connection?.connected && calendars.length > 0 && <div className="apple-sns-calendar-select">
          <label>동기화할 Apple 달력
            <select value={connection.calendar_id || ''} onChange={(event) => void chooseCalendar(event.target.value)} disabled={busy}>
              <option value="">Apple 캘린더 선택</option>
              {calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}
            </select>
          </label>
          <button type="button" className="apple-sns-sync" onClick={() => void syncSchedules()} disabled={busy || !connection.calendar_id}>
            {busy ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}
            {connection.initial_import_completed ? '양방향 동기화' : 'Apple 일정 처음 가져오기'}
          </button>
          <button type="button" className="apple-sns-disconnect" onClick={() => void disconnect()} disabled={busy}><Unplug size={13} />연결 정보 삭제</button>
        </div>}
      </> : null}
      {message && <p className="apple-sns-message" role="status">{message}</p>}
      {error && <p className="apple-sns-error" role="alert">{error}</p>}
    </section>
  );
}
