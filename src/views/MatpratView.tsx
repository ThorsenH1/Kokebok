import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { createMatpratImportJob, createMatpratSearchJob } from '../lib/firestore';
import type { AppRoute } from '../types';

interface MatpratViewProps {
  initialBookId?: string;
  onNavigate: (route: AppRoute) => void;
}

const POPULAR_SEARCHES = [
  'Kjøttkaker',
  'Lasagne',
  'Fiskegrateng',
  'Kanelboller',
  'Vafler',
  'Fiskesuppe',
  'Taco',
  'Sjokoladekake',
  'Pannekaker',
  'Lapskaus',
];

export function MatpratView({ initialBookId = '', onNavigate }: MatpratViewProps) {
  const { user } = useAuth();
  const { books, aiJobs, aiAgentOnline, notify } = useData();

  const [query, setQuery] = useState('');
  const [directUrl, setDirectUrl] = useState('');
  const [bookId, setBookId] = useState(initialBookId);
  const [activeSearchJobId, setActiveSearchJobId] = useState<string | null>(null);
  const [importingUrl, setImportingUrl] = useState<string | null>(null);

  const searchJob = useMemo(() => {
    if (activeSearchJobId) {
      return aiJobs.find((j) => j.id === activeSearchJobId) || null;
    }
    return aiJobs.find((j) => j.jobType === 'matprat_search') || null;
  }, [aiJobs, activeSearchJobId]);

  const recentImports = useMemo(
    () => aiJobs.filter((j) => j.jobType === 'matprat_import').slice(0, 6),
    [aiJobs]
  );

  const runSearch = async (term: string) => {
    if (!user?.email) return;
    const clean = term.trim();
    if (!clean) return;
    setQuery(clean);
    try {
      const id = await createMatpratSearchJob({
        uid: user.uid,
        userEmail: user.email,
        query: clean,
      });
      setActiveSearchJobId(id);
    } catch {
      notify('Kunne ikke starte MatPrat-søk', 'error');
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  const handleImportUrl = async (url: string) => {
    if (!user?.email) return;
    const clean = url.trim();
    if (!clean) return;
    setImportingUrl(clean);
    try {
      await createMatpratImportJob({
        uid: user.uid,
        userEmail: user.email,
        url: clean,
        bookId: bookId || null,
      });
      notify('Henter oppskriften fra MatPrat.no...', 'info');
      if (clean === directUrl.trim()) setDirectUrl('');
    } catch {
      notify('Kunne ikke starte import fra MatPrat.no', 'error');
    } finally {
      setImportingUrl(null);
    }
  };

  const isSearching =
    searchJob && (searchJob.status === 'pending' || searchJob.status === 'processing');

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Hent fra MatPrat.no</h1>
          <p className="page-subtitle">
            Søk blant over 4 500 norske MatPrat-oppskrifter og importer direkte med 1 klikk — bruker null AI-kvote.
          </p>
        </div>

        <div className="ai-status-pill light" style={{ marginBottom: 0 }}>
          <span className={`status-dot ${aiAgentOnline ? 'online' : 'offline'}`} />
          {aiAgentOnline ? 'Lokal bro klar' : 'Lokal bro frakoblet'}
        </div>
      </header>

      {/* Search Card */}
      <form onSubmit={handleSearchSubmit} className="card card-pad stack">
        <div className="row">
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              className="input"
              placeholder="Søk på MatPrat.no (f.eks. kjøttkaker, lasagne, fiskegrateng)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={!query.trim() || Boolean(isSearching)}>
            {isSearching ? <Loader2 size={16} className="spin" /> : <Search size={16} />}
            Søk
          </button>
        </div>

        <div className="chip-row">
          {POPULAR_SEARCHES.map((term) => (
            <button
              key={term}
              type="button"
              className="chip"
              onClick={() => runSearch(term)}
            >
              {term}
            </button>
          ))}
        </div>

        {books.length > 0 && (
          <div className="row" style={{ paddingTop: '0.35rem', borderTop: '1px solid var(--border)' }}>
            <label htmlFor="mp-book" style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
              Importer til kokebok:
            </label>
            <select
              id="mp-book"
              className="select"
              style={{ width: 'auto', minWidth: 200 }}
              value={bookId}
              onChange={(e) => setBookId(e.target.value)}
            >
              <option value="">Ingen bestemt bok</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </form>

      {/* Direct URL Paste */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleImportUrl(directUrl);
        }}
        className="card card-pad stack-sm"
      >
        <label htmlFor="mp-url" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
          <Link2 size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Eller lim inn en MatPrat.no-lenke direkte
        </label>
        <div className="row">
          <input
            id="mp-url"
            type="url"
            className="input"
            style={{ flex: 1 }}
            placeholder="https://www.matprat.no/oppskrifter/tradisjon/..."
            value={directUrl}
            onChange={(e) => setDirectUrl(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={!directUrl.trim() || importingUrl !== null}
          >
            <Download size={15} /> Importer lenke
          </button>
        </div>
      </form>

      {/* Search Results */}
      {searchJob && (
        <section className="stack-sm">
          <div className="row-between">
            <h2 style={{ fontSize: '1.15rem' }}>
              Søkeresultater{searchJob.matpratQuery ? ` for «${searchJob.matpratQuery}»` : ''}
            </h2>
            {isSearching && (
              <span className="row field-hint">
                <Loader2 size={14} className="spin" /> Søker...
              </span>
            )}
          </div>

          {searchJob.status === 'failed' ? (
            <div className="card card-pad" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
              {searchJob.error || 'Søket feilet'}
            </div>
          ) : searchJob.status === 'completed' && (searchJob.matpratResults?.length || 0) === 0 ? (
            <div className="empty-state">
              <Globe size={30} style={{ color: 'var(--ink-muted)' }} />
              <h3>Ingen treff på MatPrat.no</h3>
              <p>Prøv et enklere eller kortere søkeord, f.eks. «laks», «gryte» eller «boller».</p>
            </div>
          ) : searchJob.matpratResults && searchJob.matpratResults.length > 0 ? (
            <div className="card">
              {searchJob.matpratResults.map((res) => {
                const importedJob = recentImports.find(
                  (j) => j.matpratUrl === res.url && j.status === 'completed' && j.recipeId
                );
                const pendingJob = recentImports.find(
                  (j) =>
                    j.matpratUrl === res.url &&
                    (j.status === 'pending' || j.status === 'processing')
                );
                return (
                  <div key={res.url} className="shopping-row">
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div style={{ fontWeight: 600 }}>{res.title}</div>
                      <div className="row" style={{ gap: '0.5rem', marginTop: '0.1rem' }}>
                        <span className="tag">{res.section}</span>
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noreferrer"
                          className="field-hint"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          Åpne på MatPrat <ExternalLink size={12} />
                        </a>
                      </div>
                    </div>

                    {importedJob?.recipeId ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          onNavigate({ view: 'recipe-detail', recipeId: importedJob.recipeId! })
                        }
                      >
                        Åpne i kokeboka <ArrowRight size={14} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={Boolean(pendingJob) || importingUrl === res.url}
                        onClick={() => handleImportUrl(res.url)}
                      >
                        {pendingJob || importingUrl === res.url ? (
                          <>
                            <Loader2 size={14} className="spin" /> Importerer...
                          </>
                        ) : (
                          <>
                            <Download size={14} /> Importer
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      )}

      {/* Recent MatPrat Imports */}
      {recentImports.length > 0 && (
        <section className="stack-sm">
          <h2 style={{ fontSize: '1.15rem' }}>Nylig importert fra MatPrat.no</h2>
          {recentImports.map((job) => (
            <div key={job.id} className="card card-pad row-between">
              <div className="row">
                {job.status === 'completed' && <CheckCircle2 size={17} style={{ color: 'var(--success)' }} />}
                {(job.status === 'pending' || job.status === 'processing') && (
                  <Loader2 size={17} className="spin" style={{ color: 'var(--accent)' }} />
                )}
                {job.status === 'failed' && <ShieldAlert size={17} style={{ color: 'var(--danger)' }} />}
                <div>
                  <strong>{job.result?.name || job.matpratUrl || 'MatPrat-oppskrift'}</strong>
                  <div className="field-hint">
                    {job.status === 'failed' ? job.error : job.progress}
                  </div>
                </div>
              </div>
              {job.status === 'completed' && job.recipeId && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onNavigate({ view: 'recipe-detail', recipeId: job.recipeId! })}
                >
                  Åpne oppskrift <ArrowRight size={14} />
                </button>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
