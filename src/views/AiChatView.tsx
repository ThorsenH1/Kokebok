import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Camera,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Package,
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

interface AiChatViewProps {
  initialPrompt?: string;
  onNavigate: (route: AppRoute) => void;
}

const STARTER_PROMPTS = [
  'Hva kan jeg lage til middag i dag ut fra det jeg har i kjøleskapet?',
  'Gi meg en rask og god hverdagsoppskrift til 4 personer og lagre den i kokeboka',
  'Sjekk hvilke råvarer i matkammeret som snart går ut og foreslå hva jeg bør bruke først',
  'Lag forslag til middager resten av uken og legg manglende varer på handlelisten',
];

export function AiChatView({ initialPrompt = '', onNavigate }: AiChatViewProps) {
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
    aiConfig,
    hasAiAccess,
    notify,
  } = useData();

  const [input, setInput] = useState(initialPrompt);
  const [images, setImages] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const activeChatJob = useMemo(
    () => aiJobs.find((j) => j.jobType === 'chat' && (j.status === 'pending' || j.status === 'processing')),
    [aiJobs]
  );

  const latestFailedChatJob = useMemo(() => {
    const latest = aiJobs.find((j) => j.jobType === 'chat');
    return latest && latest.status === 'failed' ? latest : null;
  }, [aiJobs]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [aiChat.length, activeChatJob?.id]);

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
        if (compressed) current = [...current, compressed];
        else notify(`Bildet "${file.name}" var for stort til å komprimeres`, 'warning');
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

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitPrompt(input);
  };

  const handleClearChat = async () => {
    if (!user || aiChat.length === 0) return;
    await clearAiChatHistory(
      user.uid,
      aiChat.map((m) => m.id)
    );
    notify('Startet ny samtale', 'info');
  };

  const handleActionClick = (action: ExecutedChatAction) => {
    if (action.type === 'save_recipe' && action.recipeId) {
      onNavigate({ view: 'recipe-detail', recipeId: action.recipeId });
    } else if (action.type === 'add_shopping') {
      onNavigate({ view: 'planner', tab: 'shopping' });
    } else if (action.type === 'set_meal_plan') {
      onNavigate({ view: 'planner', tab: 'mealplan' });
    } else if (action.type === 'update_pantry' || action.type === 'deduct_pantry') {
      onNavigate({ view: 'pantry' });
    }
  };

  const actionIcon = (type: ExecutedChatAction['type']) => {
    if (type === 'save_recipe') return <BookOpen size={14} />;
    if (type === 'add_shopping') return <ShoppingCart size={14} />;
    if (type === 'set_meal_plan') return <CalendarDays size={14} />;
    return <Package size={14} />;
  };

  return (
    <div className="chat-shell">
      <header className="page-header" style={{ marginBottom: '0.75rem' }}>
        <div>
          <h1>Kjøkken-AI</h1>
          <p className="page-subtitle">
            Spør om middagstips fra kjøleskapet, få nye oppskrifter lagret rett i boka, eller trekk fra brukte råvarer.
          </p>
        </div>

        <div className="row">
          <div className="ai-status-pill light" style={{ marginBottom: 0 }}>
            <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
            {aiAgentOnline
              ? `T3 Code klar${aiStatus?.activeModel ? ` (${aiStatus.activeModel})` : ''}`
              : 'T3 Code frakoblet'}
          </div>
          {aiChat.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleClearChat}>
              <Trash2 size={14} /> Ny samtale
            </button>
          )}
        </div>
      </header>

      {/* Context strip so user sees what the AI knows */}
      <div className="row" style={{ marginBottom: '0.85rem', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
        <span className="tag">Kjøleskap/matkammer: {pantryItems.length} varer</span>
        <span className="tag">Oppskrifter: {recipes.length}</span>
        <span className="tag">Handleliste: {shoppingList.filter((i) => !i.checked).length} varer</span>
      </div>

      {!hasAiAccess && (
        <div className="card card-pad" style={{ borderColor: 'var(--warm)', background: 'var(--warm-soft)', marginBottom: '0.85rem' }}>
          <div className="row">
            <ShieldAlert size={18} style={{ color: 'var(--warm)' }} />
            <span style={{ fontSize: '0.9rem' }}>
              {!aiConfig
                ? 'Aktiver deg som AI-eier i Innstillinger for å bruke Kjøkken-AI.'
                : 'Be eieren legge til e-posten din under Innstillinger → Lokal T3 Code AI-agent.'}
            </span>
          </div>
        </div>
      )}

      {/* Messages area */}
      <div className="chat-messages card">
        {aiChat.length === 0 ? (
          <div className="chat-empty">
            <MessageSquare size={34} style={{ color: 'var(--accent)', margin: '0 auto 0.5rem' }} />
            <h3 style={{ fontSize: '1.2rem', marginBottom: '0.35rem' }}>Hei! Hva skal vi lage i dag?</h3>
            <p className="field-hint" style={{ maxWidth: '46ch', margin: '0 auto 1.25rem' }}>
              Jeg ser hva du har i kjøleskapet og kokeboka di. Jeg kan foreslå middager, lagre nye oppskrifter, legge ting på handlelisten og fjerne varer du har brukt.
            </p>
            <div className="starter-grid">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="starter-card"
                  disabled={!hasAiAccess || sending}
                  onClick={() => submitPrompt(prompt)}
                >
                  <Sparkles size={14} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="stack" style={{ gap: '0.9rem' }}>
            {aiChat.map((msg, idx) => {
              const isLast = idx === aiChat.length - 1;
              return (
                <div key={msg.id} className={`chat-bubble-wrap ${msg.role}`}>
                  <div className={`chat-bubble ${msg.role}`}>
                    {msg.images && msg.images.length > 0 && (
                      <div className="preview-grid" style={{ marginTop: 0, marginBottom: '0.5rem' }}>
                        {msg.images.map((src, i) => (
                          <img
                            key={i}
                            src={src}
                            alt="Vedlagt bilde"
                            style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8 }}
                          />
                        ))}
                      </div>
                    )}

                    <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>

                    {/* Executed Actions */}
                    {msg.executedActions && msg.executedActions.length > 0 && (
                      <div className="chat-actions-box">
                        <div className="row" style={{ gap: '0.35rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent)', marginBottom: '0.35rem' }}>
                          <CheckCircle2 size={14} /> Utført i Kokebok:
                        </div>
                        <div className="chip-row">
                          {msg.executedActions.map((act, i) => (
                            <button
                              key={i}
                              type="button"
                              className="chip active"
                              style={{ fontSize: '0.8rem', padding: '0.32rem 0.65rem' }}
                              onClick={() => handleActionClick(act)}
                            >
                              {actionIcon(act.type)}
                              <span>{act.label}</span>
                              <ArrowRight size={12} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.modelUsed && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '0.45rem' }}>
                        {msg.modelUsed}
                      </div>
                    )}
                  </div>

                  {/* Suggested Follow-ups on latest assistant message */}
                  {isLast && msg.role === 'assistant' && msg.suggestedPrompts && msg.suggestedPrompts.length > 0 && (
                    <div className="chip-row" style={{ marginTop: '0.45rem' }}>
                      {msg.suggestedPrompts.map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="chip"
                          style={{ fontSize: '0.8rem' }}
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
              <div className="chat-bubble-wrap assistant">
                <div className="chat-bubble assistant row" style={{ gap: '0.55rem' }}>
                  <Loader2 size={16} className="spin" style={{ color: 'var(--accent)' }} />
                  <span>{activeChatJob.progress || 'T3 Code tenker og sjekker kjøleskapet ditt...'}</span>
                </div>
              </div>
            )}

            {!activeChatJob && latestFailedChatJob && (
              <div className="chat-bubble-wrap assistant">
                <div
                  className="chat-bubble assistant"
                  style={{ borderColor: 'var(--danger)', background: 'var(--danger-soft)', color: 'var(--danger)' }}
                >
                  Siste forespørsel feilet: {latestFailedChatJob.error || 'Ukjent feil'}
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <form onSubmit={handleFormSubmit} className="chat-composer card">
        {images.length > 0 && (
          <div className="preview-grid" style={{ marginTop: 0, marginBottom: '0.6rem' }}>
            {images.map((src, i) => (
              <div key={i} className="preview-thumb" style={{ width: 68, height: 68 }}>
                <img src={src} alt="Vedlegg" />
                <button
                  type="button"
                  onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label="Fjern bilde"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="row" style={{ alignItems: 'flex-end' }}>
          <button
            type="button"
            className="icon-btn"
            title="Legg ved bilde"
            onClick={() => fileRef.current?.click()}
            disabled={!hasAiAccess}
          >
            <Camera size={18} />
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
            className="textarea"
            rows={2}
            style={{ flex: 1, minHeight: 44, maxHeight: 130 }}
            placeholder="Spør om middag, be om oppskrift, eller si f.eks. «Jeg lagde pannekaker, fjern det jeg brukte fra kjøleskapet»..."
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
            disabled={sending || Boolean(activeChatJob) || !hasAiAccess || (!input.trim() && images.length === 0)}
          >
            <Send size={16} /> Send
          </button>
        </div>
      </form>
    </div>
  );
}
