import { useCallback, useState } from 'react';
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
import { AdminView } from './views/AdminView';
import { SettingsView } from './views/SettingsView';
import type { AppRoute } from './types';

const CHAT_OPEN_KEY = 'kokebok_ai_dock_open_v6';
const CHAT_WIDTH_KEY = 'kokebok_ai_dock_width_v6';
const DEFAULT_CHAT_WIDTH = 365;

function getInitialChatWidth(): number {
  try {
    const saved = Number(localStorage.getItem(CHAT_WIDTH_KEY));
    if (Number.isFinite(saved) && saved >= 270 && saved <= 660) return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_CHAT_WIDTH;
}

function getInitialChatOpen(): boolean {
  try {
    const saved = localStorage.getItem(CHAT_OPEN_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return typeof window !== 'undefined' && window.innerWidth >= 1180;
}

function AuthenticatedApp() {
  const { user, loading } = useAuth();
  const [route, setRoute] = useState<AppRoute>({ view: 'dashboard' });
  const [chatOpen, setChatOpen] = useState<boolean>(getInitialChatOpen);
  const [chatWidth, setChatWidth] = useState<number>(getInitialChatWidth);
  const [chatPrefill, setChatPrefill] = useState('');

  const handleToggleChat = useCallback((next: boolean) => {
    setChatOpen(next);
    try {
      localStorage.setItem(CHAT_OPEN_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleResizeChat = useCallback((nextWidth: number) => {
    const clamped = Math.round(Math.min(660, Math.max(270, nextWidth)));
    setChatWidth(clamped);
    try {
      localStorage.setItem(CHAT_WIDTH_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const openChatWithPrompt = useCallback(
    (prefill?: string) => {
      if (prefill) setChatPrefill(prefill);
      handleToggleChat(true);
    },
    [handleToggleChat]
  );

  const navigate = (next: AppRoute) => {
    if (next.view === 'ai-chat') {
      openChatWithPrompt(next.initialPrompt);
      return;
    }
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
    <Layout
      route={route}
      chatOpen={chatOpen}
      chatWidth={chatWidth}
      chatPrefill={chatPrefill}
      onConsumeChatPrefill={() => setChatPrefill('')}
      onToggleChat={handleToggleChat}
      onResizeChat={handleResizeChat}
      onNavigate={navigate}
    >
      {route.view === 'dashboard' && (
        <DashboardView onNavigate={navigate} onOpenChat={openChatWithPrompt} />
      )}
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
      {route.view === 'admin' && <AdminView />}
      {route.view === 'settings' && <SettingsView onNavigate={navigate} />}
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
