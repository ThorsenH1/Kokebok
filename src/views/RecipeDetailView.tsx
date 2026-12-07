import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarPlus,
  Check,
  ChefHat,
  Clock,
  Copy,
  Edit3,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Share2,
  ShoppingCart,
  Star,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useWakeLock } from '../hooks/useWakeLock';
import { getWeekDays } from '../lib/dates';
import {
  createFindRecipeImageJob,
  deleteRecipe,
  saveRecipe,
  shareRecipeWithFriend,
} from '../lib/firestore';
import {
  checkIngredientsAgainstPantry,
  extractIngredientLines,
  formatScaledQuantity,
  parseServings,
  scaleIngredients,
} from '../lib/ingredients';
import { CookingModeModal } from '../components/CookingModeModal';
import { ImageViewerModal } from '../components/ImageViewerModal';
import { Modal } from '../components/Modal';
import { UnitConverterModal } from '../components/UnitConverterModal';
import type { AppRoute } from '../types';

interface RecipeDetailViewProps {
  recipeId: string;
  onNavigate: (route: AppRoute) => void;
}

const SCALE_PRESETS = [0.25, 0.5, 1, 1.5, 2, 3, 4];
const WAKE_LOCK_STORAGE_KEY = 'kokebok_keep_awake_v6';

function getInitialKeepAwake(): boolean {
  try {
    return localStorage.getItem(WAKE_LOCK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function RecipeDetailView({ recipeId, onNavigate }: RecipeDetailViewProps) {
  const { user } = useAuth();
  const {
    recipes,
    books,
    categories,
    favorites,
    friends,
    pantryItems,
    household,
    mealPlan,
    aiJobs,
    aiAgentOnline,
    toggleFavorite,
    updateMealPlan,
    addItemsToShoppingList,
    notify,
  } = useData();

  const recipe = recipes.find((r) => r.id === recipeId);
  const [scale, setScale] = useState(1);
  const [keepAwake, setKeepAwake] = useState<boolean>(getInitialKeepAwake);
  const [checkedIng, setCheckedIng] = useState<Set<number>>(new Set());
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [cookModeOpen, setCookModeOpen] = useState(false);
  const [converterOpen, setConverterOpen] = useState(false);
  const [mealPlanModalOpen, setMealPlanModalOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [findingImageJobId, setFindingImageJobId] = useState<string | null>(null);

  const thisWeek = useMemo(() => getWeekDays(0), []);

  const wakeLock = useWakeLock(keepAwake && !cookModeOpen);

  useEffect(() => {
    setScale(1);
    setCheckedIng(new Set());
  }, [recipeId]);

  const activeImageJob = useMemo(
    () => (findingImageJobId ? aiJobs.find((j) => j.id === findingImageJobId) : undefined),
    [aiJobs, findingImageJobId]
  );

  useEffect(() => {
    if (!activeImageJob) return;
    if (activeImageJob.status === 'completed') {
      notify(activeImageJob.progress || 'La til nytt hovedbilde!', 'success');
      setFindingImageJobId(null);
    } else if (activeImageJob.status === 'failed') {
      notify(activeImageJob.error || 'Fant ikke et passende matbilde', 'warning');
      setFindingImageJobId(null);
    }
  }, [activeImageJob, notify]);

  const toggleKeepAwake = () => {
    const next = !keepAwake;
    setKeepAwake(next);
    try {
      localStorage.setItem(WAKE_LOCK_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
    if (next) {
      notify(
        wakeLock.supported
          ? 'Skjermen holdes våken mens du leser oppskrifter'
          : 'Nettleseren støtter ikke automatisk skjermlås-sperre (prøv Chrome/Safari)',
        wakeLock.supported ? 'success' : 'info'
      );
    } else {
      notify('Skjermen kan nå gå i dvale som vanlig', 'info');
    }
  };

  const scaledIngredientsText = useMemo(
    () => (recipe ? scaleIngredients(recipe.ingredients, scale) : ''),
    [recipe, scale]
  );

  const ingredientDisplayRows = useMemo(() => {
    if (!scaledIngredientsText.trim()) return [];
    return scaledIngredientsText
      .split('\n')
      .map((line) => line.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean)
      .map((line) => ({
        isHeader: line.endsWith(':') || line.startsWith('#'),
        text: line.replace(/^#+\s*/, ''),
      }));
  }, [scaledIngredientsText]);

  const ingredientLines = useMemo(
    () => extractIngredientLines(scaledIngredientsText),
    [scaledIngredientsText]
  );

  const pantryCheck = useMemo(
    () => checkIngredientsAgainstPantry(ingredientLines, pantryItems),
    [ingredientLines, pantryItems]
  );

  const pantryMatchByLine = useMemo(() => {
    const map = new Map<string, (typeof pantryCheck.items)[number]>();
    for (const item of pantryCheck.items) {
      map.set(item.line, item);
    }
    return map;
  }, [pantryCheck]);

  const stepLines = useMemo(() => {
    if (!recipe?.instructions.trim()) return [];
    return recipe.instructions
      .split(/\n+/)
      .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
      .filter(Boolean);
  }, [recipe]);

  if (!recipe) {
    return (
      <div className="empty-state">
        <h3>Oppskriften ble ikke funnet</h3>
        <p>Den kan ha blitt slettet eller flyttet.</p>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate({ view: 'recipes' })}>
          Tilbake til oppskrifter
        </button>
      </div>
    );
  }

  const category = categories.find((c) => c.id === recipe.category);
  const book = recipe.bookId ? books.find((b) => b.id === recipe.bookId) : null;
  const baseServings = parseServings(recipe.servings);
  const effectiveBaseServings = baseServings || 4;
  const currentServings = Math.max(0.5, Math.round(effectiveBaseServings * scale * 10) / 10);
  const servingsDisplay =
    currentServings === Math.round(currentServings)
      ? String(Math.round(currentServings))
      : formatScaledQuantity(currentServings);
  const scaleLabel =
    Math.abs(scale - 1) < 0.01
      ? '1×'
      : `${Number(scale.toFixed(2)).toString().replace('.', ',')}×`;
  const isFav = favorites.includes(recipe.id);

  const setExactServings = (target: number) => {
    const clamped = Math.min(50, Math.max(0.5, target));
    setScale(clamped / effectiveBaseServings);
  };

  const stepServings = (delta: number) => {
    const next =
      currentServings + delta < 1
        ? 0.5
        : currentServings < 1 && delta > 0
          ? 1
          : Math.round(currentServings) + delta;
    setExactServings(next);
  };

  const handleFindMainImage = async () => {
    if (!user?.email) return;
    try {
      const id = await createFindRecipeImageJob({
        uid: user.uid,
        userEmail: user.email,
        recipeName: recipe.name,
        recipeId: recipe.id,
      });
      setFindingImageJobId(id);
      notify(
        aiAgentOnline
          ? `Finner hovedbilde for «${recipe.name}»...`
          : 'Bildeoppslag lagt i kø til lokal Kokebok-bro er pålogget',
        'info'
      );
    } catch {
      notify('Kunne ikke starte bildesøk', 'error');
    }
  };

  const handleAddShopping = async (onlyMissing = false) => {
    const targetLines = onlyMissing ? pantryCheck.missingLines : ingredientLines;
    if (targetLines.length === 0) {
      notify('Du har allerede alle ingrediensene i kjøleskapet!', 'success');
      return;
    }
    const added = await addItemsToShoppingList(targetLines);
    const listLabel = household ? 'felles handleliste' : 'handlelisten';
    if (added > 0) {
      notify(
        onlyMissing
          ? `${added} manglende varer lagt til på ${listLabel}`
          : `${added} ingredienser lagt til på ${listLabel}`,
        'success'
      );
    } else {
      notify(`Alle varene står allerede på ${listLabel}`, 'info');
    }
  };

  const handleAssignToMealPlanDay = async (dateKey: string, dayLabel: string) => {
    await updateMealPlan({
      ...mealPlan,
      [dateKey]: {
        name: recipe.name,
        recipeId: recipe.id,
        ingredients: scaledIngredientsText || recipe.ingredients,
      },
    });
    setMealPlanModalOpen(false);
    notify(
      `La «${recipe.name}» på ${dayLabel.toLowerCase()}${household ? ' (synkronisert med husstanden)' : ''}`,
      'success'
    );
  };

  const handleRotatePersist = async (idx: number, angle: number) => {
    if (!user) return;
    const nextRotations = { ...(recipe.imageRotations || {}), [idx]: angle };
    try {
      await saveRecipe(user.uid, { imageRotations: nextRotations }, recipe.id);
    } catch {
      notify('Kunne ikke lagre bilderotasjon', 'error');
    }
  };

  const handleDuplicate = async () => {
    if (!user) return;
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = recipe;
    const newId = await saveRecipe(user.uid, { ...rest, name: `${recipe.name} (kopi)` });
    notify('Oppskrift duplisert', 'success');
    onNavigate({ view: 'recipe-detail', recipeId: newId });
  };

  const handleDelete = async () => {
    if (!user) return;
    await deleteRecipe(user.uid, recipe.id);
    setConfirmDeleteOpen(false);
    notify('Oppskrift slettet', 'success');
    onNavigate({ view: 'recipes' });
  };

  const formatShareText = () => {
    const parts = [recipe.name];
    if (recipe.source) parts.push(`Fra: ${recipe.source}`);
    if (recipe.ingredients) parts.push(`\nIngredienser:\n${scaledIngredientsText}`);
    if (recipe.instructions) parts.push(`\nFremgangsmåte:\n${recipe.instructions}`);
    return parts.join('\n');
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(formatShareText());
      notify('Kopiert til utklippstavlen', 'success');
      setShareOpen(false);
    } catch {
      notify('Kunne ikke kopiere tekst', 'error');
    }
  };

  const handleNativeShare = async () => {
    const text = formatShareText();
    if (navigator.share) {
      try {
        await navigator.share({ title: recipe.name, text });
        setShareOpen(false);
        return;
      } catch {
        // User cancelled or failed; fallback to clipboard
      }
    }
    await handleCopyText();
  };

  const handleShareFriend = async (friendUid: string, friendName: string) => {
    if (!user?.email) return;
    await shareRecipeWithFriend(
      { uid: user.uid, displayName: user.displayName || user.email, email: user.email },
      friendUid,
      recipe
    );
    notify(`Sendte "${recipe.name}" til ${friendName}`, 'success');
    setShareOpen(false);
  };

  const toggleIngredientCheck = (idx: number) => {
    setCheckedIng((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div>
      {/* Top Action Bar */}
      <div className="row-between no-print" style={{ marginBottom: '1.25rem' }}>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => onNavigate({ view: 'recipes' })}
        >
          <ArrowLeft size={16} /> Alle oppskrifter
        </button>

        <div className="row">
          <button
            type="button"
            className={`btn btn-sm wake-lock-btn ${keepAwake ? 'active' : 'btn-secondary'}`}
            onClick={toggleKeepAwake}
            aria-pressed={keepAwake}
            title="Hindre at telefonen eller nettbrettet låser skjermen mens du lager mat"
          >
            <Sun size={15} />
            {keepAwake ? (wakeLock.active ? 'Skjerm våken' : 'Hold våken: På') : 'Hold skjermen våken'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setCookModeOpen(true)}
          >
            <ChefHat size={16} /> Kokemodus
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMealPlanModalOpen(true)}
            title="Legg til i ukemenyen"
          >
            <CalendarPlus size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => toggleFavorite(recipe.id)}
            title={isFav ? 'Fjern favoritt' : 'Merk som favoritt'}
            style={{ color: isFav ? 'var(--warm)' : undefined }}
          >
            <Star size={17} fill={isFav ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onNavigate({ view: 'recipe-editor', recipeId: recipe.id })}
            title="Rediger"
          >
            <Edit3 size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => setShareOpen(true)} title="Del">
            <Share2 size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => window.print()} title="Skriv ut">
            <Printer size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={handleDuplicate} title="Dupliser">
            <Copy size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ color: 'var(--danger)' }}
            onClick={() => setConfirmDeleteOpen(true)}
            title="Slett"
          >
            <Trash2 size={17} />
          </button>
        </div>
      </div>

      {/* Editorial Header */}
      <header style={{ marginBottom: '1.25rem' }}>
        <h1 className="recipe-detail-title">{recipe.name}</h1>
        {recipe.source && <p className="recipe-source-line">Fra {recipe.source}</p>}

        <div className="chip-row" style={{ marginTop: '0.6rem' }}>
          {category && (
            <span className="chip">
              {category.icon} {category.name}
            </span>
          )}
          {book && (
            <button
              type="button"
              className="chip"
              onClick={() => onNavigate({ view: 'book-detail', bookId: book.id })}
            >
              <BookOpen size={14} /> {book.name}
            </button>
          )}
          {(recipe.servings || Math.abs(scale - 1) >= 0.01) && (
            <span className="chip tabular">
              <Users size={14} />{' '}
              {baseServings || Math.abs(scale - 1) >= 0.01
                ? `${servingsDisplay} porsjoner`
                : recipe.servings}
            </span>
          )}
          {recipe.prepTime && (
            <span className="chip tabular">
              <Clock size={14} /> {recipe.prepTime} min
            </span>
          )}
          {recipe.aiGenerated && <span className="tag ai">Skannet med T3 Code AI</span>}
        </div>
      </header>

      {/* Main Editorial Dish Photo + Extra Original Photos Strip */}
      {recipe.images.length > 0 ? (
        <div className="recipe-media-showcase">
          <button
            type="button"
            className="recipe-hero-photo"
            onClick={() => setViewerIndex(0)}
            title="Klikk for fullskjerm, zoom eller rotasjon"
          >
            <img
              src={recipe.images[0]}
              alt={recipe.name}
              style={{
                transform: recipe.imageRotations?.[0]
                  ? `rotate(${recipe.imageRotations[0]}deg)`
                  : undefined,
              }}
            />
          </button>

          {recipe.images.length > 1 && (
            <div className="photo-strip" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
              {recipe.images.slice(1).map((src, idx) => {
                const realIdx = idx + 1;
                return (
                  <button
                    key={realIdx}
                    type="button"
                    className="photo-thumb"
                    onClick={() => setViewerIndex(realIdx)}
                    title="Klikk for å zoome eller rotere"
                  >
                    <img
                      src={src}
                      alt={`Originalbilde ${realIdx}`}
                      style={{
                        transform: recipe.imageRotations?.[realIdx]
                          ? `rotate(${recipe.imageRotations[realIdx]}deg)`
                          : undefined,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="recipe-no-photo-bar no-print">
          <span className="field-hint" style={{ margin: 0 }}>
            Ingen hovedbilde på denne oppskriften ennå.
          </span>
          <div className="row" style={{ gap: '0.45rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleFindMainImage}
              disabled={Boolean(findingImageJobId)}
            >
              {findingImageJobId ? (
                <>
                  <Loader2 size={14} className="spin" /> Finner matbilde...
                </>
              ) : (
                <>
                  <ImagePlus size={14} /> Finn matbilde automatisk
                </>
              )}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigate({ view: 'recipe-editor', recipeId: recipe.id })}
            >
              Last opp eget
            </button>
          </div>
        </div>
      )}

      {/* Two-Column Recipe Body */}
      <div className="recipe-detail-grid">
        {/* Left: Ingredients + Scaler */}
        <section className="card card-pad">
          <div className="row-between">
            <h2 style={{ fontSize: '1.2rem' }}>Ingredienser</h2>
            <div className="row" style={{ gap: '0.45rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm no-print"
                style={{ padding: '0.25rem 0.55rem', minHeight: 28, fontSize: '0.78rem' }}
                onClick={() => setConverterOpen(true)}
                title="Åpne måleomregner (dl ↔ gram, ss, ts, °F/°C)"
              >
                <Scale size={14} /> dl ↔ g
              </button>
              <span className="tabular" style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                {servingsDisplay} porsj.
                {Math.abs(scale - 1) >= 0.01 && (
                  <> · {scaleLabel} (orig. {effectiveBaseServings})</>
                )}
              </span>
            </div>
          </div>

          {/* Exact Portion Stepper + Scale Presets */}
          <div className="scaler-bar enhanced no-print">
            <div className="portion-stepper">
              <button
                type="button"
                className="icon-btn portion-step-btn"
                onClick={() => stepServings(-1)}
                disabled={currentServings <= 0.5}
                aria-label="Færre porsjoner"
                title="Reduser antall porsjoner"
              >
                <Minus size={15} />
              </button>
              <label className="portion-input-wrap" aria-label="Antall porsjoner">
                <input
                  type="number"
                  min={0.5}
                  max={50}
                  step={currentServings < 1 ? 0.5 : 1}
                  className="portion-input tabular"
                  value={currentServings}
                  onChange={(e) => {
                    const num = parseFloat(e.target.value);
                    if (Number.isFinite(num) && num >= 0.5) {
                      setExactServings(num);
                    }
                  }}
                />
                <span>porsj.</span>
              </label>
              <button
                type="button"
                className="icon-btn portion-step-btn"
                onClick={() => stepServings(1)}
                disabled={currentServings >= 50}
                aria-label="Flere porsjoner"
                title="Øk antall porsjoner"
              >
                <Plus size={15} />
              </button>
              {Math.abs(scale - 1) >= 0.01 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0.25rem 0.5rem', minHeight: 30, fontSize: '0.78rem' }}
                  onClick={() => setScale(1)}
                  title="Tilbakestill til original oppskrift"
                >
                  <RotateCcw size={13} /> Nullstill
                </button>
              )}
            </div>

            <div className="scaler-pills">
              {SCALE_PRESETS.map((val) => (
                <button
                  key={val}
                  type="button"
                  className={`scaler-pill tabular ${Math.abs(scale - val) < 0.01 ? 'active' : ''}`}
                  onClick={() => setScale(val)}
                >
                  {val === 0.25 ? '¼×' : val === 0.5 ? '½×' : val === 1.5 ? '1½×' : `${val}×`}
                </button>
              ))}
            </div>
          </div>

          {ingredientDisplayRows.length > 0 ? (
            <>
              {/* Live Fridge / Pantry Check Ribbon */}
              {pantryItems.length > 0 && ingredientLines.length > 0 && (
                <div className={`pantry-check-bar no-print ${pantryCheck.missingLines.length === 0 ? 'all-have' : ''}`}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                    {pantryCheck.missingLines.length === 0
                      ? '✓ Du har alle ingrediensene i kjøleskapet!'
                      : `Kjøleskap: har ${pantryCheck.haveCount} av ${ingredientLines.length} · mangler ${pantryCheck.missingLines.length}`}
                  </span>
                </div>
              )}

              <ul className="ingredient-list tabular">
                {ingredientDisplayRows.map((row, i) => {
                  if (row.isHeader) {
                    return (
                      <li key={i} className="ingredient-section-header">
                        {row.text}
                      </li>
                    );
                  }
                  const matchInfo = pantryItems.length > 0 ? pantryMatchByLine.get(row.text) : undefined;
                  return (
                    <li
                      key={i}
                      className={checkedIng.has(i) ? 'checked' : ''}
                      onClick={() => toggleIngredientCheck(i)}
                      style={{ cursor: 'pointer', justifyContent: 'space-between' }}
                    >
                      <span className="row" style={{ gap: '0.55rem', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                        <input type="checkbox" checked={checkedIng.has(i)} onChange={() => {}} />
                        <span>{row.text}</span>
                      </span>
                      {matchInfo?.have && (
                        <span className="ing-have-pill no-print" title="Funnet i ditt matkammer/kjøleskap">
                          <Check size={11} />
                          {matchInfo.pantryMatch
                            ? `Har (${matchInfo.pantryMatch.quantity} ${matchInfo.pantryMatch.unit})`
                            : 'Har'}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>

              {pantryItems.length > 0 && pantryCheck.haveCount > 0 ? (
                <div className="stack-sm no-print">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%' }}
                    disabled={pantryCheck.missingLines.length === 0}
                    onClick={() => handleAddShopping(true)}
                  >
                    <ShoppingCart size={15} />{' '}
                    {pantryCheck.missingLines.length === 0
                      ? 'Du har alt du trenger!'
                      : `Legg ${pantryCheck.missingLines.length} manglende i ${household ? 'felles handleliste' : 'handlelisten'}`}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%' }}
                    onClick={() => handleAddShopping(false)}
                  >
                    Legg alle {ingredientLines.length} i {household ? 'felles handleliste' : 'handlelisten'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm no-print"
                  style={{ width: '100%' }}
                  onClick={() => handleAddShopping(false)}
                >
                  <ShoppingCart size={15} /> Legg til på {household ? 'felles handleliste' : 'handlelisten'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm no-print"
                style={{ width: '100%', marginTop: '0.4rem' }}
                onClick={() =>
                  onNavigate({
                    view: 'ai-chat',
                    initialPrompt: `Jeg har laget "${recipe.name}" (${scale === 1 ? '1x' : `${scale}x`} oppskrift). Trekk fra ingrediensene jeg brukte fra kjøleskapet/matkammeret mitt.`,
                  })
                }
              >
                <ChefHat size={15} /> Laget denne? Trekk fra i kjøleskapet (AI)
              </button>
            </>
          ) : (
            <p className="field-hint" style={{ marginTop: '0.75rem' }}>
              Ingen ingredienser lagt inn ennå.
            </p>
          )}
        </section>

        {/* Right: Steps & Notes */}
        <section className="card card-pad">
          <h2 style={{ fontSize: '1.2rem' }}>Fremgangsmåte</h2>
          {stepLines.length > 0 ? (
            <ol className="step-list">
              {stepLines.map((step, i) => (
                <li key={i} className="step-item">
                  <span className="step-num tabular">{i + 1}</span>
                  <p className="step-text">{step}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="field-hint" style={{ marginTop: '0.75rem' }}>
              Ingen fremgangsmåte lagt inn ennå.
            </p>
          )}

          {recipe.notes && (
            <div className="notes-box">
              <strong style={{ display: 'block', marginBottom: '0.25rem' }}>Notater</strong>
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{recipe.notes}</p>
            </div>
          )}

          {recipe.tags.length > 0 && (
            <div className="tag-list" style={{ marginTop: '1.25rem' }}>
              {recipe.tags.map((tag) => (
                <span key={tag} className="tag">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Image Viewer */}
      <ImageViewerModal
        open={viewerIndex !== null}
        images={recipe.images}
        initialIndex={viewerIndex ?? 0}
        rotations={recipe.imageRotations}
        onRotatePersist={handleRotatePersist}
        onClose={() => setViewerIndex(null)}
      />

      {/* Cooking Mode */}
      <CookingModeModal
        open={cookModeOpen}
        recipe={recipe}
        scale={scale}
        servingsLabel={`${servingsDisplay} porsjoner`}
        onClose={() => setCookModeOpen(false)}
      />

      {/* Share Modal */}
      <Modal open={shareOpen} title={`Del «${recipe.name}»`} onClose={() => setShareOpen(false)}>
        <div className="stack">
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={handleNativeShare}>
              <Share2 size={16} /> Del via enhet
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleCopyText}>
              <Copy size={16} /> Kopier tekst
            </button>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
            <strong style={{ display: 'block', marginBottom: '0.6rem' }}>Send til familie eller venner i Kokebok</strong>
            {friends.length === 0 ? (
              <div className="stack-sm">
                <p className="field-hint">Du har ingen venner lagt til ennå.</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => {
                    setShareOpen(false);
                    onNavigate({ view: 'friends' });
                  }}
                >
                  Legg til venner
                </button>
              </div>
            ) : (
              <div className="stack-sm">
                {friends.map((f) => (
                  <button
                    key={f.friendUid}
                    type="button"
                    className="btn btn-secondary"
                    style={{ justifyContent: 'space-between' }}
                    onClick={() => handleShareFriend(f.friendUid, f.displayName)}
                  >
                    <span>{f.displayName} ({f.email})</span>
                    <span>Send</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Unit Converter */}
      <UnitConverterModal open={converterOpen} onClose={() => setConverterOpen(false)} />

      {/* Quick Add to Meal Plan Modal */}
      <Modal
        open={mealPlanModalOpen}
        title={`Legg «${recipe.name}» i ukemenyen`}
        onClose={() => setMealPlanModalOpen(false)}
      >
        <div className="stack-sm">
          <p className="field-hint" style={{ marginTop: 0 }}>
            Velg hvilken dag denne uken (uke {thisWeek.weekNumber}) du vil lage denne retten
            {household ? ` — synkroniseres direkte med ${household.name}` : ''}:
          </p>
          {thisWeek.days.map((day) => {
            const existing = mealPlan[day.dateKey];
            return (
              <button
                key={day.dateKey}
                type="button"
                className="btn btn-secondary"
                style={{ justifyContent: 'space-between' }}
                onClick={() => handleAssignToMealPlanDay(day.dateKey, day.dayName)}
              >
                <span>
                  <strong>{day.dayName}</strong> {day.dayNumber}. {day.monthLabel}
                  {day.isToday ? ' (I dag)' : ''}
                </span>
                <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                  {existing ? `Erstatter: ${existing.name}` : 'Velg'}
                </span>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Delete Confirm */}
      <Modal
        open={confirmDeleteOpen}
        title="Slett oppskrift"
        onClose={() => setConfirmDeleteOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmDeleteOpen(false)}>
              Avbryt
            </button>
            <button type="button" className="btn btn-danger" onClick={handleDelete}>
              Slett permanent
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          Er du sikker på at du vil slette <strong>{recipe.name}</strong>? Dette kan ikke angres.
        </p>
      </Modal>
    </div>
  );
}
