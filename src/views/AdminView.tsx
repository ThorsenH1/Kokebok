import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { saveAiConfig } from '../lib/firestore';
import { timestampToMs } from '../lib/dates';
import {
  ADMIN_EMAIL,
  CHEAP_MODELS_CATALOG,
  DEFAULT_CHEAP_MODEL_QUEUE,
  type CheapModelEntry,
} from '../types';

export function AdminView() {
  const { user } = useAuth();
  const { aiConfig, aiUsage, aiAgentOnline, aiStatus, isAiOwner, notify } = useData();

  const [newEmail, setNewEmail] = useState('');
  const [dailyLimitInput, setDailyLimitInput] = useState(String(aiConfig?.dailyLimit ?? 15));

  const todayStr = new Date().toISOString().slice(0, 10);

  const ensureConfigBase = () => ({
    ownerUid: aiConfig?.ownerUid || user?.uid || '',
    ownerEmail: (aiConfig?.ownerEmail || user?.email || ADMIN_EMAIL).toLowerCase(),
    allowedEmails: aiConfig?.allowedEmails || [],
    pausedEmails: aiConfig?.pausedEmails || [],
    dailyLimit: aiConfig?.dailyLimit || 15,
    modelQueue: aiConfig?.modelQueue || DEFAULT_CHEAP_MODEL_QUEUE,
  });

  const currentModelQueue: CheapModelEntry[] = useMemo(() => {
    const saved = aiConfig?.modelQueue;
    if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_CHEAP_MODEL_QUEUE;
    const map = new Map(saved.map((m) => [m.id, m]));
    const ordered = saved.filter((m) => CHEAP_MODELS_CATALOG.some((c) => c.id === m.id));
    for (const def of DEFAULT_CHEAP_MODEL_QUEUE) {
      if (!map.has(def.id)) ordered.push(def);
    }
    return ordered;
  }, [aiConfig?.modelQueue]);

  // Combine allowedEmails + usage records so admin sees everyone in one clean table
  const managedUsers = useMemo(() => {
    const allowed = new Set((aiConfig?.allowedEmails || []).map((e) => e.toLowerCase()));
    const paused = new Set((aiConfig?.pausedEmails || []).map((e) => e.toLowerCase()));
    const usageByEmail = new Map(aiUsage.map((u) => [u.email.toLowerCase(), u]));
    const allEmails = Array.from(
      new Set([
        ADMIN_EMAIL,
        ...(aiConfig?.allowedEmails || []).map((e) => e.toLowerCase()),
        ...aiUsage.map((u) => u.email.toLowerCase()),
      ])
    ).filter(Boolean);

    return allEmails.map((email) => {
      const usage = usageByEmail.get(email);
      const isAdminRow = email === ADMIN_EMAIL || email === aiConfig?.ownerEmail?.toLowerCase();
      const todayCount = usage && usage.todayDate === todayStr ? usage.todayCount : 0;
      const lastUsedMs = timestampToMs(usage?.lastUsedAt);
      return {
        email,
        isAdminRow,
        isAllowed: isAdminRow || allowed.has(email),
        isPaused: !isAdminRow && paused.has(email),
        todayCount,
        totalCount: usage?.totalCount || 0,
        blockedCount: usage?.blockedCount || 0,
        lastModelUsed: usage?.lastModelUsed || '—',
        lastUsedLabel: lastUsedMs
          ? new Date(lastUsedMs).toLocaleString('nb-NO', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Aldri',
      };
    });
  }, [aiConfig, aiUsage, todayStr]);

  if (!isAiOwner) {
    return (
      <div className="empty-state">
        <Lock size={34} style={{ color: 'var(--danger)' }} />
        <h3>Kun for administrator</h3>
        <p>Denne siden er forbeholdt {ADMIN_EMAIL}.</p>
      </div>
    );
  }

  const totalToday = managedUsers.reduce((sum, u) => sum + u.todayCount, 0);
  const totalAllTime = managedUsers.reduce((sum, u) => sum + u.totalCount, 0);
  const totalBlocked = managedUsers.reduce((sum, u) => sum + u.blockedCount, 0);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newEmail.trim().toLowerCase();
    if (!clean) return;
    const base = ensureConfigBase();
    await saveAiConfig({
      ...base,
      allowedEmails: [...base.allowedEmails, clean],
      pausedEmails: base.pausedEmails.filter((e) => e !== clean),
    });
    setNewEmail('');
    notify(`Ga ${clean} tilgang til AI`, 'success');
  };

  const handleTogglePause = async (email: string, currentlyPaused: boolean) => {
    const base = ensureConfigBase();
    const nextPaused = currentlyPaused
      ? base.pausedEmails.filter((e) => e !== email)
      : [...base.pausedEmails, email];
    await saveAiConfig({ ...base, pausedEmails: nextPaused });
    notify(
      currentlyPaused ? `Gjenopptok AI-tilgang for ${email}` : `Pauset AI-tilgang for ${email}`,
      currentlyPaused ? 'success' : 'warning'
    );
  };

  const handleRemoveUser = async (email: string) => {
    const base = ensureConfigBase();
    await saveAiConfig({
      ...base,
      allowedEmails: base.allowedEmails.filter((e) => e !== email),
      pausedEmails: base.pausedEmails.filter((e) => e !== email),
    });
    notify(`Fjernet AI-tilgang for ${email}`, 'info');
  };

  const handleSaveLimit = async () => {
    const base = ensureConfigBase();
    const val = parseInt(dailyLimitInput, 10) || 15;
    await saveAiConfig({ ...base, dailyLimit: val });
    notify(`Daglig kvote per gjest satt til ${val}`, 'success');
  };

  const persistModelQueue = async (nextQueue: CheapModelEntry[]) => {
    if (!nextQueue.some((m) => m.enabled)) {
      notify('Minst én billigmodell må være aktiv', 'warning');
      return;
    }
    const base = ensureConfigBase();
    await saveAiConfig({ ...base, modelQueue: nextQueue });
    notify('Modellrekkefølge oppdatert for T3 Code', 'success');
  };

  const moveModel = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= currentModelQueue.length) return;
    const copy = [...currentModelQueue];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    persistModelQueue(copy);
  };

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Admin — AI-tilgang & Forbruk</h1>
          <p className="page-subtitle">
            Innlogget som administrator ({user?.email}). Styr hvem som har AI-tilgang, sjekk forbruk og stopp misbruk umiddelbart.
          </p>
        </div>

        <div className="ai-status-pill light" style={{ marginBottom: 0 }}>
          <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
          {aiAgentOnline
            ? `Lokal T3-bro online${aiStatus?.activeModel ? ` • ${aiStatus.activeModel}` : ''}`
            : 'Lokal T3-bro frakoblet'}
        </div>
      </header>

      {/* Admin KPI Strip */}
      <div className="stats-strip">
        <div className="stat-tile">
          <div className="stat-icon-well pine"><Users size={18} /></div>
          <div className="stat-tile-value tabular">{managedUsers.filter((u) => u.isAllowed && !u.isPaused).length}</div>
          <div className="stat-tile-label">Aktive AI-brukere</div>
        </div>
        <div className="stat-tile">
          <div className="stat-icon-well amber"><Activity size={18} /></div>
          <div className="stat-tile-value tabular">{totalToday}</div>
          <div className="stat-tile-label">AI-kall i dag</div>
        </div>
        <div className="stat-tile">
          <div className="stat-icon-well slate"><ShieldCheck size={18} /></div>
          <div className="stat-tile-value tabular">{totalAllTime}</div>
          <div className="stat-tile-label">Totalt antall AI-kall</div>
        </div>
        <div className="stat-tile">
          <div className="stat-icon-well danger"><AlertTriangle size={18} /></div>
          <div className="stat-tile-value tabular">{totalBlocked}</div>
          <div className="stat-tile-label">Blokkerte misbruksforsøk</div>
        </div>
      </div>

      {/* Add User + Daily Limit */}
      <section className="card card-pad stack">
        <div className="row-between">
          <h2 style={{ fontSize: '1.15rem' }}>Brukere med AI-tilgang & forbruk</h2>
          <div className="row">
            <label htmlFor="adm-limit" className="field-hint">Maks per gjest/dag:</label>
            <input
              id="adm-limit"
              type="number"
              min="1"
              max="200"
              className="input tabular"
              style={{ width: 76, padding: '0.35rem 0.55rem' }}
              value={dailyLimitInput}
              onChange={(e) => setDailyLimitInput(e.target.value)}
            />
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleSaveLimit}>
              Lagre
            </button>
          </div>
        </div>

        <form onSubmit={handleAddUser} className="row">
          <input
            type="email"
            className="input"
            style={{ flex: 1 }}
            placeholder="Legg til e-post som skal få AI-tilgang (f.eks. familie@gmail.com)..."
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm">
            <Plus size={15} /> Gi tilgang
          </button>
        </form>

        <div className="card">
          {managedUsers.map((u) => (
            <div key={u.email} className="shopping-row" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
              <div style={{ flex: 1, minWidth: 210 }}>
                <div className="row" style={{ gap: '0.45rem' }}>
                  <strong>{u.email}</strong>
                  {u.isAdminRow ? (
                    <span className="tag ai">Admin</span>
                  ) : u.isPaused ? (
                    <span className="pantry-badge expired">Pauset</span>
                  ) : u.isAllowed ? (
                    <span className="pantry-badge ok" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
                      Aktiv
                    </span>
                  ) : (
                    <span className="tag">Ingen tilgang</span>
                  )}
                  {u.blockedCount > 0 && (
                    <span className="pantry-badge expired">
                      {u.blockedCount} blokkert
                    </span>
                  )}
                </div>
                <div className="field-hint tabular" style={{ marginTop: '0.2rem' }}>
                  I dag: <strong>{u.todayCount}</strong>
                  {!u.isAdminRow && ` / ${aiConfig?.dailyLimit ?? 15}`} • Totalt: <strong>{u.totalCount}</strong> • Sist: {u.lastUsedLabel} • Modell: {u.lastModelUsed}
                </div>
              </div>

              {!u.isAdminRow && (
                <div className="row" style={{ gap: '0.4rem' }}>
                  {u.isAllowed && (
                    <button
                      type="button"
                      className={`btn btn-sm ${u.isPaused ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => handleTogglePause(u.email, u.isPaused)}
                    >
                      {u.isPaused ? (
                        <>
                          <PlayCircle size={14} /> Gjenoppta
                        </>
                      ) : (
                        <>
                          <PauseCircle size={14} /> Pause
                        </>
                      )}
                    </button>
                  )}
                  {u.isAllowed && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleRemoveUser(u.email)}
                    >
                      <Trash2 size={14} /> Fjern
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Cheap Model Rotation Order */}
      <section className="card card-pad stack">
        <div>
          <h2 style={{ fontSize: '1.15rem' }}>Modellrekkefølge i T3 Code (kun billigste modeller)</h2>
          <p className="field-hint" style={{ marginTop: '0.25rem' }}>
            T3 Code starter øverst og hopper automatisk til neste leverandør ved tom kvote. Dyre modeller (Opus, Sonnet, Astra, Sol, Neon, Carbon) er permanent sperret i kode.
          </p>
        </div>

        <div className="card">
          {currentModelQueue.map((entry, idx) => {
            const meta = CHEAP_MODELS_CATALOG.find((c) => c.id === entry.id);
            if (!meta) return null;
            return (
              <div key={entry.id} className="shopping-row">
                <input
                  type="checkbox"
                  checked={entry.enabled}
                  onChange={() =>
                    persistModelQueue(
                      currentModelQueue.map((m) =>
                        m.id === entry.id ? { ...m, enabled: !m.enabled } : m
                      )
                    )
                  }
                />
                <div style={{ flex: 1, opacity: entry.enabled ? 1 : 0.5 }}>
                  <div style={{ fontWeight: 600 }}>
                    {idx + 1}. {meta.label}
                  </div>
                  <div className="field-hint">{meta.provider}</div>
                </div>
                {meta.hasEffort && (
                  <select
                    className="select"
                    style={{ width: 112, padding: '0.35rem 0.55rem', fontSize: '0.84rem' }}
                    value={entry.effort}
                    disabled={!entry.enabled}
                    onChange={(e) =>
                      persistModelQueue(
                        currentModelQueue.map((m) =>
                          m.id === entry.id
                            ? { ...m, effort: e.target.value as 'low' | 'medium' }
                            : m
                        )
                      )
                    }
                  >
                    <option value="low">Lav</option>
                    <option value="medium">Medium</option>
                  </select>
                )}
                <div className="row" style={{ gap: '0.25rem' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 32, height: 32 }}
                    disabled={idx === 0}
                    onClick={() => moveModel(idx, -1)}
                    title="Flytt opp"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 32, height: 32 }}
                    disabled={idx === currentModelQueue.length - 1}
                    onClick={() => moveModel(idx, 1)}
                    title="Flytt ned"
                  >
                    <ArrowDown size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="row" style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
          <Lock size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span>
            Anti-misbruk er aktivt: prompt-injeksjon, koding/skript og systemkommandoer blokkeres før AI kalles og logges i «blokkert»-telleren over.
          </span>
        </div>
      </section>
    </div>
  );
}
