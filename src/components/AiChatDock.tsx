import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Package,
  PanelRightClose,
  Send,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { clearAiChatHistory, sendAiChatMessage } from '../lib/firestore';
import {
  compressImageToBudget,
  formatFirestoreActionError,
  getTotalImageBytes,
  MAX_AI_JOB_IMAGE_BYTES,
  MAX_SINGLE_AI_IMAGE_BYTES,
} from '../lib/images';
import type { AppRoute, ExecutedChatAction } from '../types';

interface AiChatDockProps {
  open: boolean;
  width: number;
  prefillPrompt: string;
  onConsumePrefill: () => void;
  onClose: () => void;
  onOpen: () => void;
  onResize: (width: number) => void;
  onNavigate: (route: AppRoute) => void;
}

const QUICK_STARTERS = [
  'Finn oppskrift på pinnekjøtt fra MatPrat og legg i kokeboka Julemat',
  'Hva kan jeg lage til middag i dag ut fra kjøleskapet mitt?',
  'Sjekk hva i matkammeret som snart utløper og gi middagstips',
  'Jeg lagde nettopp middag – trekk fra det jeg brukte fra kjøleskapet',
];

export function AiChatDock({
  open,
  width,
  prefillPrompt,
  onConsumePrefill,
  onClose,
  onOpen,
  onResize,
  onNavigate,
}: AiChatDockProps) {
  const { user } = useAuth();
  const {
    recipes,
    books,
    pantryItems,
    shoppingList,
    mealPlan,
    aiChat,
    aiJobs,
    aiStatus,
    aiAgentOnline,
    isAiPaused,
    hasAiAccess,
    notify,
  } = useData();

  const [input, setInput] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [sheetMode, setSheetMode] = useState<'half' | 'full'>('half');
  const [sheetDragY, setSheetDragY] = useState(0);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setSheetMode('half');
      setSheetDragY(0);
    }
  }, [open]);

  const isWide = width >= 460;
  const toggleDesktopWidth = () => {
    const isTabletPortrait = typeof window !== 'undefined' && window.innerWidth < 1024;
    if (isWide) {
      onResize(isTabletPortrait ? 310 : 365);
    } else {
      onResize(isTabletPortrait ? 420 : 540);
    }
  };

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.innerWidth < 768) return;
    e.preventDefault();
    setResizing(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const onMove = (ev: PointerEvent) => {
      const isTabletPortrait = window.innerWidth < 1024;
      const minW = isTabletPortrait ? 270 : 300;
      const maxAllowed = Math.min(
        isTabletPortrait ? 440 : 660,
        Math.max(minW + 40, Math.floor(window.innerWidth * 0.52))
      );
      const next = Math.min(maxAllowed, Math.max(minW, window.innerWidth - ev.clientX));
      onResize(next);
    };

    const onUp = () => {
      setResizing(false);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startSheetDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.innerWidth >= 768) return;
    e.preventDefault();
    const startY = e.clientY;
    let latestDelta = 0;

    const onMove = (ev: PointerEvent) => {
      latestDelta = ev.clientY - startY;
      setSheetDragY(Math.max(-140, Math.min(240, latestDelta)));
    };

    const onUp = () => {
      setSheetDragY(0);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);

      if (latestDelta < -50) {
        setSheetMode('full');
      } else if (latestDelta > 65) {
        if (sheetMode === 'full') {
          setSheetMode('half');
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  useEffect(() => {
    if (prefillPrompt) {
      setInput(prefillPrompt);
      onConsumePrefill();
    }
  }, [prefillPrompt, onConsumePrefill]);

  const activeChatJob = useMemo(
    () =>
      aiJobs.find(
        (j) => j.jobType === 'chat' && (j.status === 'pending' || j.status === 'processing')
      ),
    [aiJobs]
  );

  const latestFailedChatJob = useMemo(() => {
    const latest = aiJobs.find((j) => j.jobType === 'chat');
    return latest && latest.status === 'failed' ? latest : null;
  }, [aiJobs]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, aiChat.length, activeChatJob?.id]);

  const handleAttachImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    let current = [...images];
    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith('image/')) continue;
      if (current.length >= 3) {
        notify('Maks 3 bilder per chat-melding', 'warning');
        break;
      }
      const remaining = MAX_AI_JOB_IMAGE_BYTES - getTotalImageBytes(current);
      if (remaining < 45_000) {
        notify('Maks bildeplass nådd for denne meldingen', 'warning');
        break;
      }
      try {
        const compressed = await compressImageToBudget(
          file,
          Math.min(remaining, MAX_SINGLE_AI_IMAGE_BYTES)
        );
        if (compressed) {
          current = [...current, compressed];
        } else {
          notify(`Bildet "${file.name}" var for stort til å komprimeres`, 'warning');
        }
      } catch {
        notify(`Kunne ikke lese "${file.name}"`, 'error');
      }
    }
    setImages(current);
  };

  const submitPrompt = async (textToSend: string) => {
    if (!user?.email) return;
    const trimmed = textToSend.trim();
    if (!trimmed && images.length === 0) return;

    setSending(true);
    try {
      await sendAiChatMessage({
        uid: user.uid,
        userEmail: user.email,
        message: trimmed || 'Hva kan jeg lage med dette?',
        images,
        history: aiChat.map((m) => ({ role: m.role, text: m.text })),
        pantry: pantryItems.map((p) => ({
          id: p.id,
          name: p.name,
          quantity: p.quantity,
          unit: p.unit,
          expiryDate: p.expiryDate,
        })),
        recipes: recipes.map((r) => ({
          id: r.id,
          name: r.name,
          category: r.category,
          ingredients: r.ingredients,
        })),
        books: books.map((b) => ({ id: b.id, name: b.name })),
        shoppingList,
        mealPlan,
      });
      setInput('');
      setImages([]);
    } catch (err) {
      console.error('[Kokebok] Chat-melding feilet:', err);
      notify(
        formatFirestoreActionError(err, 'Kunne ikke sende melding. Prøv igjen.'),
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  const handleActionClick = (action: ExecutedChatAction) => {
    if (action.type === 'save_recipe' && action.recipeId) {
      onNavigate({ view: 'recipe-detail', recipeId: action.recipeId });
    } else if (action.type === 'add_shopping') {
      onNavigate({ view: 'planner', tab: 'shopping' });
    } else if (action.type === 'set_meal_plan') {
      onNavigate({ view: 'planner', tab: 'mealplan' });
    } else {
      onNavigate({ view: 'pantry' });
    }
  };

  const actionIcon = (type: ExecutedChatAction['type']) => {
    if (type === 'save_recipe') return <BookOpen size={13} />;
    if (type === 'add_shopping') return <ShoppingCart size={13} />;
    if (type === 'set_meal_plan') return <CalendarDays size={13} />;
    return <Package size={13} />;
  };

  if (!open) {
    return (
      <button
        type="button"
        className={`ai-launcher-circle ${aiAgentOnline ? 'online' : ''}`}
        onClick={onOpen}
        aria-label="Åpne Kjøkken-AI Chat"
        title="Åpne Kjøkken-AI på høyre side"
      >
        <Sparkles size={23} />
        <span className={`launcher-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
      </button>
    );
  }

  return (
    <>
      {sheetMode === 'full' && (
        <div
          className="ai-dock-mobile-backdrop"
          onClick={() => setSheetMode('half')}
          aria-hidden="true"
        />
      )}
      <aside
        className={`ai-dock sheet-${sheetMode} ${resizing ? 'resizing' : ''}`}
        style={
          sheetDragY !== 0
            ? ({ transform: `translateY(${Math.max(0, sheetDragY)}px)` } as React.CSSProperties)
            : undefined
        }
        aria-label="Kjøkken-AI Chat"
      >
        {/* Mobile bottom-sheet drag pill */}
        <div
          className="ai-sheet-handle"
          onPointerDown={startSheetDrag}
          onClick={() => setSheetMode((m) => (m === 'half' ? 'full' : 'half'))}
          role="button"
          tabIndex={0}
          aria-label={sheetMode === 'half' ? 'Dra opp for større chat' : 'Dra ned for halv skjerm'}
        >
          <span className="ai-sheet-pill" />
        </div>

        {/* Tablet/Desktop side resize handle */}
        <div
          className="ai-dock-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Juster bredden på Kjøkken-AI"
          aria-valuenow={width}
          aria-valuemin={270}
          aria-valuemax={660}
          tabIndex={0}
          title="Dra for å justere bredden (dobbeltklikk for standard)"
          onPointerDown={startResize}
          onDoubleClick={() => onResize(365)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onResize(width + 24);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              onResize(width - 24);
            }
          }}
        >
          <span className="ai-dock-resizer-grip">
            <GripVertical size={13} />
          </span>
        </div>
        <header className="ai-dock-header">
          <div className="row" style={{ gap: '0.55rem' }}>
            <span className="ai-dock-avatar">
              <Sparkles size={16} />
            </span>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: '1.02rem', lineHeight: 1.15 }}>
                Kjøkken-AI
              </div>
              <div className="row" style={{ gap: '0.35rem', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
                <span>
                  {aiAgentOnline
                    ? aiStatus?.activeModel?.split('/').pop() || 'T3 Code klar'
                    : 'T3 Code frakoblet'}
                </span>
              </div>
            </div>
          </div>

          <div className="row" style={{ gap: '0.3rem' }}>
            <button
              type="button"
              className="icon-btn ai-sheet-toggle-btn"
              style={{ width: 32, height: 32 }}
              onClick={() => setSheetMode((m) => (m === 'half' ? 'full' : 'half'))}
              title={sheetMode === 'half' ? 'Utvid chatten' : 'Halv skjerm (se oppskriften bak)'}
              aria-label={sheetMode === 'half' ? 'Utvid chatten' : 'Halv skjerm'}
            >
              {sheetMode === 'half' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            <button
              type="button"
              className="icon-btn ai-width-toggle-btn"
              style={{ width: 32, height: 32 }}
              onClick={toggleDesktopWidth}
              title={isWide ? 'Smalere AI-chat (eller dra kanten til venstre)' : 'Bredere AI-chat (eller dra kanten til venstre)'}
              aria-label={isWide ? 'Gjør AI-chatten smalere' : 'Gjør AI-chatten bredere'}
            >
              {isWide ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            {aiChat.length > 0 && (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 32, height: 32 }}
                title="Ny samtale"
                onClick={() =>
                  user && clearAiChatHistory(user.uid, aiChat.map((m) => m.id))
                }
              >
                <Trash2 size={14} />
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              style={{ width: 32, height: 32 }}
              onClick={onClose}
              title="Minimer til sirkel"
              aria-label="Lukk Kjøkken-AI"
            >
              <PanelRightClose size={16} />
            </button>
          </div>
        </header>

        {/* Compact context ribbon */}
        <div className="ai-dock-context">
          <span>{pantryItems.length} i kjøleskap</span>
          <span>•</span>
          <span>{recipes.length} oppskrifter</span>
          <span>•</span>
          <span>{books.length} bøker</span>
        </div>

        {/* Access / Paused Banner */}
        {!hasAiAccess && (
          <div className="ai-dock-notice">
            <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {isAiPaused
                ? 'AI-tilgangen din er midlertidig pauset av administrator.'
                : 'Be administrator (halvor.thorsenh@gmail.com) gi deg AI-tilgang.'}
            </span>
          </div>
        )}

        {/* Messages */}
        <div className="ai-dock-messages">
          {aiChat.length === 0 ? (
            <div className="ai-dock-empty">
              <MessageSquare size={26} style={{ color: 'var(--accent)', margin: '0 auto 0.45rem' }} />
              <strong style={{ display: 'block', marginBottom: '0.25rem' }}>
                Din kjøkkenhjelper
              </strong>
              <p className="field-hint" style={{ marginBottom: '0.9rem' }}>
                Be meg hente oppskrifter fra MatPrat rett inn i en kokebok, finne middag fra kjøleskapet, eller trekke fra råvarer du har brukt.
              </p>
              <div className="stack-sm">
                {QUICK_STARTERS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="dock-starter"
                    disabled={!hasAiAccess || sending}
                    onClick={() => submitPrompt(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="stack-sm" style={{ gap: '0.75rem' }}>
              {aiChat.map((msg, idx) => {
                const isLast = idx === aiChat.length - 1;
                return (
                  <div key={msg.id} className={`chat-bubble-wrap ${msg.role}`} style={{ maxWidth: '94%' }}>
                    <div className={`chat-bubble ${msg.role}`} style={{ padding: '0.7rem 0.85rem', fontSize: '0.88rem' }}>
                      {msg.images && msg.images.length > 0 && (
                        <div className="preview-grid" style={{ marginTop: 0, marginBottom: '0.45rem' }}>
                          {msg.images.map((src, i) => (
                            <img
                              key={i}
                              src={src}
                              alt="Vedlegg"
                              style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 7 }}
                            />
                          ))}
                        </div>
                      )}
                      <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>

                      {msg.executedActions && msg.executedActions.length > 0 && (
                        <div className="chat-actions-box">
                          <div className="row" style={{ gap: '0.3rem', fontSize: '0.74rem', fontWeight: 700, color: 'var(--accent)', marginBottom: '0.3rem' }}>
                            <CheckCircle2 size={13} /> Utført i Kokebok:
                          </div>
                          <div className="stack-sm" style={{ gap: '0.35rem' }}>
                            {msg.executedActions.map((act, i) => (
                              <button
                                key={i}
                                type="button"
                                className="chip active"
                                style={{ fontSize: '0.76rem', padding: '0.28rem 0.55rem', justifyContent: 'space-between' }}
                                onClick={() => handleActionClick(act)}
                              >
                                <span className="row" style={{ gap: '0.35rem' }}>
                                  {actionIcon(act.type)}
                                  {act.label}
                                </span>
                                <ArrowRight size={12} />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {msg.modelUsed && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', marginTop: '0.35rem' }}>
                          {msg.modelUsed}
                        </div>
                      )}
                    </div>

                    {isLast && msg.role === 'assistant' && msg.suggestedPrompts && msg.suggestedPrompts.length > 0 && (
                      <div className="stack-sm" style={{ marginTop: '0.35rem', width: '100%' }}>
                        {msg.suggestedPrompts.slice(0, 3).map((s) => (
                          <button
                            key={s}
                            type="button"
                            className="dock-starter"
                            disabled={sending || Boolean(activeChatJob)}
                            onClick={() => submitPrompt(s)}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {activeChatJob && (
                <div className="chat-bubble-wrap assistant" style={{ maxWidth: '94%' }}>
                  <div className="chat-bubble assistant row" style={{ gap: '0.45rem', padding: '0.65rem 0.85rem', fontSize: '0.86rem' }}>
                    <Loader2 size={15} className="spin" style={{ color: 'var(--accent)' }} />
                    <span>{activeChatJob.progress || 'Tenker...'}</span>
                  </div>
                </div>
              )}

              {!activeChatJob && latestFailedChatJob && (
                <div className="chat-bubble-wrap assistant" style={{ maxWidth: '94%' }}>
                  <div
                    className="chat-bubble assistant"
                    style={{
                      padding: '0.65rem 0.85rem',
                      fontSize: '0.84rem',
                      borderColor: 'var(--danger)',
                      background: 'var(--danger-soft)',
                      color: 'var(--danger)',
                    }}
                  >
                    {latestFailedChatJob.error || 'Siste forespørsel feilet'}
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          className="ai-dock-composer"
          onSubmit={(e) => {
            e.preventDefault();
            submitPrompt(input);
          }}
        >
          {images.length > 0 && (
            <div className="preview-grid" style={{ marginTop: 0, marginBottom: '0.45rem' }}>
              {images.map((src, i) => (
                <div key={i} className="preview-thumb" style={{ width: 52, height: 52 }}>
                  <img src={src} alt="Vedlegg" />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                    aria-label="Fjern bilde"
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="row" style={{ gap: '0.4rem', alignItems: 'flex-end' }}>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 36, height: 36, flexShrink: 0 }}
              title="Legg ved bilde"
              onClick={() => fileRef.current?.click()}
              disabled={!hasAiAccess}
            >
              <Camera size={16} />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                handleAttachImages(e.target.files);
                e.target.value = '';
              }}
            />

            <textarea
              className="textarea ai-dock-textarea"
              rows={2}
              placeholder="F.eks. «Finn pinnekjøtt fra MatPrat og legg i Julemat»..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitPrompt(input);
                }
              }}
              disabled={!hasAiAccess}
            />

            <button
              type="submit"
              className="btn btn-primary"
              style={{ padding: '0 0.75rem', minHeight: 38 }}
              disabled={sending || Boolean(activeChatJob) || !hasAiAccess || (!input.trim() && images.length === 0)}
              aria-label="Send melding"
            >
              <Send size={15} />
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}
