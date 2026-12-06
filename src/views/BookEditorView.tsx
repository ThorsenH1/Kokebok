import React, { useRef, useState } from 'react';
import { ArrowLeft, Save, Upload, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { saveCookbook } from '../lib/firestore';
import { compressImageToBudget, MAX_COVER_IMAGE_BYTES } from '../lib/images';
import type { AppRoute } from '../types';

interface BookEditorViewProps {
  bookId?: string;
  onNavigate: (route: AppRoute) => void;
}

export function BookEditorView({ bookId, onNavigate }: BookEditorViewProps) {
  const { user } = useAuth();
  const { books, notify } = useData();
  const existing = bookId ? books.find((b) => b.id === bookId) : undefined;

  const [name, setName] = useState(existing?.name || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [owner, setOwner] = useState(existing?.owner || '');
  const [year, setYear] = useState(existing?.year || '');
  const [coverImage, setCoverImage] = useState<string | null>(existing?.coverImage || null);
  const [saving, setSaving] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);

  const handleCover = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageToBudget(file, MAX_COVER_IMAGE_BYTES);
      if (compressed) {
        setCoverImage(compressed);
        notify('Omslagsbilde lagt til', 'success');
      } else {
        notify('Bildet var for stort', 'warning');
      }
    } catch {
      notify('Kunne ikke behandle omslagsbildet', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      notify('Kokeboken må ha et navn', 'error');
      return;
    }

    setSaving(true);
    try {
      const savedId = await saveCookbook(
        user.uid,
        {
          name: name.trim(),
          description: description.trim(),
          owner: owner.trim(),
          year: year.trim(),
          coverImage,
        },
        existing?.id
      );
      notify(existing ? 'Kokebok oppdatert' : 'Kokebok opprettet', 'success');
      onNavigate({ view: 'book-detail', bookId: savedId });
    } catch {
      notify('Kunne ikke lagre kokeboken', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <header className="page-header">
        <div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ paddingLeft: 0, marginBottom: '0.35rem' }}
            onClick={() => onNavigate(existing ? { view: 'book-detail', bookId: existing.id } : { view: 'books' })}
          >
            <ArrowLeft size={16} /> Avbryt
          </button>
          <h1>{existing ? 'Rediger kokebok' : 'Ny kokebok'}</h1>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="card card-pad stack" style={{ maxWidth: 640 }}>
        <div className="field">
          <label htmlFor="b-name">Bokens navn *</label>
          <input
            id="b-name"
            className="input"
            required
            placeholder="F.eks. Oldemors kokebok"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="b-owner">Opprinnelig eier / forfatter</label>
            <input
              id="b-owner"
              className="input"
              placeholder="F.eks. Oldemor Kari"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="b-year">Tidsperiode / år</label>
            <input
              id="b-year"
              className="input"
              placeholder="F.eks. 1945–1970"
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="b-desc">Beskrivelse</label>
          <textarea
            id="b-desc"
            className="textarea"
            rows={3}
            placeholder="Kort om boken og historien bak..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="field">
          <label>Omslagsbilde (valgfritt)</label>
          <div className="row">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> Last opp omslag
            </button>
            {coverImage && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCoverImage(null)}>
                <X size={15} /> Fjern
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              handleCover(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {coverImage && (
            <img
              src={coverImage}
              alt="Omslag"
              style={{ width: 140, height: 180, objectFit: 'cover', borderRadius: 10, marginTop: '0.5rem' }}
            />
          )}
        </div>

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Lagrer...' : 'Lagre kokebok'}
          </button>
        </div>
      </form>
    </div>
  );
}
