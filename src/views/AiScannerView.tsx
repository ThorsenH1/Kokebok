import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Refrigerator,
  ScanLine,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { getWeekDays } from '../lib/dates';
import { createAiScanJob, createFridgeScanJob, deleteAiJob } from '../lib/firestore';
import {
  compressImageToBudget,
  formatFirestoreActionError,
  getTotalImageBytes,
  MAX_AI_JOB_IMAGE_BYTES,
  MAX_SINGLE_AI_IMAGE_BYTES,
} from '../lib/images';
import type { AiJob, AiJobType, AppRoute } from '../types';

interface AiScannerViewProps {
  initialBookId?: string;
  initialTab?: AiJobType;
  onNavigate: (route: AppRoute) => void;
}

export function AiScannerView({
  initialBookId = '',
  initialTab = 'recipe',
  onNavigate,
}: AiScannerViewProps) {
  const { user } = useAuth();
  const {
    recipes,
    books,
    pantryItems,
    mealPlan,
    aiStatus,
    aiAgentOnline,
    aiConfig,
    aiJobs,
    hasAiAccess,
    addItemsToShoppingList,
    notify,
  } = useData();

  const [scanTab, setScanTab] = useState<AiJobType>(initialTab);

  // Shared photo state
  const [images, setImages] = useState<string[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Recipe scan fields
  const [recipeUploadMode, setRecipeUploadMode] = useState<'single' | 'book_batch'>('single');
  const [pagesPerRecipe, setPagesPerRecipe] = useState<1 | 2>(1);
  const [batchProgress, setBatchProgress] = useState<{ sent: number; total: number } | null>(null);
  const [rawText, setRawText] = useState('');
  const [bookId, setBookId] = useState(initialBookId);
  const [hint, setHint] = useState('');
  const [mode, setMode] = useState<'auto_save' | 'preview'>('auto_save');

  // Fridge scan fields
  const [desiredMealsText, setDesiredMealsText] = useState('');
  const [selectedRecipeIds, setSelectedRecipeIds] = useState<string[]>([]);
  const [recipeSearch, setRecipeSearch] = useState('');
  const [addToPantry, setAddToPantry] = useState(true);
  const [addMissingToShoppingList, setAddMissingToShoppingList] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const scannerJobs = useMemo(
    () => aiJobs.filter((j) => !j.jobType || j.jobType === 'recipe' || j.jobType === 'fridge'),
    [aiJobs]
  );

  const filteredRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return recipes
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .slice(0, 18);
  }, [recipes, recipeSearch]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    let current = [...images];
    let added = 0;

    // Auto-switch to Whole Cookbook Batch Mode if user drops/picks > 5 recipe pages!
    let effectiveBatch = scanTab === 'recipe' && recipeUploadMode === 'book_batch';
    if (scanTab === 'recipe' && !effectiveBatch && current.length + imageFiles.length > 5) {
      setRecipeUploadMode('book_batch');
      effectiveBatch = true;
      notify(
        `Byttet automatisk til «Hel kokebok»-kø for ${current.length + imageFiles.length} sider!`,
        'info'
      );
    }

    const maxAllowedCount = effectiveBatch ? 50 : 5;

    for (const file of imageFiles) {
      if (current.length >= maxAllowedCount) {
        notify(
          effectiveBatch
            ? 'Maks 50 bilder per bunke. Send inn disse først, så kan du legge til flere.'
            : 'Maks 5 bilder per skann. Bruk «Hel kokebok» for opptil 50 bilder samtidig.',
          'warning'
        );
        break;
      }

      try {
        let perImageBudget = MAX_SINGLE_AI_IMAGE_BYTES;
        if (!effectiveBatch) {
          const remaining = MAX_AI_JOB_IMAGE_BYTES - getTotalImageBytes(current);
          if (remaining < 45_000) {
            notify('Maks bildeplass for én enkelt jobb er nådd. Bytt til «Hel kokebok» for flere bilder.', 'warning');
            break;
          }
          // When combining 3-5 pages into one single job, cap each page slightly tighter so all fit under 1 MiB
          const adaptiveCap =
            current.length + imageFiles.length >= 4 ? 150 * 1024 : MAX_SINGLE_AI_IMAGE_BYTES;
          perImageBudget = Math.min(remaining, adaptiveCap);
        } else {
          // Each page/spread gets its own Firestore job -> generous sharp budget per page!
          perImageBudget = 240 * 1024;
        }

        const compressed = await compressImageToBudget(file, perImageBudget);
        if (compressed) {
          current = [...current, compressed];
          added++;
        } else {
          notify(`Bildet "${file.name}" var for stort til å komprimeres`, 'warning');
        }
      } catch {
        notify(`Kunne ikke lese "${file.name}" (prøv JPG/PNG hvis dette var HEIC)`, 'error');
      }
    }

    if (added > 0) {
      setImages(current);
      notify(`${added} bilde${added > 1 ? 'r' : ''} klar for AI`, 'success');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  };

  const toggleRecipeSelection = (id: string) => {
    setSelectedRecipeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const loadFromThisWeeksMealPlan = () => {
    const week = getWeekDays(0);
    const ids: string[] = [];
    const freeMeals: string[] = [];

    for (const day of week.days) {
      const entry = mealPlan[day.dateKey];
      if (!entry) continue;
      if (entry.recipeId && recipes.some((r) => r.id === entry.recipeId)) {
        if (!ids.includes(entry.recipeId)) ids.push(entry.recipeId);
      } else if (entry.name) {
        freeMeals.push(entry.name);
      }
    }

    if (ids.length === 0 && freeMeals.length === 0) {
      notify('Ingen middager er planlagt i denne ukens ukemeny ennå', 'info');
      return;
    }

    setSelectedRecipeIds((prev) => Array.from(new Set([...prev, ...ids])));
    if (freeMeals.length > 0) {
      setDesiredMealsText((prev) =>
        [prev.trim(), freeMeals.join(', ')].filter(Boolean).join('\n')
      );
    }
    notify(`Hentet ${ids.length + freeMeals.length} måltider fra ukemenyen`, 'success');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;

    if (scanTab === 'recipe') {
      if (images.length === 0 && !rawText.trim()) {
        notify('Legg til minst ett bilde eller lim inn oppskriftstekst', 'warning');
        return;
      }

      if (recipeUploadMode === 'book_batch' && images.length > 0) {
        setSubmitting(true);
        const chunks: string[][] = [];
        for (let i = 0; i < images.length; i += pagesPerRecipe) {
          chunks.push(images.slice(i, i + pagesPerRecipe));
        }
        setBatchProgress({ sent: 0, total: chunks.length });
        try {
          for (let idx = 0; idx < chunks.length; idx++) {
            const pageLabel =
              chunks[idx].length > 1
                ? `Side ${idx * pagesPerRecipe + 1}–${idx * pagesPerRecipe + chunks[idx].length}`
                : `Side ${idx + 1}`;
            const batchHint = [hint.trim(), `Kokebok-bunke (${pageLabel} av ${images.length})`]
              .filter(Boolean)
              .join(' • ');

            await createAiScanJob({
              uid: user.uid,
              userEmail: user.email,
              mode,
              bookId: bookId || null,
              hint: batchHint,
              images: chunks[idx],
              rawText: idx === 0 ? rawText : '',
            });
            setBatchProgress({ sent: idx + 1, total: chunks.length });
          }
          setImages([]);
          setRawText('');
          setHint('');
          notify(
            aiAgentOnline
              ? `La ${chunks.length} oppskriftsjobber i kø! T3 Code digitaliserer hele boka automatisk side for side.`
              : `La ${chunks.length} oppskriftsjobber i kø — behandles så snart lokal T3 Code-bro er pålogget.`,
            'success'
          );
        } catch (err) {
          console.error('[Kokebok] Kokebok-bunke feilet:', err);
          notify(
            formatFirestoreActionError(err, 'Kunne ikke legge alle sidene i kø. Prøv igjen.'),
            'error'
          );
        } finally {
          setSubmitting(false);
          setBatchProgress(null);
        }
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
            ? 'Sendt til lokal T3 Code AI-agent!'
            : 'Lagt i kø — T3 Code behandler oppskriften så snart broen starter.',
          'success'
        );
      } catch (err) {
        console.error('[Kokebok] AI-skanning feilet:', err);
        notify(
          formatFirestoreActionError(err, 'Kunne ikke opprette AI-skanning. Prøv igjen.'),
          'error'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Fridge scan submission
    if (images.length === 0) {
      notify('Ta eller last opp minst ett bilde av kjøleskapet / matskapet', 'warning');
      return;
    }

    const desiredRecipes = selectedRecipeIds
      .map((id) => recipes.find((r) => r.id === id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => ({ name: r.name, ingredients: r.ingredients }));

    const existingPantry = pantryItems.map((p) => ({
      name: p.name,
      quantity: p.quantity,
      unit: p.unit,
    }));

    setSubmitting(true);
    try {
      await createFridgeScanJob({
        uid: user.uid,
        userEmail: user.email,
        images,
        desiredMealsText,
        desiredRecipes,
        existingPantry,
        addToPantry,
        addMissingToShoppingList,
      });
      setImages([]);
      setDesiredMealsText('');
      setSelectedRecipeIds([]);
      notify(
        aiAgentOnline
          ? 'Kjøleskapsbilder sendt til T3 Code! Matkammer og handleliste oppdateres snart.'
          : 'Lagt i kø — behandles så snart lokal T3 Code-bro er tilkoblet.',
        'success'
      );
    } catch (err) {
      console.error('[Kokebok] Kjøleskap-skanning feilet:', err);
      notify(
        formatFirestoreActionError(err, 'Kunne ikke starte kjøleskap-skanning. Prøv igjen.'),
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openPreviewInEditor = (job: AiJob) => {
    if (!job.result) return;
    const { suggestedImageUrl, ...recipeFields } = job.result;
    const mergedImages = suggestedImageUrl
      ? [suggestedImageUrl, ...job.images.filter((u) => u !== suggestedImageUrl)]
      : job.images;
    onNavigate({
      view: 'recipe-editor',
      prefill: {
        ...recipeFields,
        bookId: job.bookId,
        images: mergedImages,
        aiGenerated: true,
      },
    });
  };

  const handleManualAddMissing = async (items: string[]) => {
    const added = await addItemsToShoppingList(items);
    notify(
      added > 0
        ? `La til ${added} varer på handlelisten`
        : 'Alle varene sto allerede på handlelisten',
      'success'
    );
  };

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>AI-skanner</h1>
          <p className="page-subtitle">
            Bruker rimelige og raske bildemodeller lokalt gjennom T3 Code — skann oppskrifter eller hele kjøleskapet.
          </p>
        </div>

        <div className="ai-status-pill light">
          <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
          {aiAgentOnline
            ? `T3 Code tilkoblet${aiStatus?.activeModel ? ` (${aiStatus.activeModel})` : ''}`
            : 'T3 Code frakoblet — oppgaver legges i kø'}
        </div>
      </header>

      {/* Mode Switcher Tabs */}
      <div className="tabs" style={{ alignSelf: 'flex-start' }}>
        <button
          type="button"
          className={`tab-btn ${scanTab === 'recipe' ? 'active' : ''}`}
          onClick={() => {
            setScanTab('recipe');
            setImages([]);
          }}
        >
          <BookOpen size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Skann oppskrift
        </button>
        <button
          type="button"
          className={`tab-btn ${scanTab === 'fridge' ? 'active' : ''}`}
          onClick={() => {
            setScanTab('fridge');
            setImages([]);
          }}
        >
          <Refrigerator size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Skann kjøleskap → Handleliste
        </button>
      </div>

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
                  ? 'Gå til Innstillinger → Lokal T3 Code AI-agent og klikk «Aktiver meg som AI-eier».'
                  : 'Be eieren av Kokebok om å legge til e-postadressen din under Innstillinger → Lokal T3 Code AI-agent.'}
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
          {scanTab === 'recipe' ? (
            <ScanLine size={34} style={{ color: 'var(--accent)', margin: '0 auto 0.65rem' }} />
          ) : (
            <Refrigerator size={34} style={{ color: 'var(--accent)', margin: '0 auto 0.65rem' }} />
          )}

          <h3 style={{ fontSize: '1.15rem', marginBottom: '0.35rem' }}>
            {scanTab === 'recipe'
              ? recipeUploadMode === 'book_batch'
                ? 'Slipp hele kokeboka her (opptil 50 bilder på én gang!)'
                : 'Slipp oppskriftsbilder her, eller ta bilde'
              : 'Ta bilde av kjøleskapet, skuffene eller matskapet'}
          </h3>
          <p className="field-hint" style={{ marginBottom: '1.1rem' }}>
            {scanTab === 'recipe'
              ? recipeUploadMode === 'book_batch'
                ? 'Velg 10, 20 eller 50 sider samtidig — T3 Code legger dem i kø og digitaliserer én etter én rett inn i valgt kokebok.'
                : 'Last opp 1–5 sider av samme oppskrift, eller velg flere bilder så byttes det automatisk til «Hel kokebok»-kø.'
              : 'Last gjerne opp opptil 5 bilder (hyller, dør, grønnsaksskuff og skap) så ser AI-en alt du har.'}
          </p>

          {scanTab === 'recipe' && (
            <div className="row" style={{ justifyContent: 'center', marginBottom: '0.9rem' }}>
              <div className="tabs" role="radiogroup" aria-label="Opplastingsmodus">
                <button
                  type="button"
                  className={`tab-btn ${recipeUploadMode === 'single' ? 'active' : ''}`}
                  onClick={() => setRecipeUploadMode('single')}
                >
                  Én oppskrift (1–5 sider)
                </button>
                <button
                  type="button"
                  className={`tab-btn ${recipeUploadMode === 'book_batch' ? 'active' : ''}`}
                  onClick={() => setRecipeUploadMode('book_batch')}
                >
                  Hel kokebok (opptil 50 bilder)
                </button>
              </div>
            </div>
          )}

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
            <div style={{ marginTop: '1rem' }}>
              <div className="row" style={{ justifyContent: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <span className="tag ai tabular">
                  {images.length} {images.length === 1 ? 'bilde' : 'bilder'} valgt
                  {scanTab === 'recipe' && recipeUploadMode === 'book_batch'
                    ? ` → ${Math.ceil(images.length / pagesPerRecipe)} oppskriftsjobber i kø`
                    : ''}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0.2rem 0.5rem', minHeight: 26, fontSize: '0.78rem' }}
                  onClick={() => setImages([])}
                >
                  Tøm alle
                </button>
              </div>
              <div className="preview-grid" style={{ justifyContent: 'center', marginTop: 0 }}>
                {images.map((src, i) => (
                  <div key={i} className="preview-thumb">
                    <img src={src} alt={`Bilde ${i + 1}`} />
                    <span
                      style={{
                        position: 'absolute',
                        left: 4,
                        bottom: 4,
                        padding: '0.08rem 0.38rem',
                        borderRadius: 999,
                        background: 'rgba(26, 34, 30, 0.78)',
                        color: '#FFF',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                      }}
                    >
                      #{i + 1}
                    </span>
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
            </div>
          )}
        </div>

        {scanTab === 'recipe' ? (
          <>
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

            {recipeUploadMode === 'book_batch' && (
              <div className="row-between card card-pad" style={{ background: 'var(--bg-subtle)', padding: '0.75rem 1rem' }}>
                <div>
                  <strong style={{ fontSize: '0.9rem', display: 'block' }}>Sider per oppskrift i boka</strong>
                  <span className="field-hint" style={{ margin: 0 }}>
                    Velg «1 side» hvis hver side har sin egen oppskrift, eller «2 sider» hvis hver oppskrift går over et oppslag.
                  </span>
                </div>
                <div className="tabs">
                  <button
                    type="button"
                    className={`tab-btn ${pagesPerRecipe === 1 ? 'active' : ''}`}
                    onClick={() => setPagesPerRecipe(1)}
                  >
                    1 side
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${pagesPerRecipe === 2 ? 'active' : ''}`}
                    onClick={() => setPagesPerRecipe(2)}
                  >
                    2 sider
                  </button>
                </div>
              </div>
            )}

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
                {batchProgress
                  ? `Legger i kø (${batchProgress.sent}/${batchProgress.total})...`
                  : submitting
                    ? 'Sender...'
                    : recipeUploadMode === 'book_batch' && images.length > 0
                      ? `Digitaliser alle ${images.length} sider`
                      : 'Skann oppskrift'}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Fridge: Desired dishes & recipes */}
            <div className="stack-sm">
              <div className="row-between">
                <label htmlFor="fridge-wish" style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                  Hva har du lyst til å lage? (AI finner det du mangler)
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={loadFromThisWeeksMealPlan}
                >
                  <CalendarDays size={14} /> Hent fra ukemenyen
                </button>
              </div>
              <textarea
                id="fridge-wish"
                className="textarea"
                rows={3}
                placeholder="F.eks. Taco til 4 personer på fredag, pannekaker på lørdag og frokost med rundstykker... (La stå tom hvis du bare vil fylle matkammeret)"
                value={desiredMealsText}
                onChange={(e) => setDesiredMealsText(e.target.value)}
              />
            </div>

            {recipes.length > 0 && (
              <div className="stack-sm">
                <div className="row-between">
                  <label style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                    Velg fra dine egne oppskrifter ({selectedRecipeIds.length} valgt)
                  </label>
                  <input
                    className="input"
                    style={{ width: 210, padding: '0.35rem 0.65rem', fontSize: '0.85rem' }}
                    placeholder="Filtrer oppskrifter..."
                    value={recipeSearch}
                    onChange={(e) => setRecipeSearch(e.target.value)}
                  />
                </div>
                <div className="chip-row">
                  {filteredRecipes.map((r) => {
                    const active = selectedRecipeIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`chip ${active ? 'active' : ''}`}
                        onClick={() => toggleRecipeSelection(r.id)}
                      >
                        {r.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="stack-sm" style={{ paddingTop: '0.35rem', borderTop: '1px solid var(--border)' }}>
              <label className="row" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={addToPantry}
                  onChange={(e) => setAddToPantry(e.target.checked)}
                />
                <span>Lagre varene AI-en finner automatisk i Matkammeret</span>
              </label>

              <label className="row" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={addMissingToShoppingList}
                  onChange={(e) => setAddMissingToShoppingList(e.target.checked)}
                />
                <span>Legg automatisk manglende ingredienser rett inn i Handlelisten</span>
              </label>
            </div>

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || !hasAiAccess || images.length === 0}
              >
                <Sparkles size={16} />
                {submitting ? 'Sender...' : 'Skann kjøleskap med AI'}
              </button>
            </div>
          </>
        )}
      </form>

      {/* Live Scan Queue & History */}
      <section>
        <div className="section-bar" style={{ marginTop: '0.5rem' }}>
          <h2>Dine AI-skanninger</h2>
          {(() => {
            const processingCount = scannerJobs.filter((j) => j.status === 'processing').length;
            const pendingCount = scannerJobs.filter((j) => j.status === 'pending').length;
            if (processingCount + pendingCount > 0) {
              return (
                <span className="tag ai tabular">
                  <Loader2 size={12} className="spin" /> {processingCount} pågår
                  {pendingCount > 0 ? ` · ${pendingCount} i kø` : ''}
                </span>
              );
            }
            return <span className="field-hint">Oppdateres automatisk i sanntid</span>;
          })()}
        </div>

        {scannerJobs.length === 0 ? (
          <div className="card card-pad">
            <p className="field-hint" style={{ margin: 0 }}>
              Ingen skanninger ennå. Last opp et bilde av en oppskrift eller kjøleskapet ditt over.
            </p>
          </div>
        ) : (
          <div className="stack-sm">
            {scannerJobs.map((job) => {
              const isFridge = job.jobType === 'fridge';
              return (
                <div key={job.id} className="card card-pad stack-sm">
                  <div className="row-between">
                    <div className="row" style={{ flex: 1, minWidth: 220 }}>
                      {job.images[0] && (
                        <img
                          src={job.images[0]}
                          alt="Skannet bilde"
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
                            {isFridge
                              ? job.status === 'completed'
                                ? `Kjøleskap-skann (${job.fridgeResult?.detectedItems.length || 0} varer funnet)`
                                : job.status === 'failed'
                                  ? 'Kjøleskap-skann feilet'
                                  : 'Analyserer kjøleskapet...'
                              : job.result?.name ||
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
                              ? `${job.fridgeResult?.summary || (job.mode === 'auto_save' ? 'Lagret automatisk i kokeboka' : 'Klar til gjennomgang')}${job.modelUsed ? ` • ${job.modelUsed}` : ''}`
                              : job.progress || 'Behandles...'}
                        </span>
                      </div>
                    </div>

                    <div className="row">
                      {!isFridge && job.status === 'completed' && job.recipeId && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onNavigate({ view: 'recipe-detail', recipeId: job.recipeId! })}
                        >
                          Åpne oppskrift <ArrowRight size={14} />
                        </button>
                      )}
                      {!isFridge && job.status === 'completed' && !job.recipeId && job.result && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => openPreviewInEditor(job)}
                        >
                          Åpne i editor <ArrowRight size={14} />
                        </button>
                      )}
                      {isFridge && job.status === 'completed' && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onNavigate({ view: 'planner', tab: 'shopping' })}
                        >
                          <ShoppingCart size={14} /> Handleliste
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

                  {/* Rich Fridge Result Details */}
                  {isFridge && job.status === 'completed' && job.fridgeResult && (
                    <div
                      className="stack-sm"
                      style={{
                        paddingTop: '0.65rem',
                        borderTop: '1px solid var(--border)',
                        fontSize: '0.88rem',
                      }}
                    >
                      {job.fridgeResult.detectedItems.length > 0 && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.35rem' }}>
                            Funnet i kjøleskapet{job.pantryAddedCount ? ` (${job.pantryAddedCount} oppdatert i matkammer)` : ''}:
                          </strong>
                          <div className="chip-row">
                            {job.fridgeResult.detectedItems.map((it, idx) => (
                              <span key={idx} className="tag">
                                {it.name} ({it.quantity} {it.unit})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {job.fridgeResult.missingShoppingItems.length > 0 && (
                        <div>
                          <div className="row-between" style={{ marginBottom: '0.35rem' }}>
                            <strong>
                              Mangler til det du ønsker{job.shoppingAddedCount ? ` (${job.shoppingAddedCount} lagt i handlelisten)` : ''}:
                            </strong>
                            {!job.addMissingToShoppingList && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleManualAddMissing(job.fridgeResult!.missingShoppingItems)}
                              >
                                <ShoppingCart size={13} /> Legg i handlelisten
                              </button>
                            )}
                          </div>
                          <div className="chip-row">
                            {job.fridgeResult.missingShoppingItems.map((m, idx) => (
                              <span key={idx} className="tag ai">
                                + {m}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
