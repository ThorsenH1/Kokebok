import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  ScanLine,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { createAiScanJob, deleteAiJob } from '../lib/firestore';
import { compressImageToBudget, getTotalImageBytes, MAX_RECIPE_IMAGE_BYTES } from '../lib/images';
import type { AiJob, AppRoute } from '../types';

interface AiScannerViewProps {
  initialBookId?: string;
  onNavigate: (route: AppRoute) => void;
}

export function AiScannerView({ initialBookId = '', onNavigate }: AiScannerViewProps) {
  const { user } = useAuth();
  const { books, aiStatus, aiAgentOnline, aiConfig, aiJobs, hasAiAccess, notify } = useData();

  const [images, setImages] = useState<string[]>([]);
  const [rawText, setRawText] = useState('');
  const [bookId, setBookId] = useState(initialBookId);
  const [hint, setHint] = useState('');
  const [mode, setMode] = useState<'auto_save' | 'preview'>('auto_save');
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    let current = [...images];
    let added = 0;

    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith('image/')) continue;
      const remaining = MAX_RECIPE_IMAGE_BYTES - getTotalImageBytes(current);
      if (remaining < 45_000) {
        notify('Maks bildeplass per skann er nådd (ca. 850 KB). Send inn disse bildene først.', 'warning');
        break;
      }
      try {
        const compressed = await compressImageToBudget(file, remaining);
        if (compressed) {
          current = [...current, compressed];
          added++;
        }
      } catch {
        notify(`Kunne ikke lese "${file.name}"`, 'error');
      }
    }

    if (added > 0) {
      setImages(current);
      notify(`${added} oppskriftsbilde${added > 1 ? 'r' : ''} klar for AI`, 'success');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    if (images.length === 0 && !rawText.trim()) {
      notify('Legg til minst ett bilde eller lim inn oppskriftstekst', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      await createAiScanJob({
        uid: user.uid,
        userEmail: user.email,
        mode,
        bookId: bookId || null,
        hint,
        images,
        rawText,
      });
      setImages([]);
      setRawText('');
      setHint('');
      notify(
        aiAgentOnline
          ? 'Sendt til lokal T3 Code AI-agent! Følg fremdriften nedenfor.'
          : 'Lagt i kø — T3 Code behandler oppskriften så snart PC-en starter.',
        'success'
      );
    } catch {
      notify('Kunne ikke opprette AI-skanning. Sjekk at du har AI-tilgang i innstillinger.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openPreviewInEditor = (job: AiJob) => {
    if (!job.result) return;
    onNavigate({
      view: 'recipe-editor',
      prefill: {
        ...job.result,
        bookId: job.bookId,
        images: job.images,
        aiGenerated: true,
      },
    });
  };

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>AI Oppskrifts-skanner</h1>
          <p className="page-subtitle">
            Last opp bilder av håndskrevne kort, kokeboksider eller lim inn tekst — din lokale T3 Code-agent legger oppskriften rett inn.
          </p>
        </div>

        <div className="ai-status-pill light">
          <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
          {aiAgentOnline
            ? `T3 Code tilkoblet${aiStatus?.activeModel ? ` (${aiStatus.activeModel})` : ''}`
            : 'T3 Code frakoblet — oppgaver legges i kø'}
        </div>
      </header>

      {/* Access notice if user is not approved yet */}
      {!hasAiAccess && (
        <div className="card card-pad" style={{ borderColor: 'var(--warm)', background: 'var(--warm-soft)' }}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <ShieldAlert size={20} style={{ color: 'var(--warm)', flexShrink: 0, marginTop: 2 }} />
            <div className="stack-sm" style={{ flex: 1 }}>
              <strong>
                {!aiConfig
                  ? 'AI-agenten må aktiveres én gang'
                  : 'Kontoen din er ikke godkjent for lokal AI-skanner ennå'}
              </strong>
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                {!aiConfig
                  ? 'Hvis du er eieren av den lokale T3 Code-maskinen, gå til Innstillinger → AI-tilgang for å aktivere deg som eier.'
                  : 'Be eieren av Kokebok om å legge til e-postadressen din under Innstillinger → AI-tilgang.'}
              </p>
              {!aiConfig && (
                <div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onNavigate({ view: 'settings' })}
                  >
                    Gå til Innstillinger
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Upload & Scan Form */}
      <form onSubmit={handleSubmit} className="card card-pad stack">
        <div
          className={`dropzone ${dragActive ? 'drag-active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
        >
          <ScanLine size={34} style={{ color: 'var(--accent)', margin: '0 auto 0.65rem' }} />
          <h3 style={{ fontSize: '1.15rem', marginBottom: '0.35rem' }}>
            Slipp oppskriftsbilder her, eller ta bilde
          </h3>
          <p className="field-hint" style={{ marginBottom: '1.1rem' }}>
            Du kan laste opp flere sider av samme oppskrift (f.eks. forside og bakside av et gammelt oppskriftskort).
          </p>

          <div className="row" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera size={16} /> Ta bilde
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} /> Velg bilder
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {images.length > 0 && (
            <div className="preview-grid" style={{ justifyContent: 'center' }}>
              {images.map((src, i) => (
                <div key={i} className="preview-thumb">
                  <img src={src} alt={`Side ${i + 1}`} />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                    aria-label="Fjern bilde"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="ai-raw-text">
            <FileText size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Eller lim inn rå oppskriftstekst (valgfritt)
          </label>
          <textarea
            id="ai-raw-text"
            className="textarea"
            rows={4}
            placeholder="Lim inn ustrukturert tekst fra SMS, e-post eller nettside, så rydder T3 Code opp ingredienser og steg..."
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="ai-book">Legg inn i kokebok (valgfritt)</label>
            <select
              id="ai-book"
              className="select"
              value={bookId}
              onChange={(e) => setBookId(e.target.value)}
            >
              <option value="">Ingen bestemt bok</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="ai-hint">Ekstra hint til AI (valgfritt)</label>
            <input
              id="ai-hint"
              className="input"
              placeholder="F.eks. Fra mormor Astrid, 1978"
              value={hint}
              onChange={(e) => setHint(e.target.value)}
            />
          </div>
        </div>

        <div className="row-between" style={{ paddingTop: '0.35rem' }}>
          <div className="tabs" role="radiogroup" aria-label="Lagringsmodus">
            <button
              type="button"
              className={`tab-btn ${mode === 'auto_save' ? 'active' : ''}`}
              onClick={() => setMode('auto_save')}
            >
              Legg rett inn i kokeboka
            </button>
            <button
              type="button"
              className={`tab-btn ${mode === 'preview' ? 'active' : ''}`}
              onClick={() => setMode('preview')}
            >
              Forhåndsvis først
            </button>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !hasAiAccess || (images.length === 0 && !rawText.trim())}
          >
            <Sparkles size={16} />
            {submitting ? 'Sender...' : 'Start AI-skanning'}
          </button>
        </div>
      </form>

      {/* Live Scan Queue & History */}
      <section>
        <div className="section-bar" style={{ marginTop: '0.5rem' }}>
          <h2>Dine AI-skanninger</h2>
          <span className="field-hint">Oppdateres automatisk i sanntid</span>
        </div>

        {aiJobs.length === 0 ? (
          <div className="card card-pad">
            <p className="field-hint" style={{ margin: 0 }}>
              Ingen skanninger ennå. Last opp et bilde over for å teste din lokale T3 Code-agent.
            </p>
          </div>
        ) : (
          <div className="stack-sm">
            {aiJobs.map((job) => (
              <div key={job.id} className="card card-pad row-between">
                <div className="row" style={{ flex: 1, minWidth: 220 }}>
                  {job.images[0] && (
                    <img
                      src={job.images[0]}
                      alt="Skannet side"
                      style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }}
                    />
                  )}
                  <div className="stack-sm" style={{ gap: '0.2rem' }}>
                    <div className="row" style={{ gap: '0.45rem' }}>
                      {job.status === 'pending' && <Clock size={16} style={{ color: 'var(--warm)' }} />}
                      {job.status === 'processing' && <Loader2 size={16} className="spin" style={{ color: 'var(--accent)' }} />}
                      {job.status === 'completed' && <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />}
                      {job.status === 'failed' && <ShieldAlert size={16} style={{ color: 'var(--danger)' }} />}
                      <strong>
                        {job.result?.name ||
                          (job.status === 'pending'
                            ? 'Venter i kø...'
                            : job.status === 'processing'
                              ? 'T3 Code leser oppskriften...'
                              : 'AI-skanning feilet')}
                      </strong>
                    </div>
                    <span className="field-hint">
                      {job.status === 'failed'
                        ? job.error || 'Ukjent feil under tolkning'
                        : job.status === 'completed'
                          ? `${job.mode === 'auto_save' ? 'Lagret automatisk i kokeboka' : 'Klar til gjennomgang'}${job.modelUsed ? ` • ${job.modelUsed}` : ''}`
                          : job.progress || 'Behandles...'}
                    </span>
                  </div>
                </div>

                <div className="row">
                  {job.status === 'completed' && job.recipeId && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onNavigate({ view: 'recipe-detail', recipeId: job.recipeId! })}
                    >
                      Åpne oppskrift <ArrowRight size={14} />
                    </button>
                  )}
                  {job.status === 'completed' && !job.recipeId && job.result && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => openPreviewInEditor(job)}
                    >
                      Åpne i editor <ArrowRight size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    title="Fjern fra listen"
                    onClick={() => deleteAiJob(job.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
