import { useEffect, useState } from 'react';
import { Bot, Check, ChevronDown, LoaderCircle, Send, X } from 'lucide-react';
import { API_BASE_URL } from '../../utils';
import './WorkHubAssistant.css';

type Proposal = {
  action: 'create' | 'update' | 'delete' | 'clarify';
  summary: string;
  question?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
};
type Job = { id: string; status: string; proposal?: Proposal | null; error?: string | null };

const label: Record<string, string> = {
  area: '영역', category: '분류', title: '제목', status: '상태', priority: '우선순위',
  owner: '담당자', due: '기한', memo: '메모', link: '신청 링크', channel: '카테고리', agency: '대행사',
  attachment: '제공 내역', creative: '콘텐츠', setup: '준비 사항', spend: '비용',
  revenue: '매출', roas: 'ROAS', cvr: '전환율', ctr: '클릭률',
};

async function assistantRequest(token: string, path: string, method = 'GET', body?: unknown) {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/ryu/workhub/assistant${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.detail || `요청이 처리되지 않았어요 (${response.status}). 다시 시도해 주세요.`);
  return payload;
}

export function WorkHubAssistant({ token, area, category, onApplied }: { token: string; area: string; category: string; onApplied: () => void }) {
  const [open, setOpen] = useState(false);
  const [command, setCommand] = useState('');
  const [lastCommand, setLastCommand] = useState('');
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!job?.id || !['queued', 'planning'].includes(job.status)) return;
    const timer = window.setInterval(() => {
      void assistantRequest(token, `/jobs/${job.id}`).then(setJob).catch((reason: Error) => setError(reason.message));
    }, 1600);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status, token]);

  const submit = async () => {
    if (!command.trim()) return;
    setBusy(true); setError('');
    try {
      const trimmed = command.trim();
      const contextualCommand = `현재 화면: 영역=${area}, 분류=${category}\n사용자 요청: ${trimmed}`;
      setJob(await assistantRequest(token, '/jobs', 'POST', { command: contextualCommand }));
      setLastCommand(trimmed);
      setCommand('');
    }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  };

  const retry = async () => {
    if (!lastCommand) return;
    setBusy(true); setError('');
    try {
      const contextualCommand = `현재 화면: 영역=${area}, 분류=${category}\n사용자 요청: ${lastCommand}`;
      setJob(await assistantRequest(token, '/jobs', 'POST', { command: contextualCommand }));
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  };

  const decide = async (choice: 'approve' | 'reject') => {
    if (!job) return;
    setBusy(true); setError('');
    try {
      await assistantRequest(token, `/jobs/${job.id}/${choice}`, 'POST');
      setJob({ ...job, status: choice === 'approve' ? 'completed' : 'rejected' });
      if (choice === 'approve') onApplied();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  };

  const proposal = job?.proposal;
  const before = proposal?.before || {};
  const after = proposal?.after || {};
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => key !== 'updated' && before[key] !== after[key]);

  return <>
    <button className="codex-launch" onClick={() => setOpen(!open)} aria-expanded={open}>
      <Bot size={17} /> Codex에 요청 <ChevronDown size={14} />
    </button>
    {open && <div className="codex-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="codex-panel" role="dialog" aria-modal="true" aria-label="Codex 데이터 변경 요청">
      <header><div><Bot size={18} /><strong>업무 데이터 요청</strong></div><button onClick={() => setOpen(false)} aria-label="닫기"><X size={17} /></button></header>
      <p>요청 내용을 적으면 변경안을 만들어요. 데이터는 승인 전까지 저장되지 않습니다.</p>
      <div className="codex-menu-hints">
        <b>이렇게 말하면 해당 메뉴에 정리돼요</b>
        <ul>
          <li><span>“리뷰노트 체험 리뷰 등록해줘”</span><strong>블로그</strong></li>
          <li><span>“경제 인스타 카드뉴스 일정 추가해줘”</span><strong>경제 인스타</strong></li>
          <li><span>“금요일 릴스 업로드 일정 추가해줘”</span><strong>SNS 캘린더</strong></li>
          <li><span>“목요일 병원 예약 추가해줘”</span><strong>개인 캘린더</strong></li>
        </ul>
      </div>
      <p className="codex-paste-hint">리뷰노트 화면을 복사해 붙여넣어도 돼요. 업체명·대행사·기한·제공 내역을 찾아 정리합니다.</p>
      <textarea value={command} onChange={(event) => setCommand(event.target.value)} placeholder="예: 리뷰노트에서 복사한 체험 리뷰 내용을 붙여넣고 ‘블로그 체험 리뷰로 등록해줘’라고 적어주세요." maxLength={12000} />
      <small className="codex-char-count">{command.length.toLocaleString()} / 12,000자</small>
      <button className="codex-submit" disabled={busy || !command.trim()} onClick={() => void submit()}>
        {busy ? <LoaderCircle className="spin" size={16} /> : <Send size={15} />} 요청 보내기
      </button>
      {job && <div className="codex-result">
        {['queued', 'planning'].includes(job.status) && <span><LoaderCircle className="spin" size={16} /> 변경안을 만들고 있어요…</span>}
        {job.status === 'awaiting_approval' && proposal && <>
          <div className="codex-result-heading"><strong>Codex가 정리한 변경안</strong><span>{proposal.action === 'create' ? '새로 추가' : proposal.action === 'delete' ? '삭제 요청' : '내용 수정'}</span></div>
          <p className="codex-summary">{proposal.summary}</p>
          {proposal.action === 'delete' ? <div className="codex-delete-preview"><b>삭제 대상</b><span>{String(before.title || '')}</span></div> : <div className="codex-diff">
            <div className="codex-diff-head"><b>항목</b>{proposal.action === 'create' ? <b>추가할 내용</b> : <><b>현재 내용</b><b>변경할 내용</b></>}</div>
            {(proposal.action === 'create' ? Object.keys(after) : changed).filter((key) => key !== 'id' && key !== 'updated').map((key) => <div className="codex-diff-row" key={key}>
              <b>{label[key] || key}</b>
              {proposal.action !== 'create' && <span>{String(before[key] ?? '—')}</span>}
              {proposal.action !== 'create' && <i aria-hidden="true">→</i>}
              <span>{String(after[key] ?? '—')}</span>
            </div>)}
          </div>}
          <div className="codex-decisions"><button disabled={busy} onClick={() => void decide('reject')}>거절</button><button disabled={busy} onClick={() => void decide('approve')}><Check size={15} /> {proposal.action === 'delete' ? '삭제 승인' : '승인하고 저장'}</button></div>
        </>}
        {job.status === 'needs_input' && <p>{proposal?.question || '요청을 더 구체적으로 적어주세요.'}</p>}
        {job.status === 'completed' && <p className="success">변경사항을 저장했어요.</p>}
        {job.status === 'rejected' && <p>변경안을 거절했어요.</p>}
        {job.status === 'failed' && <><p>{job.error || '변경안을 만들지 못했어요.'}</p><button className="codex-retry" disabled={busy || !lastCommand} onClick={() => void retry()}>같은 내용 다시 시도</button></>}
        {job.status === 'expired' && <><p>요청 시간이 만료됐어요. 다시 요청해 주세요.</p><button className="codex-retry" disabled={busy || !lastCommand} onClick={() => void retry()}>같은 내용 다시 시도</button></>}
      </div>}
      {error && <p className="codex-error">{error}</p>}
      </section>
    </div>}
  </>;
}
