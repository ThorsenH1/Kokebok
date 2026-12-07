import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Lock, LogOut, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { createFullBackup, downloadTextFile, parseFullBackup } from '../lib/backup';
import {
  deleteCategory,
  saveAiConfig,
  saveCategory,
  saveCookbook,
  savePantryItem,
  saveRecipe,
} from '../lib/firestore';
import {
  CHEAP_MODELS_CATALOG,
  DEFAULT_CHEAP_MODEL_QUEUE,
  type AppRoute,
  type CheapModelEntry,
  type PantryCategory,
} from '../types';

interface SettingsViewProps {
  onNavigate?: (route: AppRoute) => void;
}

export function SettingsView({ onNavigate }: SettingsViewProps) {
  const { user, logout } = useAuth();
  const {
    recipes,
    books,
    categories,
    pantryItems,
    settings,
    aiConfig,
    aiAgentOnline,
    isAiOwner,
    updateSettings,
    notify,
  } = useData();

  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('🍳');
  const [newAllowedEmail, setNewAllowedEmail] = useState('');
  const [dailyLimitInput, setDailyLimitInput] = useState(String(aiConfig?.dailyLimit ?? 15));
  const importRef = useRef<HTMLInputElement>(null);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newCatName.trim()) return;
    const id = newCatName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `cat-${Date.now()}`;
    await saveCategory(user.uid, { id, name: newCatName.trim(), icon: newCatIcon.trim() || '📝' });
    setNewCatName('');
    notify('Kategori lagt til', 'success');
  };

  const handleClaimAiOwner = async () => {
    if (!user?.email) return;
    await saveAiConfig({
      ownerUid: user.uid,
      ownerEmail: user.email.toLowerCase(),
      allowedEmails: [],
      dailyLimit: 15,
    });
    notify('Du er nå registrert som eier av den lokale T3 Code AI-agenten', 'success');
  };

  const handleAddAllowedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiConfig || !newAllowedEmail.trim()) return;
    const clean = newAllowedEmail.trim().toLowerCase();
    await saveAiConfig({
      ...aiConfig,
      allowedEmails: [...(aiConfig.allowedEmails || []), clean],
    });
    setNewAllowedEmail('');
    notify(`Ga ${clean} tilgang til AI-skanneren`, 'success');
  };

  const handleRemoveAllowedEmail = async (email: string) => {
    if (!aiConfig) return;
    await saveAiConfig({
      ...aiConfig,
      allowedEmails: (aiConfig.allowedEmails || []).filter((e) => e !== email),
    });
    notify(`Fjernet AI-tilgang for ${email}`, 'info');
  };

  const handleSaveDailyLimit = async () => {
    if (!aiConfig) return;
    const parsed = parseInt(dailyLimitInput, 10) || 15;
    await saveAiConfig({ ...aiConfig, dailyLimit: parsed });
    notify('Daglig grense oppdatert', 'success');
  };

  const currentModelQueue: CheapModelEntry[] = (() => {
    const saved = aiConfig?.modelQueue;
    if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_CHEAP_MODEL_QUEUE;
    const map = new Map(saved.map((m) => [m.id, m]));
    const ordered = saved.filter((m) => CHEAP_MODELS_CATALOG.some((c) => c.id === m.id));
    for (const def of DEFAULT_CHEAP_MODEL_QUEUE) {
      if (!map.has(def.id)) ordered.push(def);
    }
    return ordered;
  })();

  const persistModelQueue = async (nextQueue: CheapModelEntry[]) => {
    if (!aiConfig) return;
    if (!nextQueue.some((m) => m.enabled)) {
      notify('Minst én billigmodell må være aktivert', 'warning');
      return;
    }
    await saveAiConfig({ ...aiConfig, modelQueue: nextQueue });
    notify('Modellrekkefølge lagret for T3 Code', 'success');
  };

  const moveModel = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= currentModelQueue.length) return;
    const copy = [...currentModelQueue];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    persistModelQueue(copy);
  };

  const toggleModelEnabled = (id: CheapModelEntry['id']) => {
    const next = currentModelQueue.map((m) =>
      m.id === id ? { ...m, enabled: !m.enabled } : m
    );
    persistModelQueue(next);
  };

  const updateModelEffort = (id: CheapModelEntry['id'], effort: 'low' | 'medium') => {
    const next = currentModelQueue.map((m) => (m.id === id ? { ...m, effort } : m));
    persistModelQueue(next);
  };

  const handleExportAll = () => {
    const payload = createFullBackup({ categories, recipes, books, pantryItems });
    const date = new Date().toISOString().slice(0, 10);
    downloadTextFile(`familiens-kokebok-backup-${date}.json`, JSON.stringify(payload, null, 2));
    notify('Komplett sikkerhetskopi lastet ned', 'success');
  };

  const handleImportAll = async (file: File | undefined) => {
    if (!file || !user) return;
    try {
      const text = await file.text();
      const data = parseFullBackup(text);

      for (const cat of data.categories) {
        if (cat.id && cat.name) await saveCategory(user.uid, cat);
      }
      for (const b of data.books) {
        if (b.name) {
          await saveCookbook(
            user.uid,
            {
              name: b.name,
              description: b.description || '',
              owner: b.owner || '',
              year: b.year || '',
              coverImage: b.coverImage || null,
            },
            b.id
          );
        }
      }
      for (const r of data.recipes) {
        if (r.name) {
          await saveRecipe(
            user.uid,
            {
              name: r.name,
              category: r.category || '',
              bookId: r.bookId || null,
              source: r.source || '',
              ingredients: typeof r.ingredients === 'string' ? r.ingredients : '',
              instructions: r.instructions || '',
              servings: r.servings || '',
              prepTime: r.prepTime || '',
              notes: r.notes || '',
              tags: Array.isArray(r.tags) ? r.tags : [],
              images: Array.isArray(r.images) ? r.images : [],
            },
            r.id
          );
        }
      }
      for (const p of data.pantryItems) {
        if (p.name) {
          await savePantryItem(
            user.uid,
            {
              name: p.name,
              quantity: p.quantity || 1,
              unit: p.unit || 'stk',
              category: (p.category || 'annet') as PantryCategory,
              expiryDate: p.expiryDate,
            },
            p.id
          );
        }
      }

      notify(
        `Importerte ${data.recipes.length} oppskrifter og ${data.books.length} kokebøker`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Kunne ikke importere backup', 'error');
    }
  };

  return (
    <div className="stack" style={{ maxWidth: 740 }}>
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Innstillinger</h1>
          <p className="page-subtitle">Tilpass utseende, kategorier, lokal AI-tilgang og sikkerhetskopi</p>
        </div>
      </header>

      {/* Account */}
      <section className="card card-pad stack">
        <h2 style={{ fontSize: '1.15rem' }}>Konto</h2>
        <div className="row-between">
          <div className="row">
            {user?.photoURL && (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Bruker'}
                style={{ width: 46, height: 46, borderRadius: '50%' }}
              />
            )}
            <div>
              <strong>{user?.displayName || 'Bruker'}</strong>
              <div className="field-hint">{user?.email}</div>
            </div>
          </div>
          <button type="button" className="btn btn-danger btn-sm" onClick={logout}>
            <LogOut size={15} /> Logg ut
          </button>
        </div>
      </section>

      {/* Appearance */}
      <section className="card card-pad stack">
        <h2 style={{ fontSize: '1.15rem' }}>Utseende</h2>
        <div className="row-between">
          <div>
            <strong>Mørk modus</strong>
            <div className="field-hint">Behagelig mørkt tema på kvelden</div>
          </div>
          <input
            type="checkbox"
            checked={settings.darkMode}
            onChange={(e) => updateSettings({ darkMode: e.target.checked })}
            style={{ width: 20, height: 20 }}
          />
        </div>

        <div className="row-between">
          <div>
            <strong>Skriftstørrelse</strong>
            <div className="field-hint">Større skrift gjør oppskrifter lettere å lese på kjøkkenbenken</div>
          </div>
          <select
            className="select"
            style={{ width: 140 }}
            value={settings.fontSize}
            onChange={(e) =>
              updateSettings({ fontSize: e.target.value as 'small' | 'normal' | 'large' })
            }
          >
            <option value="small">Liten</option>
            <option value="normal">Normal</option>
            <option value="large">Stor</option>
          </select>
        </div>

        <div className="row-between">
          <div>
            <strong>Synlig for venner via e-post</strong>
            <div className="field-hint">Lar familie og venner finne deg for å dele oppskrifter</div>
          </div>
          <input
            type="checkbox"
            checked={settings.profilePublic}
            onChange={(e) => updateSettings({ profilePublic: e.target.checked })}
            style={{ width: 20, height: 20 }}
          />
        </div>
      </section>

      {/* Local T3 Code AI Agent Access Control */}
      <section className="card card-pad stack">
        <div className="row-between">
          <div className="row">
            <ShieldCheck size={20} style={{ color: 'var(--accent)' }} />
            <h2 style={{ fontSize: '1.15rem' }}>Lokal T3 Code AI-agent</h2>
          </div>
          <span className="ai-status-pill light" style={{ marginBottom: 0 }}>
            <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
            {aiAgentOnline ? 'Tilkoblet' : 'Frakoblet'}
          </span>
        </div>

        {!aiConfig ? (
          <div className="stack-sm">
            <p className="field-hint">
              Ingen AI-eier er registrert ennå. Klikk knappen under hvis dette er din egen konto som kjører T3 Code på PC-en.
            </p>
            <div>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleClaimAiOwner}>
                Aktiver meg som AI-eier
              </button>
            </div>
          </div>
        ) : isAiOwner ? (
          <div className="stack">
            {onNavigate && (
              <div className="row-between" style={{ padding: '0.75rem 0.9rem', borderRadius: 'var(--radius-sm)', background: 'var(--accent-soft)' }}>
                <div>
                  <strong style={{ color: 'var(--accent)' }}>Admin-dashboard for AI-tilgang & forbruk</strong>
                  <div className="field-hint">Se live usage per bruker, blokkerte forsøk, pause/fjerne brukere og styre modellkøen.</div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onNavigate({ view: 'admin' })}
                >
                  Åpne Admin
                </button>
              </div>
            )}
            <p className="field-hint" style={{ margin: 0 }}>
              Du eier den lokale T3 Code-broen. Legg til e-postadresser for familie og venner som skal få bruke AI-oppskriftsskanneren:
            </p>

            <form onSubmit={handleAddAllowedEmail} className="row">
              <input
                type="email"
                className="input"
                style={{ flex: 1 }}
                placeholder="familie@eksempel.no"
                value={newAllowedEmail}
                onChange={(e) => setNewAllowedEmail(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={15} /> Gi tilgang
              </button>
            </form>

            {(aiConfig.allowedEmails || []).length > 0 && (
              <div className="card">
                {aiConfig.allowedEmails.map((email) => (
                  <div key={email} className="shopping-row">
                    <span style={{ flex: 1 }}>{email}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleRemoveAllowedEmail(email)}
                      aria-label={`Fjern ${email}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="row-between">
              <div>
                <strong>Daglig skannegrense per gjest</strong>
                <div className="field-hint">Beskytter kvote og kapasitet på din PC (gjelder ikke deg selv)</div>
              </div>
              <div className="row">
                <input
                  type="number"
                  min="1"
                  max="200"
                  className="input tabular"
                  style={{ width: 82 }}
                  value={dailyLimitInput}
                  onChange={(e) => setDailyLimitInput(e.target.value)}
                />
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleSaveDailyLimit}>
                  Lagre
                </button>
              </div>
            </div>

            {/* Cheap-only Model Queue Control */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem' }} className="stack-sm">
              <div className="row-between">
                <div>
                  <strong>Modellrekkefølge & kvote-rotasjon (kun rimelige modeller)</strong>
                  <div className="field-hint">
                    T3 Code bruker første aktive modell med ledig kvote, og hopper automatisk til neste leverandør ved kvote-/rate-grense.
                  </div>
                </div>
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
                        onChange={() => toggleModelEnabled(entry.id)}
                        aria-label={`Aktiver ${meta.label}`}
                      />
                      <div style={{ flex: 1, opacity: entry.enabled ? 1 : 0.55 }}>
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
                          onChange={(e) =>
                            updateModelEffort(entry.id, e.target.value as 'low' | 'medium')
                          }
                          disabled={!entry.enabled}
                          aria-label={`Innsats for ${meta.label}`}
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

              <div
                className="row"
                style={{
                  padding: '0.7rem 0.9rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                  fontSize: '0.82rem',
                  color: 'var(--ink-secondary)',
                  alignItems: 'flex-start',
                }}
              >
                <Lock size={15} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Sikkerhets- og misbruksvern er låst på:</strong> Dyre modeller (Opus, Sonnet, Astra, Sol, Neon, Carbon) og høy resonnering er blokkert i kode. Alle forespørsler sjekkes mot prompt-injeksjon, koding/systemkommandoer og lengdegrense før T3 Code kalles — AI-en svarer kun på mat, oppskrifter, kjøleskap og handleliste.
                </span>
              </div>
            </div>
          </div>
        ) : (
          <p className="field-hint" style={{ margin: 0 }}>
            AI-agenten administreres av {aiConfig.ownerEmail}. Be eieren legge deg til dersom du ønsker tilgang til AI-skanneren.
          </p>
        )}
      </section>

      {/* Categories */}
      <section className="card card-pad stack">
        <h2 style={{ fontSize: '1.15rem' }}>Kategorier</h2>
        <form onSubmit={handleAddCategory} className="row">
          <input
            className="input"
            style={{ width: 64, textAlign: 'center' }}
            value={newCatIcon}
            onChange={(e) => setNewCatIcon(e.target.value)}
            aria-label="Ikon"
          />
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="Ny kategori (f.eks. Grillmat)..."
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary btn-sm">
            <Plus size={15} /> Legg til
          </button>
        </form>

        <div className="chip-row">
          {categories.map((cat) => (
            <span key={cat.id} className="chip">
              <span>{cat.icon}</span>
              <span>{cat.name}</span>
              <button
                type="button"
                onClick={() => user && deleteCategory(user.uid, cat.id)}
                style={{ border: 'none', background: 'transparent', padding: 0, display: 'inline-flex', color: 'var(--ink-muted)' }}
                title={`Slett ${cat.name}`}
              >
                <Trash2 size={13} />
              </button>
            </span>
          ))}
        </div>
      </section>

      {/* Data & Backup */}
      <section className="card card-pad stack">
        <h2 style={{ fontSize: '1.15rem' }}>Data og sikkerhetskopi</h2>
        <p className="field-hint" style={{ margin: 0 }}>
          Eksporter alle oppskrifter, kokebøker, kategorier og matkammer som JSON-fil. Importering støtter både nye og eldre sikkerhetskopier.
        </p>
        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={handleExportAll}>
            <Download size={16} /> Eksporter alt (JSON)
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => importRef.current?.click()}>
            <Upload size={16} /> Importer sikkerhetskopi
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json"
            hidden
            onChange={(e) => {
              handleImportAll(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        <p className="field-hint" style={{ marginTop: '0.25rem' }}>
          Familiens Kokebok v6.0.0 • Lagret sikkert i Firebase
        </p>
      </section>
    </div>
  );
}
