import {
  ArrowRight,
  BookOpen,
  ChefHat,
  Clock,
  Globe,
  MessageSquare,
  Package,
  Plus,
  Refrigerator,
  ScanLine,
  ShoppingCart,
  Sparkles,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { getExpiryStatus } from '../lib/dates';
import type { AppRoute, Recipe } from '../types';

interface DashboardViewProps {
  onNavigate: (route: AppRoute) => void;
  onOpenChat: (prefill?: string) => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 10) return 'God morgen';
  if (hour < 17) return 'God dag';
  return 'God kveld';
}

export function DashboardView({ onNavigate, onOpenChat }: DashboardViewProps) {
  const { user } = useAuth();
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

  const firstName = user?.displayName?.split(' ')[0] || 'kokk';
  const expiringItems = pantryItems.filter((item) => {
    const { status } = getExpiryStatus(item.expiryDate);
    return status === 'expired' || status === 'soon';
  });

  const openShoppingCount = shoppingList.filter((i) => !i.checked).length;
  const recentRecipes = recipes.slice(0, 6);

  // Pick a visual spotlight recipe (preferring one with a photo, then favorite, then newest)
  const spotlightRecipe =
    recipes.find((r) => favorites.includes(r.id) && r.images.length > 0) ||
    recipes.find((r) => r.images.length > 0) ||
    recipes[0] ||
    null;

  const openRandomRecipe = () => {
    if (recipes.length === 0) return;
    const pick = recipes[Math.floor(Math.random() * recipes.length)];
    onNavigate({ view: 'recipe-detail', recipeId: pick.id });
  };

  return (
    <div className="dashboard-stack">
      {/* Elevated Editorial Hero with Spotlight */}
      <section className="hero-stage">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-grid">
          <div className="hero-copy">
            <div className="ai-status-pill">
              <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
              {aiAgentOnline ? 'T3 Code Kjøkken-AI tilkoblet' : 'T3 Code AI frakoblet (kø klar)'}
            </div>
            <h1 className="hero-title">
              {getGreeting()}, {firstName}.
            </h1>
            <p className="hero-subtitle">
              Digitaliser håndskrevne familieoppskrifter, skann kjøleskapet til handlelisten, eller be Kjøkken-AI hente favoritter rett fra MatPrat.no.
            </p>

            <div className="hero-actions">
              <button
                type="button"
                className="btn hero-btn-warm"
                onClick={() => onNavigate({ view: 'ai-scanner', tab: 'recipe' })}
              >
                <ScanLine size={17} /> Skann oppskrift
              </button>
              <button
                type="button"
                className="btn hero-btn-glass"
                onClick={() => onNavigate({ view: 'ai-scanner', tab: 'fridge' })}
              >
                <Refrigerator size={17} /> Skann kjøleskap
              </button>
              <button
                type="button"
                className="btn hero-btn-glass"
                onClick={() => onOpenChat()}
              >
                <MessageSquare size={17} /> Spør Kjøkken-AI
              </button>
              <button
                type="button"
                className="btn hero-btn-glass"
                onClick={() => onNavigate({ view: 'matprat' })}
              >
                <Globe size={17} /> MatPrat.no
              </button>
            </div>
          </div>

          {/* Right Spotlight Card */}
          <div className="hero-spotlight">
            {spotlightRecipe ? (
              <div
                className="spotlight-card"
                role="button"
                tabIndex={0}
                onClick={() => onNavigate({ view: 'recipe-detail', recipeId: spotlightRecipe.id })}
                onKeyDown={(e) =>
                  e.key === 'Enter' && onNavigate({ view: 'recipe-detail', recipeId: spotlightRecipe.id })
                }
              >
                {spotlightRecipe.images[0] ? (
                  <img
                    src={spotlightRecipe.images[0]}
                    alt={spotlightRecipe.name}
                    className="spotlight-img"
                  />
                ) : (
                  <div className="spotlight-fallback">
                    <ChefHat size={44} />
                  </div>
                )}
                <div className="spotlight-overlay">
                  <span className="spotlight-badge">
                    {favorites.includes(spotlightRecipe.id) ? 'Favoritt på kjøkkenet' : 'Fra kokeboka di'}
                  </span>
                  <strong className="spotlight-name">{spotlightRecipe.name}</strong>
                  <div className="spotlight-meta">
                    {spotlightRecipe.source && <span>{spotlightRecipe.source}</span>}
                    {spotlightRecipe.prepTime && (
                      <span className="row" style={{ gap: 4 }}>
                        <Clock size={12} /> {spotlightRecipe.prepTime} min
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="spotlight-card empty-spotlight">
                <div className="spotlight-empty-inner">
                  <BookOpen size={30} />
                  <strong>Din første oppskrift</strong>
                  <span>Ta et bilde av en gammel oppskrift, eller si til Kjøkken-AI hva du vil lage i kveld.</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#FAF8F4', color: '#1A3F36', marginTop: '0.35rem' }}
                    onClick={() => onNavigate({ view: 'recipe-editor' })}
                  >
                    <Plus size={14} /> Legg inn oppskrift
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Tactile KPI Bento Strip */}
      <div className="stats-strip">
        <button type="button" className="stat-tile elevated" onClick={() => onNavigate({ view: 'recipes' })}>
          <div className="stat-icon-well pine"><UtensilsCrossed size={18} /></div>
          <div className="stat-tile-value tabular">{recipes.length}</div>
          <div className="stat-tile-label">Oppskrifter</div>
        </button>

        <button type="button" className="stat-tile elevated" onClick={() => onNavigate({ view: 'books' })}>
          <div className="stat-icon-well amber"><BookOpen size={18} /></div>
          <div className="stat-tile-value tabular">{books.length}</div>
          <div className="stat-tile-label">Kokebøker</div>
        </button>

        <button
          type="button"
          className="stat-tile elevated"
          onClick={() => onNavigate({ view: 'planner', tab: 'shopping' })}
        >
          <div className="stat-icon-well slate"><ShoppingCart size={18} /></div>
          <div className="stat-tile-value tabular">{openShoppingCount}</div>
          <div className="stat-tile-label">På handlelisten</div>
        </button>

        <button type="button" className="stat-tile elevated" onClick={() => onNavigate({ view: 'pantry' })}>
          <div className={`stat-icon-well ${expiringItems.length > 0 ? 'danger' : 'pine'}`}>
            <Package size={18} />
          </div>
          <div className="stat-tile-value tabular">{pantryItems.length}</div>
          <div className="stat-tile-label">
            I kjøleskapet{expiringItems.length > 0 ? ` • ${expiringItems.length} utløper` : ''}
          </div>
        </button>
      </div>

      {/* Quick Utility Strip */}
      <div className="row" style={{ gap: '0.55rem' }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onNavigate({ view: 'recipe-editor' })}
        >
          <Plus size={15} /> Ny oppskrift
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onNavigate({ view: 'book-editor' })}
        >
          <BookOpen size={15} /> Ny kokebok
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onNavigate({ view: 'recipes', favoritesOnly: true })}
        >
          <Star size={15} /> Favoritter ({favorites.length})
        </button>
        {recipes.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={openRandomRecipe}>
            <Sparkles size={15} /> Overrask meg
          </button>
        )}
      </div>

      {/* Categories */}
      <section>
        <div className="section-bar" style={{ marginTop: '0.5rem' }}>
          <h2>Utforsk etter kategori</h2>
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
                {count > 0 && <span className="chip-count tabular">{count}</span>}
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Recipes */}
      <section>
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
            <p>
              Skann et oppskriftsbilde, hent en klassiker fra MatPrat.no, eller be Kjøkken-AI på venstre side legge inn en oppskrift for deg.
            </p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={() => onNavigate({ view: 'ai-scanner' })}>
                <ScanLine size={16} /> Skann med AI
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate({ view: 'matprat' })}>
                <Globe size={16} /> Hent fra MatPrat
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
      </section>

      {/* Heirloom Cookbooks */}
      {books.length > 0 && (
        <section>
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
                    <div className="book-cover-scrim" />
                    <strong className="book-cover-title">{book.name}</strong>
                  </div>
                  <div className="book-card-info">
                    <div className="recipe-card-meta">
                      <span>{count} oppskrifter</span>
                      {book.owner && <span>{book.owner}</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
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
    <div
      className="recipe-card"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
    >
      <div className="recipe-card-media">
        {recipe.images[0] ? (
          <img
            src={recipe.images[0]}
            alt={recipe.name}
            loading="lazy"
            style={{
              transform: recipe.imageRotations?.[0]
                ? `rotate(${recipe.imageRotations[0]}deg)`
                : undefined,
            }}
          />
        ) : (
          <span className="recipe-card-placeholder">{category?.icon || '📖'}</span>
        )}
        {category && (
          <span className="recipe-card-cat-pill">
            {category.icon} {category.name}
          </span>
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
          {recipe.source && <span>{recipe.source}</span>}
          {recipe.prepTime && <span>{recipe.prepTime} min</span>}
          {recipe.servings && <span>{recipe.servings} porsj.</span>}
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
