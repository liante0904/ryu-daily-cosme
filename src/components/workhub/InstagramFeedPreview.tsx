import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ExternalLink,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { fetchInstagramFeed } from '../../api/instagramFeedApi';
import type { InstagramFeedItem } from '../../api/instagramFeedApi';
import './InstagramFeedPreview.css';

interface DraftThumbnail {
  id: string;
  title: string;
  dataUrl: string;
}

interface InstagramFeedPreviewProps {
  token?: string | null;
  testMode?: boolean;
}

const DRAFT_STORAGE_KEY = 'ryu_studio_lamer_draft_thumbs_v1';
const MANUAL_FEED_STORAGE_KEY = 'ryu_studio_lamer_manual_feed_v1';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
}

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function InstagramFeedPreview({ token, testMode }: InstagramFeedPreviewProps) {
  const isPreviewSession = !token || token.startsWith('test-preview-');
  const [username, setUsername] = useState('studio_lamer_');
  const [configured, setConfigured] = useState(false);
  const [envPath, setEnvPath] = useState('/home/ubuntu/ryu/.env.instagram');
  const [liveItems, setLiveItems] = useState<InstagramFeedItem[]>([]);
  const [manualItems, setManualItems] = useState<DraftThumbnail[]>(() =>
    loadStoredJson<DraftThumbnail[]>(MANUAL_FEED_STORAGE_KEY, [])
  );
  const [drafts, setDrafts] = useState<DraftThumbnail[]>(() =>
    loadStoredJson<DraftThumbnail[]>(DRAFT_STORAGE_KEY, [])
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [aspectMode, setAspectMode] = useState<'portrait' | 'square'>('portrait');
  const draftInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(drafts));
    } catch {
      // ignore quota errors
    }
  }, [drafts]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MANUAL_FEED_STORAGE_KEY, JSON.stringify(manualItems));
    } catch {
      // ignore quota errors
    }
  }, [manualItems]);

  const loadFeed = useCallback(async () => {
    if (!token || isPreviewSession) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetchInstagramFeed(token, 18);
      setConfigured(res.configured);
      setUsername(res.username || 'studio_lamer_');
      setEnvPath(res.env_path || '/home/ubuntu/ryu/.env.instagram');
      setLiveItems(res.items || []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '인스타그램 피드를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [token, isPreviewSession]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const handleAddFiles = async (files: FileList | null, target: 'draft' | 'manual') => {
    if (!files || files.length === 0) return;
    const added: DraftThumbnail[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      const dataUrl = await readFileAsDataUrl(file);
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        dataUrl,
      });
    }
    if (!added.length) return;
    if (target === 'draft') {
      setDrafts((prev) => [...added, ...prev]);
    } else {
      setManualItems((prev) => [...prev, ...added]);
    }
  };

  const moveDraft = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= drafts.length) return;
    setDrafts((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  };

  const baseFeedCount = liveItems.length > 0 ? liveItems.length : manualItems.length;

  return (
    <section className="ig-preview-wrap">
      <div className="ig-preview-header">
        <div className="ig-profile-meta">
          <div className="ig-avatar">
            <Camera size={22} />
          </div>
          <div>
            <div className="ig-handle-row">
              <h2>@{username}</h2>
              <a
                href={`https://www.instagram.com/${username}/`}
                target="_blank"
                rel="noreferrer"
                className="ig-ext-link"
              >
                인스타 열기 <ExternalLink size={12} />
              </a>
            </div>
            <p>
              새 썸네일을 삽입하면 기존 피드 상단에 배치되었을 때 전체 3열 구도가 어떻게 밀리고 보이는지 미리 확인할 수 있습니다.
            </p>
          </div>
        </div>

        <div className="ig-header-actions">
          <div className="ig-aspect-toggle" role="group" aria-label="그리드 비율">
            <button
              type="button"
              className={aspectMode === 'portrait' ? 'active' : ''}
              onClick={() => setAspectMode('portrait')}
            >
              4:5 (최신)
            </button>
            <button
              type="button"
              className={aspectMode === 'square' ? 'active' : ''}
              onClick={() => setAspectMode('square')}
            >
              1:1
            </button>
          </div>

          <button
            type="button"
            className="primary-btn"
            onClick={() => draftInputRef.current?.click()}
          >
            <ImagePlus size={15} /> 새 썸네일 삽입
          </button>
          <input
            ref={draftInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void handleAddFiles(e.target.files, 'draft');
              e.target.value = '';
            }}
          />

          {!isPreviewSession && (
            <button
              type="button"
              className="secondary-btn"
              onClick={() => void loadFeed()}
              disabled={loading}
            >
              {loading ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
              실제 피드 동기화
            </button>
          )}
        </div>
      </div>

      {!configured && (
        <div className="ig-setup-banner">
          <div>
            <strong>
              {testMode
                ? '테스트 모드에서는 실제 API 대신 수동 피드 이미지로 미리보기할 수 있습니다.'
                : 'Instagram Graph API 토큰 미설정 상태입니다.'}
            </strong>
            <p>
              서버 설정 파일(<code>{envPath}</code>)에 <code>INSTAGRAM_GRAPH_ACCESS_TOKEN</code>을 입력하면{' '}
              <code>@{username}</code>의 실제 피드가 자동 동기화됩니다. 토큰 연결 전에는 아래 버튼으로 기존 피드 캡처를 올려 바로 시뮬레이션할 수 있습니다.
            </p>
          </div>
          <div className="ig-setup-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => manualInputRef.current?.click()}
            >
              <Upload size={14} /> 기존 피드 이미지 추가
            </button>
            <input
              ref={manualInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                void handleAddFiles(e.target.files, 'manual');
                e.target.value = '';
              }}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="naver-mail-error" role="alert">
          {error}
        </p>
      )}

      <div className="ig-preview-toolbar">
        <span>
          예정 썸네일 <b>{drafts.length}장</b> · 기존 피드 <b>{baseFeedCount}장</b>
        </span>
        {drafts.length > 0 && (
          <button
            type="button"
            className="ig-text-btn"
            onClick={() => setDrafts([])}
          >
            예정 썸네일 전체 비우기
          </button>
        )}
      </div>

      <div className={`ig-feed-grid ${aspectMode}`}>
        {drafts.map((draft, idx) => (
          <div key={draft.id} className="ig-tile draft">
            <img src={draft.dataUrl} alt={draft.title} />
            <span className="ig-tile-badge">예정 #{idx + 1}</span>
            <div className="ig-tile-controls">
              <button
                type="button"
                title="앞으로 이동"
                disabled={idx === 0}
                onClick={() => moveDraft(idx, -1)}
              >
                <ArrowLeft size={13} />
              </button>
              <button
                type="button"
                title="뒤로 이동"
                disabled={idx === drafts.length - 1}
                onClick={() => moveDraft(idx, 1)}
              >
                <ArrowRight size={13} />
              </button>
              <button
                type="button"
                title="삭제"
                onClick={() => setDrafts((prev) => prev.filter((item) => item.id !== draft.id))}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}

        {liveItems.length > 0
          ? liveItems.map((item) => (
              <a
                key={item.id}
                href={item.permalink || `https://www.instagram.com/${username}/`}
                target="_blank"
                rel="noreferrer"
                className="ig-tile live"
                title={item.caption || ''}
              >
                <img src={item.image_url} alt={item.caption?.slice(0, 40) || '인스타그램 피드'} />
                {item.media_type === 'VIDEO' && <span className="ig-tile-type">REELS</span>}
              </a>
            ))
          : manualItems.map((item) => (
              <div key={item.id} className="ig-tile live">
                <img src={item.dataUrl} alt={item.title} />
                <button
                  type="button"
                  className="ig-manual-remove"
                  title="기존 피드에서 제거"
                  onClick={() =>
                    setManualItems((prev) => prev.filter((entry) => entry.id !== item.id))
                  }
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}

        {drafts.length === 0 && baseFeedCount === 0 && (
          <div className="ig-empty-state">
            <ImagePlus size={28} />
            <p>
              상단의 <b>[새 썸네일 삽입]</b>으로 예정 썸네일을 올리거나, <b>[기존 피드 이미지 추가]</b>로 현재 피드를 구성해 보세요.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
