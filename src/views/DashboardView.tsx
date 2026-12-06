import { ArrowRight, BookOpen, Plus, ScanLine, Sparkles, Star } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { getExpiryStatus } from '../lib/dates';
import type { AppRoute, Recipe } from '../types';

interface DashboardViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const {
    recipes,
    books,
    categories,
    favorites,
    pantryItems,
    shoppingList,
    aiAgentOnline,
    toggleFavorite,
  } = useData();

  const expiringItems = pantryItems.filter((item) => {
    const { status } = getExpiryStatus(item.expiryDate);
    return status === 'expired' || status === 'soon';
  });

  const openShoppingCount = shoppingList.filter((i) => !i.checked).length;
  const recentRecipes = recipes.slice(0, 6);

  const openRandomRecipe = () => {
    if (recipes.length === 0) return;
    const pick = recipes[Math.floor(Math.random() * recipes.length)];
    onNavigate({ view: 'recipe-detail', recipeId: pick.id });
  };

  return (
    <div>
      {/* Prominent AI Scanner Hero */}
      <section className="ai-hero-banner">
        <div>
          <div className="ai-status-pill">
            <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
            {aiAgentOnline ? 'T3 Code AI-agent er tilkoblet' : 'T3 Code AI-agent frakoblet (kø klar)'}
          </div>
          <h2>Skann en oppskrift med kameraet</h2>
          <p>
            Last opp bilder av håndskrevne ark, kokeboksider eller skjermbilder. Din lokale T3 Code-agent tolker alt og legger oppskriften rett inn i kokeboka.
          </p>
        </div>

        <div className="row">
          <button
            type="button"
            className="btn"
            style={{ background: '#FAF8F4', color: '#235347' }}
            onClick={() => onNavigate({ view: 'ai-scanner', tab: 'recipe' })}
          >
            <ScanLine size={18} /> Skann oppskrift
          </button>
          <button
            type="button"
            className="btn"
            style={{ background: 'rgba(255,255,255,0.14)', color: '#FAF8F4', borderColor: 'rgba(255,255,255,0.28)' }}
            onClick={() => onNavigate({ view: 'ai-scanner', tab: 'fridge' })}
          >
            <Sparkles size={18} /> Skann kjøleskap
          </button>
          <button
            type="button"
            className="btn"
            style={{ background: 'rgba(255,255,255,0.14)', color: '#FAF8F4', borderColor: 'rgba(255,255,255,0.28)' }}
            onClick={() => onNavigate({ view: 'ai-chat' })}
          >
            <ArrowRight size={18} /> Spør Kjøkken-AI
          </button>
          <button
            type="button"
            className="btn"
            style={{ background: 'rgba(255,255,255,0.1)', color: '#FAF8F4', borderColor: 'rgba(255,255,255,0.22)' }}
            onClick={() => onNavigate({ view: 'recipe-editor' })}
          >
            <Plus size={18} /> Skriv selv
          </button>
        </div>
      </section>

      {/* Core Stats Strip */}
      <div className="stats-strip">
        <button type="button" className="stat-tile" onClick={() => onNavigate({ view: 'recipes' })}>
          <div className="stat-tile-value tabular">{recipes.length}</div>
          <div className="stat-tile-label">Oppskrifter</div>
        </button>

        <button type="button" className="stat-tile" onClick={() => onNavigate({ view: 'books' })}>
          <div className="stat-tile-value tabular">{books.length}</div>
          <div className="stat-tile-label">Kokebøker</div>
        </button>

        <button
          type="button"
          className="stat-tile"
          onClick={() => onNavigate({ view: 'planner', tab: 'shopping' })}
        >
          <div className="stat-tile-value tabular">{openShoppingCount}</div>
          <div className="stat-tile-label">På handlelisten</div>
        </button>

        <button type="button" className="stat-tile" onClick={() => onNavigate({ view: 'pantry' })}>
          <div className="stat-tile-value tabular">{pantryItems.length}</div>
          <div className="stat-tile-label">
            I matkammeret{expiringItems.length > 0 ? ` (${expiringItems.length} utløper snart)` : ''}
          </div>
        </button>
      </div>

      {/* Quick Actions */}
      <div className="row" style={{ marginBottom: '1.25rem' }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onNavigate({ view: 'recipes', favoritesOnly: true })}
        >
          <Star size={15} /> Favoritter ({favorites.length})
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onNavigate({ view: 'book-editor' })}
        >
          <BookOpen size={15} /> Ny kokebok
        </button>
        {recipes.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={openRandomRecipe}>
            <Sparkles size={15} /> Tilfeldig oppskrift
          </button>
        )}
      </div>

      {/* Categories */}
      <div className="section-bar" style={{ marginTop: '1.25rem' }}>
        <h2>Kategorier</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate({ view: 'settings' })}>
          Administrer
        </button>
      </div>
      <div className="chip-row">
        {categories.map((cat) => {
          const count = recipes.filter((r) => r.category === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              className="chip"
              onClick={() => onNavigate({ view: 'recipes', categoryId: cat.id })}
            >
              <span>{cat.icon}</span>
              <span>{cat.name}</span>
              {count > 0 && <span style={{ color: 'var(--ink-muted)', fontSize: '0.78rem' }}>{count}</span>}
            </button>
          );
        })}
      </div>

      {/* Recent Recipes */}
      <div className="section-bar">
        <h2>Nylig lagt til</h2>
        {recipes.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate({ view: 'recipes' })}>
            Se alle <ArrowRight size={15} />
          </button>
        )}
      </div>

      {recentRecipes.length === 0 ? (
        <div className="empty-state">
          <BookOpen size={34} style={{ color: 'var(--accent)' }} />
          <h3>Ingen oppskrifter ennå</h3>
          <p>Skann ditt første oppskriftsbilde med AI, eller legg inn en familieoppskrift manuelt.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={() => onNavigate({ view: 'ai-scanner' })}>
              <ScanLine size={16} /> Skann med AI
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onNavigate({ view: 'recipe-editor' })}>
              <Plus size={16} /> Ny oppskrift
            </button>
          </div>
        </div>
      ) : (
        <div className="recipe-grid">
          {recentRecipes.map((recipe) => (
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

      {/* Cookbooks Preview */}
      {books.length > 0 && (
        <>
          <div className="section-bar">
            <h2>Mine kokebøker</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate({ view: 'books' })}>
              Se alle <ArrowRight size={15} />
            </button>
          </div>
          <div className="books-grid">
            {books.slice(0, 4).map((book) => {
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
                      <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', zIndex: 1 }}>
                        {book.name}
                      </strong>
                    )}
                  </div>
                  <div className="book-card-info">
                    <div className="recipe-card-title" style={{ fontSize: '1rem' }}>
                      {book.name}
                    </div>
                    <div className="recipe-card-meta">
                      <span>{count} oppskrifter</span>
                      {book.owner && <span>{book.owner}</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export function RecipeCard({
  recipe,
  category,
  isFavorite,
  onToggleFavorite,
  onOpen,
}: {
  recipe: Recipe;
  category?: { id: string; name: string; icon: string };
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onOpen: () => void;
}) {
  return (
    <div className="recipe-card" role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <div className="recipe-card-media">
        {recipe.images[0] ? (
          <img
            src={recipe.images[0]}
            alt={recipe.name}
            loading="lazy"
            style={{
              transform: recipe.imageRotations?.[0] ? `rotate(${recipe.imageRotations[0]}deg)` : undefined,
            }}
          />
        ) : (
          <span className="recipe-card-placeholder">{category?.icon || '📖'}</span>
        )}
        <button
          type="button"
          className={`recipe-card-fav ${isFavorite ? 'active' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          aria-label={isFavorite ? 'Fjern favoritt' : 'Merk som favoritt'}
        >
          <Star size={16} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="recipe-card-body">
        <div className="recipe-card-title">{recipe.name}</div>
        <div className="recipe-card-meta">
          {category && (
            <span>
              {category.icon} {category.name}
            </span>
          )}
          {recipe.source && <span>{recipe.source}</span>}
          {recipe.prepTime && <span>{recipe.prepTime} min</span>}
        </div>
        {(recipe.tags.length > 0 || recipe.aiGenerated) && (
          <div className="tag-list">
            {recipe.aiGenerated && <span className="tag ai">AI-skannet</span>}
            {recipe.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
