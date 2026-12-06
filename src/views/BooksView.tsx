import { useRef } from 'react';
import { BookOpen, Plus, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { parseCookbookImport } from '../lib/backup';
import { saveCookbook, saveRecipe } from '../lib/firestore';
import type { AppRoute } from '../types';

interface BooksViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function BooksView({ onNavigate }: BooksViewProps) {
  const { user } = useAuth();
  const { books, recipes, notify } = useData();
  const importRef = useRef<HTMLInputElement>(null);

  const handleImportBook = async (file: File | undefined) => {
    if (!file || !user) return;
    try {
      const text = await file.text();
      const { book, recipes: bookRecipes } = parseCookbookImport(text);
      const bookId = await saveCookbook(user.uid, {
        name: book.name || 'Importert kokebok',
        description: book.description || '',
        owner: book.owner || '',
        year: book.year || '',
        coverImage: book.coverImage || null,
      });

      for (const r of bookRecipes) {
        await saveRecipe(user.uid, {
          name: r.name || 'Oppskrift',
          category: r.category || '',
          bookId,
          source: r.source || book.owner || '',
          ingredients: r.ingredients || '',
          instructions: r.instructions || '',
          servings: r.servings || '',
          prepTime: r.prepTime || '',
          notes: r.notes || '',
          tags: Array.isArray(r.tags) ? r.tags : [],
          images: Array.isArray(r.images) ? r.images : [],
        });
      }

      notify(`Importerte «${book.name}» med ${bookRecipes.length} oppskrifter`, 'success');
      onNavigate({ view: 'book-detail', bookId });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Kunne ikke importere kokebokfilen', 'error');
    }
  };

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Kokebøker</h1>
          <p className="page-subtitle">Samle familieoppskrifter etter bok, opprinnelse eller anledning</p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => importRef.current?.click()}>
            <Upload size={16} /> Importer bok
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ view: 'book-editor' })}>
            <Plus size={16} /> Ny kokebok
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,.kokebok"
            hidden
            onChange={(e) => {
              handleImportBook(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {books.length === 0 ? (
        <div className="empty-state">
          <BookOpen size={36} style={{ color: 'var(--accent)' }} />
          <h3>Ingen kokebøker ennå</h3>
          <p>Lag for eksempel «Bestemors kakebok» eller «Hverdagsmiddager» for å samle oppskriftene dine.</p>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ view: 'book-editor' })}>
            <Plus size={16} /> Opprett første kokebok
          </button>
        </div>
      ) : (
        <div className="books-grid">
          {books.map((book) => {
            const count = recipes.filter((r) => r.bookId === book.id).length;
            return (
              <button
                key={book.id}
                type="button"
                className="book-card"
                onClick={() => onNavigate({ view: 'book-detail', bookId: book.id })}
              >
                <div className="book-cover">
                  {book.coverImage && <img src={book.coverImage} alt={book.name} />}
                  <span className="book-cover-spine" />
                  {!book.coverImage && (
                    <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', zIndex: 1 }}>
                      {book.name}
                    </strong>
                  )}
                </div>
                <div className="book-card-info">
                  <div className="recipe-card-title" style={{ fontSize: '1.05rem' }}>
                    {book.name}
                  </div>
                  <div className="recipe-card-meta">
                    <span>{count} oppskrifter</span>
                    {book.owner && <span>{book.owner}</span>}
                    {book.year && <span>{book.year}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
