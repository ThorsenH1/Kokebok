import { useMemo, useState } from 'react';
import { Globe, Plus, ScanLine, Search, Star } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { timestampToMs } from '../lib/dates';
import { RecipeCard } from './DashboardView';
import type { AppRoute } from '../types';

interface RecipesViewProps {
  initialCategory?: string;
  initialFavoritesOnly?: boolean;
  onNavigate: (route: AppRoute) => void;
}

export function RecipesView({
  initialCategory = '',
  initialFavoritesOnly = false,
  onNavigate,
}: RecipesViewProps) {
  const { recipes, books, categories, favorites, toggleFavorite } = useData();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState(initialCategory);
  const [bookId, setBookId] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(initialFavoritesOnly);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>('newest');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes
      .filter((r) => {
        if (favoritesOnly && !favorites.includes(r.id)) return false;
        if (categoryId && r.category !== categoryId) return false;
        if (bookId && r.bookId !== bookId) return false;
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.source.toLowerCase().includes(q) ||
          r.ingredients.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q) ||
          r.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name, 'no');
        if (sortBy === 'oldest') return timestampToMs(a.createdAt) - timestampToMs(b.createdAt);
        return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
      });
  }, [recipes, favorites, favoritesOnly, categoryId, bookId, query, sortBy]);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Oppskrifter</h1>
          <p className="page-subtitle">
            {filtered.length} av {recipes.length} oppskrifter
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate({ view: 'matprat' })}>
            <Globe size={16} /> MatPrat.no
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate({ view: 'ai-scanner' })}>
            <ScanLine size={16} /> Skann med AI
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ view: 'recipe-editor' })}>
            <Plus size={16} /> Ny oppskrift
          </button>
        </div>
      </header>

      <div className="toolbar">
        <div className="search-box">
          <Search size={17} />
          <input
            type="search"
            className="input"
            placeholder="Søk i navn, ingredienser, kilde eller emneknagger..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <select
          className="select"
          style={{ width: 'auto', minWidth: 165 }}
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          aria-label="Filtrer på kategori"
        >
          <option value="">Alle kategorier</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>

        {books.length > 0 && (
          <select
            className="select"
            style={{ width: 'auto', minWidth: 155 }}
            value={bookId}
            onChange={(e) => setBookId(e.target.value)}
            aria-label="Filtrer på kokebok"
          >
            <option value="">Alle kokebøker</option>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}

        <select
          className="select"
          style={{ width: 'auto', minWidth: 140 }}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'name')}
          aria-label="Sortering"
        >
          <option value="newest">Nyeste først</option>
          <option value="oldest">Eldste først</option>
          <option value="name">Alfabetisk (A–Å)</option>
        </select>

        <button
          type="button"
          className={`btn ${favoritesOnly ? 'btn-warm' : 'btn-secondary'}`}
          onClick={() => setFavoritesOnly((v) => !v)}
        >
          <Star size={16} fill={favoritesOnly ? 'currentColor' : 'none'} />
          Favoritter
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <h3>Ingen oppskrifter funnet</h3>
          <p>
            {query || categoryId || bookId || favoritesOnly
              ? 'Prøv å fjerne et filter eller søke på et annet ord.'
              : 'Legg inn din første oppskrift, eller skann et bilde med lokal AI.'}
          </p>
          {(query || categoryId || bookId || favoritesOnly) && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setQuery('');
                setCategoryId('');
                setBookId('');
                setFavoritesOnly(false);
              }}
            >
              Nullstill filter
            </button>
          )}
        </div>
      ) : (
        <div className="recipe-grid">
          {filtered.map((recipe) => (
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
    </div>
  );
}
