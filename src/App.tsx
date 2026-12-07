import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import { TimerProvider } from './contexts/TimerContext';
import { Layout } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './views/DashboardView';
import { RecipesView } from './views/RecipesView';
import { RecipeDetailView } from './views/RecipeDetailView';
import { RecipeEditorView } from './views/RecipeEditorView';
import { AiScannerView } from './views/AiScannerView';
import { AiChatView } from './views/AiChatView';
import { MatpratView } from './views/MatpratView';
import { BooksView } from './views/BooksView';
import { BookDetailView } from './views/BookDetailView';
import { BookEditorView } from './views/BookEditorView';
import { PlannerShoppingView } from './views/PlannerShoppingView';
import { PantryView } from './views/PantryView';
import { FriendsView } from './views/FriendsView';
import { SettingsView } from './views/SettingsView';
import type { AppRoute } from './types';

function AuthenticatedApp() {
  const { user, loading } = useAuth();
  const [route, setRoute] = useState<AppRoute>({ view: 'dashboard' });

  const navigate = (next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  if (loading) {
    return (
      <div className="loading-screen">
        <div>
          <Loader2 size={32} className="spin" style={{ color: 'var(--accent)', margin: '0 auto 0.75rem' }} />
          <div>Laster Familiens Kokebok...</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  return (
    <Layout route={route} onNavigate={navigate}>
      {route.view === 'dashboard' && <DashboardView onNavigate={navigate} />}
      {route.view === 'recipes' && (
        <RecipesView
          key={`${route.categoryId || ''}-${route.favoritesOnly ? 'fav' : ''}`}
          initialCategory={route.categoryId}
          initialFavoritesOnly={route.favoritesOnly}
          onNavigate={navigate}
        />
      )}
      {route.view === 'recipe-detail' && (
        <RecipeDetailView recipeId={route.recipeId} onNavigate={navigate} />
      )}
      {route.view === 'recipe-editor' && (
        <RecipeEditorView
          recipeId={route.recipeId}
          prefill={route.prefill}
          onNavigate={navigate}
        />
      )}
      {route.view === 'ai-scanner' && (
        <AiScannerView
          key={`${route.tab || 'recipe'}-${route.bookId || ''}`}
          initialBookId={route.bookId}
          initialTab={route.tab}
          onNavigate={navigate}
        />
      )}
      {route.view === 'ai-chat' && (
        <AiChatView
          key={route.initialPrompt || 'chat'}
          initialPrompt={route.initialPrompt}
          onNavigate={navigate}
        />
      )}
      {route.view === 'matprat' && (
        <MatpratView initialBookId={route.bookId} onNavigate={navigate} />
      )}
      {route.view === 'books' && <BooksView onNavigate={navigate} />}
      {route.view === 'book-detail' && (
        <BookDetailView bookId={route.bookId} onNavigate={navigate} />
      )}
      {route.view === 'book-editor' && (
        <BookEditorView bookId={route.bookId} onNavigate={navigate} />
      )}
      {route.view === 'planner' && (
        <PlannerShoppingView initialTab={route.tab} onNavigate={navigate} />
      )}
      {route.view === 'pantry' && <PantryView onNavigate={navigate} />}
      {route.view === 'friends' && <FriendsView onNavigate={navigate} />}
      {route.view === 'settings' && <SettingsView />}
    </Layout>
  );
}

export function App() {
  return (
    <AuthProvider>
      <DataProvider>
        <TimerProvider>
          <AuthenticatedApp />
        </TimerProvider>
      </DataProvider>
    </AuthProvider>
  );
}

export default App;
