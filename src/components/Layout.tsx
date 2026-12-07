import React from 'react';
import {
  BookOpen,
  CalendarDays,
  Clock,
  Globe,
  Home,
  MessageSquare,
  Package,
  ScanLine,
  Settings,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useTimer } from '../contexts/TimerContext';
import { TimerModal } from './TimerModal';
import type { AppRoute } from '../types';

interface LayoutProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

export function Layout({ route, onNavigate, children }: LayoutProps) {
  const { aiAgentOnline, unreadSocialCount, toasts, dismissToast } = useData();
  const timer = useTimer();

  const isActive = (views: AppRoute['view'][]) => views.includes(route.view);

  return (
    <div className="app-shell">
      {/* Desktop Sidebar Rail */}
      <aside className="sidebar" aria-label="Hovednavigasjon">
        <button
          type="button"
          className="sidebar-brand"
          onClick={() => onNavigate({ view: 'dashboard' })}
        >
          <span className="sidebar-brand-icon">
            <BookOpen size={18} />
          </span>
          <span className="sidebar-brand-title">Familiens Kokebok</span>
        </button>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`nav-item ${isActive(['dashboard']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'dashboard' })}
          >
            <Home size={18} /> Hjem
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['recipes', 'recipe-detail', 'recipe-editor']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'recipes' })}
          >
            <UtensilsCrossed size={18} /> Oppskrifter
          </button>

          <button
            type="button"
            className={`nav-item ai-highlight`}
            onClick={() => onNavigate({ view: 'ai-scanner' })}
          >
            <ScanLine size={18} />
            <span>AI-skanner</span>
            <span
              className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`}
              style={{ marginLeft: 'auto' }}
              title={aiAgentOnline ? 'T3 Code AI tilkoblet' : 'T3 Code AI frakoblet (kø)'}
            />
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['ai-chat']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'ai-chat' })}
          >
            <MessageSquare size={18} /> Kjøkken-AI Chat
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['matprat']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'matprat' })}
          >
            <Globe size={18} /> Hent fra MatPrat
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['books', 'book-detail', 'book-editor']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'books' })}
          >
            <BookOpen size={18} /> Kokebøker
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['planner']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'planner', tab: 'mealplan' })}
          >
            <CalendarDays size={18} /> Ukemeny & Handel
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['pantry']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'pantry' })}
          >
            <Package size={18} /> Matkammer
          </button>
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className={`nav-item ${isActive(['friends']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'friends' })}
          >
            <Users size={18} /> Venner & Deling
            {unreadSocialCount > 0 && <span className="nav-badge">{unreadSocialCount}</span>}
          </button>

          <button type="button" className="nav-item" onClick={timer.openModal}>
            <Clock size={18} /> Koketimer
            {timer.secondsLeft > 0 && (
              <span className="nav-badge tabular" style={{ background: 'var(--accent)' }}>
                {timer.formattedTime}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['settings']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'settings' })}
          >
            <Settings size={18} /> Innstillinger
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="mobile-header">
          <button
            type="button"
            className="sidebar-brand"
            style={{ padding: 0 }}
            onClick={() => onNavigate({ view: 'dashboard' })}
          >
            <span className="sidebar-brand-icon" style={{ width: 30, height: 30 }}>
              <BookOpen size={16} />
            </span>
            <span className="sidebar-brand-title" style={{ fontSize: '1rem' }}>
              Kokebok
            </span>
          </button>

          <div className="mobile-header-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => onNavigate({ view: 'ai-chat' })}
              aria-label="Kjøkken-AI Chat"
              title="Kjøkken-AI Chat"
            >
              <MessageSquare size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onNavigate({ view: 'pantry' })}
              aria-label="Matkammer"
              title="Matkammer"
            >
              <Package size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onNavigate({ view: 'friends' })}
              aria-label="Venner og deling"
            >
              <Users size={18} />
              {unreadSocialCount > 0 && <span className="dot-badge">{unreadSocialCount}</span>}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={timer.openModal}
              aria-label="Koketimer"
            >
              <Clock size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onNavigate({ view: 'settings' })}
              aria-label="Innstillinger"
            >
              <Settings size={18} />
            </button>
          </div>
        </header>

        <main className="page-container">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Mobilnavigasjon">
        <button
          type="button"
          className={`bottom-nav-btn ${isActive(['dashboard']) ? 'active' : ''}`}
          onClick={() => onNavigate({ view: 'dashboard' })}
        >
          <Home size={20} />
          <span>Hjem</span>
        </button>

        <button
          type="button"
          className={`bottom-nav-btn ${isActive(['recipes', 'recipe-detail', 'recipe-editor']) ? 'active' : ''}`}
          onClick={() => onNavigate({ view: 'recipes' })}
        >
          <UtensilsCrossed size={20} />
          <span>Oppskrifter</span>
        </button>

        <button
          type="button"
          className="bottom-nav-btn primary-fab"
          onClick={() => onNavigate({ view: 'ai-scanner' })}
        >
          <ScanLine size={20} />
          <span>AI Skann</span>
        </button>

        <button
          type="button"
          className={`bottom-nav-btn ${isActive(['books', 'book-detail', 'book-editor']) ? 'active' : ''}`}
          onClick={() => onNavigate({ view: 'books' })}
        >
          <BookOpen size={20} />
          <span>Bøker</span>
        </button>

        <button
          type="button"
          className={`bottom-nav-btn ${isActive(['planner']) ? 'active' : ''}`}
          onClick={() => onNavigate({ view: 'planner', tab: 'mealplan' })}
        >
          <CalendarDays size={20} />
          <span>Plan</span>
        </button>
      </nav>

      {/* Floating Running Timer */}
      {(timer.running || timer.secondsLeft > 0) && !timer.isOpen && (
        <button
          type="button"
          className="floating-timer tabular"
          onClick={timer.openModal}
          aria-label="Åpne koketimer"
        >
          <Clock size={16} />
          {timer.formattedTime}
        </button>
      )}

      <TimerModal />

      {/* Toast Notifications */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            <span>{t.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              style={{ border: 'none', background: 'transparent', color: 'inherit', padding: 0 }}
              aria-label="Lukk varsel"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
