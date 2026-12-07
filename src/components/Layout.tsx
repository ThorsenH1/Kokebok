import React, { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Clock,
  Globe,
  Home,
  Package,
  Scale,
  ScanLine,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useTimer } from '../contexts/TimerContext';
import { AiChatDock } from './AiChatDock';
import { TimerModal } from './TimerModal';
import { UnitConverterModal } from './UnitConverterModal';
import type { AppRoute } from '../types';

interface LayoutProps {
  route: AppRoute;
  chatOpen: boolean;
  chatWidth: number;
  chatPrefill: string;
  onConsumeChatPrefill: () => void;
  onToggleChat: (open: boolean) => void;
  onResizeChat: (width: number) => void;
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

export function Layout({
  route,
  chatOpen,
  chatWidth,
  chatPrefill,
  onConsumeChatPrefill,
  onToggleChat,
  onResizeChat,
  onNavigate,
  children,
}: LayoutProps) {
  const { aiAgentOnline, isAiOwner, unreadSocialCount, toasts, dismissToast } = useData();
  const timer = useTimer();
  const [converterOpen, setConverterOpen] = useState(false);

  const isActive = (views: AppRoute['view'][]) => views.includes(route.view);

  return (
    <div
      className={`app-shell ${chatOpen ? 'chat-docked' : ''}`}
      style={{ '--ai-dock-width': `${chatWidth}px` } as React.CSSProperties}
    >
      {/* Desktop Navigation Rail (auto-compacts cleanly when AI Chat Dock is open -> zero overlap!) */}
      <aside className={`sidebar ${chatOpen ? 'compact' : ''}`} aria-label="Hovednavigasjon">
        <button
          type="button"
          className="sidebar-brand"
          onClick={() => onNavigate({ view: 'dashboard' })}
          title="Familiens Kokebok"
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
            title="Hjem"
          >
            <Home size={18} />
            <span>Hjem</span>
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['recipes', 'recipe-detail', 'recipe-editor']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'recipes' })}
            title="Oppskrifter"
          >
            <UtensilsCrossed size={18} />
            <span>Oppskrifter</span>
          </button>

          <button
            type="button"
            className={`nav-item ai-highlight ${isActive(['ai-scanner']) ? 'active-ai' : ''}`}
            onClick={() => onNavigate({ view: 'ai-scanner' })}
            title="AI-skanner"
          >
            <ScanLine size={18} />
            <span>AI-skanner</span>
            <span
              className={`status-dot sidebar-hide-compact ${aiAgentOnline ? 'online' : 'offline'}`}
              style={{ marginLeft: 'auto' }}
            />
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['matprat']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'matprat' })}
            title="Hent fra MatPrat.no"
          >
            <Globe size={18} />
            <span>MatPrat</span>
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['books', 'book-detail', 'book-editor']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'books' })}
            title="Kokebøker"
          >
            <BookOpen size={18} />
            <span>Kokebøker</span>
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['planner']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'planner', tab: 'mealplan' })}
            title="Ukemeny & Handleliste"
          >
            <CalendarDays size={18} />
            <span>Plan & Handel</span>
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['pantry']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'pantry' })}
            title="Matkammer"
          >
            <Package size={18} />
            <span>Matkammer</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className={`nav-item ${chatOpen ? 'active' : ''}`}
            onClick={() => onToggleChat(!chatOpen)}
            title={chatOpen ? 'Minimer Kjøkken-AI' : 'Åpne Kjøkken-AI Chat'}
          >
            <Sparkles size={18} />
            <span>Kjøkken-AI</span>
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['friends']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'friends' })}
            title="Venner & Deling"
          >
            <Users size={18} />
            <span>Venner</span>
            {unreadSocialCount > 0 && <span className="nav-badge">{unreadSocialCount}</span>}
          </button>

          {isAiOwner && (
            <button
              type="button"
              className={`nav-item ${isActive(['admin']) ? 'active' : ''}`}
              onClick={() => onNavigate({ view: 'admin' })}
              title="Admin (AI-tilgang & forbruk)"
            >
              <ShieldCheck size={18} />
              <span>Admin</span>
            </button>
          )}

          <button type="button" className="nav-item" onClick={() => setConverterOpen(true)} title="Måleomregner (dl ↔ gram)">
            <Scale size={18} />
            <span>dl ↔ g</span>
          </button>

          <button type="button" className="nav-item" onClick={timer.openModal} title="Koketimer">
            <Clock size={18} />
            <span>Timer</span>
            {timer.secondsLeft > 0 && (
              <span className="nav-badge tabular sidebar-hide-compact" style={{ background: 'var(--accent)' }}>
                {timer.formattedTime}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`nav-item ${isActive(['settings']) ? 'active' : ''}`}
            onClick={() => onNavigate({ view: 'settings' })}
            title="Innstillinger"
          >
            <Settings size={18} />
            <span>Innstillinger</span>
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
              onClick={() => onNavigate({ view: 'matprat' })}
              aria-label="Hent fra MatPrat"
              title="MatPrat.no"
            >
              <Globe size={18} />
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
            {isAiOwner && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => onNavigate({ view: 'admin' })}
                aria-label="Admin"
                title="Admin"
              >
                <ShieldCheck size={18} />
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={() => setConverterOpen(true)}
              aria-label="Måleomregner"
              title="Måleomregner (dl ↔ gram)"
            >
              <Scale size={18} />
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

      {/* Docked Right Kjøkken-AI Panel (integrated in flex flow — zero overlap!) OR Floating Circle */}
      <AiChatDock
        open={chatOpen}
        width={chatWidth}
        prefillPrompt={chatPrefill}
        onConsumePrefill={onConsumeChatPrefill}
        onClose={() => onToggleChat(false)}
        onOpen={() => onToggleChat(true)}
        onResize={onResizeChat}
        onNavigate={onNavigate}
      />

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
      <UnitConverterModal open={converterOpen} onClose={() => setConverterOpen(false)} />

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
