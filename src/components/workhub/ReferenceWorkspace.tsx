import { useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  ImagePlus,
  Lightbulb,
  Link2,
  LoaderCircle,
  Pencil,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { HubWorkItem } from '../../types/workHub';
import { createBlankWorkItem } from '../../workHubConfig';
import {
  fetchReferenceInsights,
  inspectReferenceUrl,
  REFERENCE_CATEGORIES,
} from '../../api/referenceApi';
import type { ReferenceCategory, ReferenceInsightsResponse } from '../../api/referenceApi';
import './ReferenceWorkspace.css';

interface ReferenceAnalysisData {
  thumbnailAnalysis: string;
  videoAnalysis: string;
  captionAnalysis: string;
}

interface ReferenceWorkspaceProps {
  items: HubWorkItem[];
  token?: string | null;
  testMode: boolean;
  onSave: (item: HubWorkItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const ANALYSIS_PREFIX = '__REF_JSON__:';

function parseAnalysis(memo: string): ReferenceAnalysisData {
  if (memo.startsWith(ANALYSIS_PREFIX)) {
    try {
      const parsed = JSON.parse(memo.slice(ANALYSIS_PREFIX.length)) as Partial<ReferenceAnalysisData>;
      return {
        thumbnailAnalysis: parsed.thumbnailAnalysis || '',
        videoAnalysis: parsed.videoAnalysis || '',
        captionAnalysis: parsed.captionAnalysis || '',
      };
    } catch {
      // fall through
    }
  }
  return {
    thumbnailAnalysis: '',
    videoAnalysis: '',
    captionAnalysis: memo || '',
  };
}

function serializeAnalysis(data: ReferenceAnalysisData): string {
  return `${ANALYSIS_PREFIX}${JSON.stringify(data)}`;
}

function buildLocalInsights(
  category: ReferenceCategory,
  entries: Array<{ title: string; analysis: ReferenceAnalysisData }>
): ReferenceInsightsResponse {
  if (!entries.length) {
    return {
      category,
      count: 0,
      top_keywords: [],
      common_patterns: ['아직 등록된 레퍼런스가 없습니다. 상단에서 URL을 추가하면 공통점 인사이트가 정리됩니다.'],
      action_tip: '같은 주제의 인기 릴스·카드뉴스를 3~5개 모아 비교해 보세요.',
    };
  }
  const counts = new Map<string, number>();
  const stop = new Set(['그리고', '하지만', '그래서', '정말', '너무', '진짜', '있는', '없는', '하는', '되는', '입니다', '인스타그램']);
  for (const entry of entries) {
    const text = `${entry.title} ${entry.analysis.thumbnailAnalysis} ${entry.analysis.videoAnalysis} ${entry.analysis.captionAnalysis}`;
    const words = text.match(/[가-힣A-Za-z0-9]{2,}/g) || [];
    for (const raw of words) {
      const w = raw.toLowerCase();
      if (stop.has(w) || /^\d+$/.test(w)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
    }
  }
  const topKeywords = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w);
  const numberCount = entries.filter((e) => /\d/.test(`${e.title} ${e.analysis.thumbnailAnalysis}`)).length;
  const patterns: string[] = [];
  if (topKeywords.length) patterns.push(`자주 등장하는 핵심 키워드: ${topKeywords.join(', ')}`);
  if (numberCount > 0) {
    patterns.push(`전체 ${entries.length}건 중 ${numberCount}건이 숫자(금액·기간·개수)로 시선을 끄는 문안을 사용했습니다.`);
  }
  if (!patterns.length) {
    patterns.push('썸네일 문안·영상 텍스트·멘션 분석을 보완할수록 공통 패턴이 더 선명해집니다.');
  }
  return {
    category,
    count: entries.length,
    top_keywords: topKeywords,
    common_patterns: patterns,
    action_tip: `'${category}' 콘텐츠 기획 시 상위 키워드(${topKeywords.slice(0, 3).join(', ') || category})와 숫자형 후킹을 조합해 보세요.`,
  };
}

export function ReferenceWorkspace({
  items,
  token,
  testMode,
  onSave,
  onDelete,
}: ReferenceWorkspaceProps) {
  const isPreviewSession = !token || token.startsWith('test-preview-');
  const [selectedCategory, setSelectedCategory] = useState<ReferenceCategory>('블로그 부수입');
  const [urlInput, setUrlInput] = useState('');
  const [manualThumbUrl, setManualThumbUrl] = useState('');
  const [showAdvancedInput, setShowAdvancedInput] = useState(false);
  const [manualThumbText, setManualThumbText] = useState('');
  const [manualVideoText, setManualVideoText] = useState('');
  const [manualCaption, setManualCaption] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [insightLoading, setInsightLoading] = useState(false);
  const [serverInsights, setServerInsights] = useState<Record<string, ReferenceInsightsResponse>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ReferenceAnalysisData>({
    thumbnailAnalysis: '',
    videoAnalysis: '',
    captionAnalysis: '',
  });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const thumbFileRef = useRef<HTMLInputElement | null>(null);

  const referenceItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item.area === '개인' &&
          (item.category === '레퍼런스' || item.category === '콘텐츠 제작')
      ),
    [items]
  );

  const categoryCounts = useMemo(() => {
    const map: Record<ReferenceCategory, number> = {
      '블로그 부수입': 0,
      '신혼집 매수후기': 0,
      '재테크 꿀팁': 0,
      인테리어: 0,
    };
    for (const item of referenceItems) {
      if ((REFERENCE_CATEGORIES as readonly string[]).includes(item.channel)) {
        map[item.channel as ReferenceCategory] += 1;
      }
    }
    return map;
  }, [referenceItems]);

  const activeItems = useMemo(
    () =>
      referenceItems
        .filter((item) => item.channel === selectedCategory)
        .map((item) => ({ item, analysis: parseAnalysis(item.memo) })),
    [referenceItems, selectedCategory]
  );

  const activeInsight = useMemo(
    () =>
      serverInsights[selectedCategory] ||
      buildLocalInsights(
        selectedCategory,
        activeItems.map(({ item, analysis }) => ({ title: item.title, analysis }))
      ),
    [serverInsights, selectedCategory, activeItems]
  );

  const handleUploadThumb = (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => setManualThumbUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleAddReference = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanUrl = urlInput.trim();
    if (!cleanUrl) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      let title = manualThumbText.trim().slice(0, 80) || `${selectedCategory} 레퍼런스`;
      let thumbUrl = manualThumbUrl;
      let thumbnailAnalysis = manualThumbText.trim()
        ? `핵심 문안: "${manualThumbText.trim()}"`
        : '썸네일 텍스트를 입력하면 문안 패턴이 정리됩니다.';
      let videoAnalysis = manualVideoText.trim() || '영상/카드 내 텍스트를 보완 입력해 주세요.';
      let captionAnalysis = manualCaption.trim() || '캡션·멘션 내용을 보완 입력해 주세요.';

      if (!isPreviewSession && token) {
        const inspected = await inspectReferenceUrl(token, {
          url: cleanUrl,
          category: selectedCategory,
          manual_thumbnail_text: manualThumbText,
          manual_video_text: manualVideoText,
          manual_caption: manualCaption,
        });
        title = inspected.title || title;
        thumbUrl = manualThumbUrl || inspected.thumbnail_url || '';
        thumbnailAnalysis = inspected.thumbnail_analysis;
        videoAnalysis = inspected.video_analysis;
        captionAnalysis = inspected.caption_analysis;
        if (inspected.fetch_warning) {
          setNotice(inspected.fetch_warning);
        }
      }

      const newItem: HubWorkItem = {
        ...createBlankWorkItem('개인', '레퍼런스'),
        channel: selectedCategory,
        title,
        link: cleanUrl,
        attachment: thumbUrl,
        memo: serializeAnalysis({ thumbnailAnalysis, videoAnalysis, captionAnalysis }),
        status: '완료',
      };
      await onSave(newItem);
      setUrlInput('');
      setManualThumbUrl('');
      setManualThumbText('');
      setManualVideoText('');
      setManualCaption('');
      setShowAdvancedInput(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '레퍼런스를 추가하지 못했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshInsights = async () => {
    if (isPreviewSession || !token) return;
    setInsightLoading(true);
    setError('');
    try {
      const res = await fetchReferenceInsights(
        token,
        selectedCategory,
        activeItems.map(({ item, analysis }) => ({
          title: item.title,
          thumbnail_analysis: analysis.thumbnailAnalysis,
          video_analysis: analysis.videoAnalysis,
          caption_analysis: analysis.captionAnalysis,
        }))
      );
      setServerInsights((prev) => ({ ...prev, [selectedCategory]: res }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '공통 인사이트 분석에 실패했습니다.');
    } finally {
      setInsightLoading(false);
    }
  };

  const handleSaveEdit = async (item: HubWorkItem) => {
    await onSave({
      ...item,
      memo: serializeAnalysis(editDraft),
      updated: new Date().toISOString(),
    });
    setEditingId(null);
  };

  return (
    <section className="ref-workspace">
      <div className="ref-category-tabs" role="tablist" aria-label="레퍼런스 분류">
        {REFERENCE_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={selectedCategory === cat}
            className={selectedCategory === cat ? 'active' : ''}
            onClick={() => {
              setSelectedCategory(cat);
              setNotice('');
              setError('');
            }}
          >
            <span>{cat}</span>
            <b>{categoryCounts[cat]}</b>
          </button>
        ))}
      </div>

      <form className="ref-url-bar" onSubmit={(e) => void handleAddReference(e)}>
        <div className="ref-url-main">
          <label className="ref-url-input-wrap">
            <Link2 size={16} />
            <input
              type="url"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={`[${selectedCategory}] 인스타그램 릴스 또는 카드뉴스 URL을 붙여넣으세요`}
              aria-label="레퍼런스 URL 입력"
            />
          </label>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => thumbFileRef.current?.click()}
            title="썸네일 이미지 직접 첨부 (선택)"
          >
            <ImagePlus size={15} /> {manualThumbUrl ? '썸네일 첨부됨' : '썸네일 첨부'}
          </button>
          <input
            ref={thumbFileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              handleUploadThumb(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setShowAdvancedInput((prev) => !prev)}
          >
            {showAdvancedInput ? '상세 입력 접기' : '텍스트 보완'}
          </button>
          <button type="submit" className="primary-btn" disabled={submitting}>
            {submitting ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}
            분석 추가
          </button>
        </div>

        {showAdvancedInput && (
          <div className="ref-advanced-inputs">
            <textarea
              rows={2}
              value={manualThumbText}
              onChange={(e) => setManualThumbText(e.target.value)}
              placeholder="썸네일에 적힌 텍스트 문안 (선택 · 인스타그램 차단 시 직접 입력)"
            />
            <textarea
              rows={2}
              value={manualVideoText}
              onChange={(e) => setManualVideoText(e.target.value)}
              placeholder="영상/카드뉴스 내부 핵심 자막·텍스트 (선택)"
            />
            <textarea
              rows={2}
              value={manualCaption}
              onChange={(e) => setManualCaption(e.target.value)}
              placeholder="본문 캡션 및 멘션 내용 (선택)"
            />
          </div>
        )}
      </form>

      {notice && <p className="ref-notice">{notice}</p>}
      {error && (
        <p className="naver-mail-error" role="alert">
          {error}
        </p>
      )}

      <div className="ref-insight-card">
        <div className="ref-insight-head">
          <div>
            <span className="ref-insight-eyebrow">
              <Lightbulb size={15} /> {selectedCategory} 공통점 인사이트 ({activeInsight.count}건 분석)
            </span>
          </div>
          {!isPreviewSession && !testMode && (
            <button
              type="button"
              className="secondary-btn"
              disabled={insightLoading || activeItems.length === 0}
              onClick={() => void handleRefreshInsights()}
            >
              {insightLoading ? <LoaderCircle size={13} className="spin" /> : <Sparkles size={13} />}
              인사이트 갱신
            </button>
          )}
        </div>
        {activeInsight.top_keywords.length > 0 && (
          <div className="ref-keyword-chips">
            {activeInsight.top_keywords.map((kw) => (
              <span key={kw}>#{kw}</span>
            ))}
          </div>
        )}
        <ul className="ref-pattern-list">
          {activeInsight.common_patterns.map((pattern, idx) => (
            <li key={idx}>{pattern}</li>
          ))}
        </ul>
        <p className="ref-action-tip">
          <b>기획 팁:</b> {activeInsight.action_tip}
        </p>
      </div>

      <div className="ref-list">
        {activeItems.length === 0 ? (
          <div className="ref-empty">
            <b>{selectedCategory}</b> 분류에 아직 등록된 레퍼런스가 없습니다.
            <br />
            상단 URL 입력 칸에 인스타그램 릴스나 카드뉴스 링크를 넣어 차곡차곡 쌓아 보세요.
          </div>
        ) : (
          activeItems.map(({ item, analysis }) => {
            const isEditing = editingId === item.id;
            return (
              <article key={item.id} className="ref-card">
                <div className="ref-thumb-col">
                  {item.attachment ? (
                    <img src={item.attachment} alt={item.title} className="ref-thumb-img" />
                  ) : (
                    <div className="ref-thumb-placeholder">
                      <ImagePlus size={22} />
                      <span>썸네일 없음</span>
                    </div>
                  )}
                  {item.link && (
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noreferrer"
                      className="ref-source-link"
                    >
                      원본 보기 <ExternalLink size={12} />
                    </a>
                  )}
                </div>

                <div className="ref-analysis-col">
                  <div className="ref-card-head">
                    <h3>{item.title}</h3>
                    <div className="ref-card-actions">
                      {isEditing ? (
                        <button
                          type="button"
                          className="primary-btn"
                          onClick={() => void handleSaveEdit(item)}
                        >
                          <Save size={13} /> 저장
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditDraft(analysis);
                          }}
                        >
                          <Pencil size={13} /> 분석 수정
                        </button>
                      )}
                      <button
                        type="button"
                        className="secondary-btn"
                        title="삭제"
                        onClick={() => void onDelete(item.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <div className="ref-analysis-grid">
                    <div className="ref-analysis-box">
                      <label>썸네일 텍스트 문안 분석</label>
                      {isEditing ? (
                        <textarea
                          rows={3}
                          value={editDraft.thumbnailAnalysis}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              thumbnailAnalysis: e.target.value,
                            }))
                          }
                        />
                      ) : (
                        <p>{analysis.thumbnailAnalysis || '-'}</p>
                      )}
                    </div>

                    <div className="ref-analysis-box">
                      <label>영상 · 카드 내 텍스트 분석</label>
                      {isEditing ? (
                        <textarea
                          rows={3}
                          value={editDraft.videoAnalysis}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, videoAnalysis: e.target.value }))
                          }
                        />
                      ) : (
                        <p>{analysis.videoAnalysis || '-'}</p>
                      )}
                    </div>

                    <div className="ref-analysis-box full">
                      <label>멘션 · 캡션 설명 정리</label>
                      {isEditing ? (
                        <textarea
                          rows={3}
                          value={editDraft.captionAnalysis}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, captionAnalysis: e.target.value }))
                          }
                        />
                      ) : (
                        <p>{analysis.captionAnalysis || '-'}</p>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
