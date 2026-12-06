import { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileCode2,
  Plus,
  ScanLine,
  Share2,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { createCookbookExport, downloadTextFile, generatePrintableBookHtml } from '../lib/backup';
import { deleteCookbook, saveRecipe, shareCookbookWithFriend } from '../lib/firestore';
import { Modal } from '../components/Modal';
import { RecipeCard } from './DashboardView';
import type { AppRoute } from '../types';

interface BookDetailViewProps {
  bookId: string;
  onNavigate: (route: AppRoute) => void;
}

export function BookDetailView({ bookId, onNavigate }: BookDetailViewProps) {
  const { user } = useAuth();
  const { books, recipes, categories, favorites, friends, toggleFavorite, notify } = useData();

  const book = books.find((b) => b.id === bookId);
  const [readerOpen, setReaderOpen] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [addExistingOpen, setAddExistingOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  if (!book) {
    return (
      <div className="empty-state">
        <h3>Kokeboken ble ikke funnet</h3>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate({ view: 'books' })}>
          Tilbake til kokebøker
        </button>
      </div>
    );
  }

  const bookRecipes = recipes.filter((r) => r.bookId === book.id);
  const availableRecipes = recipes.filter((r) => r.bookId !== book.id);

  const handleExportJson = () => {
    const payload = createCookbookExport(book, bookRecipes);
    const slug = book.name.toLowerCase().replace(/[^a-z0-9æøå]+/gi, '-');
    downloadTextFile(`${slug || 'kokebok'}.kokebok.json`, JSON.stringify(payload, null, 2));
    notify('Kokebok eksportert som JSON-fil', 'success');
  };

  const handleExportHtml = () => {
    const html = generatePrintableBookHtml(book, bookRecipes);
    const slug = book.name.toLowerCase().replace(/[^a-z0-9æøå]+/gi, '-');
    downloadTextFile(`${slug || 'kokebok'}.html`, html, 'text/html');
    notify('Utskriftsklar HTML-bok lastet ned', 'success');
  };

  const handleAssignRecipe = async (recipeId: string) => {
    if (!user) return;
    await saveRecipe(user.uid, { bookId: book.id }, recipeId);
    notify('Oppskrift lagt til i boken', 'success');
  };

  const handleShareFriend = async (friendUid: string, friendName: string) => {
    if (!user?.email) return;
    await shareCookbookWithFriend(
      { uid: user.uid, displayName: user.displayName || user.email, email: user.email },
      friendUid,
      book,
      bookRecipes
    );
    notify(`Delte «${book.name}» med ${friendName}`, 'success');
    setShareOpen(false);
  };

  const handleDelete = async () => {
    if (!user) return;
    await deleteCookbook(
      user.uid,
      book.id,
      bookRecipes.map((r) => r.id)
    );
    setConfirmDeleteOpen(false);
    notify('Kokebok slettet (oppskriftene er beholdt)', 'success');
    onNavigate({ view: 'books' });
  };

  const currentReaderRecipe = pageIdx > 0 ? bookRecipes[pageIdx - 1] : null;
  const totalPages = bookRecipes.length + 1;

  return (
    <div>
      <div className="row-between" style={{ marginBottom: '1rem' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate({ view: 'books' })}>
          <ArrowLeft size={16} /> Alle kokebøker
        </button>
        <div className="row">
          <button
            type="button"
            className="icon-btn"
            onClick={() => onNavigate({ view: 'book-editor', bookId: book.id })}
            title="Rediger bok"
          >
            <Edit3 size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={() => setShareOpen(true)} title="Del bok">
            <Share2 size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ color: 'var(--danger)' }}
            onClick={() => setConfirmDeleteOpen(true)}
            title="Slett bok"
          >
            <Trash2 size={17} />
          </button>
        </div>
      </div>

      {/* Book Header Card */}
      <section className="card card-pad" style={{ marginBottom: '1.5rem' }}>
        <div className="row" style={{ alignItems: 'flex-start', gap: '1.25rem' }}>
          {book.coverImage && (
            <img
              src={book.coverImage}
              alt={book.name}
              style={{ width: 130, height: 168, objectFit: 'cover', borderRadius: 10, flexShrink: 0 }}
            />
          )}
          <div className="stack-sm" style={{ flex: 1 }}>
            <h1 style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)' }}>{book.name}</h1>
            {(book.owner || book.year) && (
              <p className="recipe-source-line" style={{ margin: 0 }}>
                {[book.owner, book.year].filter(Boolean).join(' • ')}
              </p>
            )}
            {book.description && <p style={{ margin: '0.25rem 0 0', color: 'var(--ink-secondary)' }}>{book.description}</p>}

            <div className="row" style={{ marginTop: '0.85rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={bookRecipes.length === 0}
                onClick={() => {
                  setPageIdx(0);
                  setReaderOpen(true);
                }}
              >
                <BookOpen size={15} /> Les som digital bok
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onNavigate({ view: 'ai-scanner', bookId: book.id })}
              >
                <ScanLine size={15} /> Skann oppskrift hit
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onNavigate({ view: 'recipe-editor', prefill: { bookId: book.id } })}
              >
                <Plus size={15} /> Ny oppskrift
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAddExistingOpen(true)}
              >
                Legg til eksisterende
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportHtml}>
                <FileCode2 size={15} /> HTML (utskrift)
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportJson}>
                <Download size={15} /> JSON
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="section-bar" style={{ marginTop: 0 }}>
        <h2>Oppskrifter i boken ({bookRecipes.length})</h2>
      </div>

      {bookRecipes.length === 0 ? (
        <div className="empty-state">
          <h3>Ingen oppskrifter i denne boken ennå</h3>
          <p>Skann inn sider med AI, skriv inn en ny oppskrift, eller legg til oppskrifter du allerede har.</p>
        </div>
      ) : (
        <div className="recipe-grid">
          {bookRecipes.map((recipe) => (
            <RecipeCard
              key={recipe.id}
              recipe={recipe}
              category={categories.find((c) => c.id === recipe.category)}
              isFavorite={favorites.includes(recipe.id)}
              onToggleFavorite={() => toggleFavorite(recipe.id)}
              onOpen={() => onNavigate({ view: 'recipe-detail', recipeId: recipe.id })}
            />
          ))}
        </div>
      )}

      {/* Digital Book Reader Modal */}
      <Modal
        open={readerOpen}
        title={`${book.name} — Side ${pageIdx + 1} av ${totalPages}`}
        large
        onClose={() => setReaderOpen(false)}
        footer={
          <div className="row-between" style={{ width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={pageIdx === 0}
              onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft size={16} /> Forrige side
            </button>
            <span className="tabular" style={{ fontSize: '0.88rem', color: 'var(--ink-muted)' }}>
              {pageIdx + 1} / {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={pageIdx >= totalPages - 1}
              onClick={() => setPageIdx((i) => Math.min(totalPages - 1, i + 1))}
            >
              Neste side <ChevronRight size={16} />
            </button>
          </div>
        }
      >
        {pageIdx === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            {book.coverImage && (
              <img
                src={book.coverImage}
                alt={book.name}
                style={{ maxHeight: 240, margin: '0 auto 1.25rem', borderRadius: 12 }}
              />
            )}
            <h2 style={{ fontSize: '2rem', color: 'var(--accent)' }}>{book.name}</h2>
            {book.owner && <p className="recipe-source-line">{book.owner}</p>}
            {book.year && <p className="field-hint">{book.year}</p>}
            {book.description && <p style={{ maxWidth: '48ch', margin: '1rem auto' }}>{book.description}</p>}
            <p className="field-hint">{bookRecipes.length} oppskrifter</p>
          </div>
        ) : currentReaderRecipe ? (
          <div className="stack">
            <div>
              <h2 style={{ fontSize: '1.6rem', color: 'var(--accent)' }}>{currentReaderRecipe.name}</h2>
              {currentReaderRecipe.source && <p className="recipe-source-line">Fra {currentReaderRecipe.source}</p>}
            </div>
            {currentReaderRecipe.ingredients && (
              <div>
                <h3 style={{ fontSize: '1.05rem', marginBottom: '0.35rem' }}>Ingredienser</h3>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-sans)' }}>
                  {currentReaderRecipe.ingredients}
                </pre>
              </div>
            )}
            {currentReaderRecipe.instructions && (
              <div>
                <h3 style={{ fontSize: '1.05rem', marginBottom: '0.35rem' }}>Fremgangsmåte</h3>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-sans)' }}>
                  {currentReaderRecipe.instructions}
                </pre>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Add Existing Recipe Modal */}
      <Modal
        open={addExistingOpen}
        title="Legg eksisterende oppskrift til i boken"
        onClose={() => setAddExistingOpen(false)}
      >
        {availableRecipes.length === 0 ? (
          <p className="field-hint">Alle oppskriftene dine ligger allerede i denne boken.</p>
        ) : (
          <div className="stack-sm">
            {availableRecipes.map((r) => (
              <div key={r.id} className="row-between" style={{ padding: '0.5rem 0', borderBottom: '1px solid var(--border)' }}>
                <span>{r.name}</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAssignRecipe(r.id)}>
                  Legg til
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Share Book Modal */}
      <Modal open={shareOpen} title={`Del «${book.name}»`} onClose={() => setShareOpen(false)}>
        {friends.length === 0 ? (
          <div className="stack-sm">
            <p className="field-hint">Legg til familie eller venner først for å dele hele kokeboken i appen.</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => {
                setShareOpen(false);
                onNavigate({ view: 'friends' });
              }}
            >
              Gå til Venner & Deling
            </button>
          </div>
        ) : (
          <div className="stack-sm">
            <p className="field-hint">Velg hvem som skal motta en kopi av boken og alle {bookRecipes.length} oppskriftene:</p>
            {friends.map((f) => (
              <button
                key={f.friendUid}
                type="button"
                className="btn btn-secondary"
                style={{ justifyContent: 'space-between' }}
                onClick={() => handleShareFriend(f.friendUid, f.displayName)}
              >
                <span>{f.displayName} ({f.email})</span>
                <span>Del bok</span>
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* Delete Confirm */}
      <Modal
        open={confirmDeleteOpen}
        title="Slett kokebok"
        onClose={() => setConfirmDeleteOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmDeleteOpen(false)}>
              Avbryt
            </button>
            <button type="button" className="btn btn-danger" onClick={handleDelete}>
              Slett kokebok
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          Vil du slette <strong>{book.name}</strong>? Oppskriftene ({bookRecipes.length} stk) beholdes i oppskriftslisten din.
        </p>
      </Modal>
    </div>
  );
}
