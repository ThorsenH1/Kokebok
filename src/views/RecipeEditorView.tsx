import React, { useRef, useState } from 'react';
import { ArrowLeft, Camera, Save, ScanLine, Upload, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { saveRecipe } from '../lib/firestore';
import { compressImageToBudget, getTotalImageBytes, MAX_RECIPE_IMAGE_BYTES } from '../lib/images';
import type { AppRoute, RecipeInput } from '../types';

interface RecipeEditorViewProps {
  recipeId?: string;
  prefill?: Partial<RecipeInput>;
  onNavigate: (route: AppRoute) => void;
}

export function RecipeEditorView({ recipeId, prefill, onNavigate }: RecipeEditorViewProps) {
  const { user } = useAuth();
  const { recipes, books, categories, notify } = useData();

  const existing = recipeId ? recipes.find((r) => r.id === recipeId) : undefined;
  const initial = existing || prefill;

  const [name, setName] = useState(initial?.name || '');
  const [category, setCategory] = useState(initial?.category || '');
  const [bookId, setBookId] = useState(initial?.bookId || '');
  const [source, setSource] = useState(initial?.source || '');
  const [ingredients, setIngredients] = useState(initial?.ingredients || '');
  const [instructions, setInstructions] = useState(initial?.instructions || '');
  const [servings, setServings] = useState(initial?.servings || '');
  const [prepTime, setPrepTime] = useState(initial?.prepTime || '');
  const [notes, setNotes] = useState(initial?.notes || '');
  const [tagsText, setTagsText] = useState(initial?.tags ? initial.tags.join(', ') : '');
  const [images, setImages] = useState<string[]>(initial?.images || []);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    let currentImages = [...images];
    let added = 0;

    for (const file of Array.from(fileList)) {
      const remaining = MAX_RECIPE_IMAGE_BYTES - getTotalImageBytes(currentImages);
      if (remaining < 45_000) {
        notify('Maks bildekapasitet nådd for denne oppskriften', 'warning');
        break;
      }
      try {
        const compressed = await compressImageToBudget(file, remaining);
        if (compressed) {
          currentImages = [...currentImages, compressed];
          added++;
        } else {
          notify(`Bildet "${file.name}" var for stort til å komprimeres`, 'warning');
        }
      } catch {
        notify(`Kunne ikke behandle "${file.name}"`, 'error');
      }
    }

    if (added > 0) {
      setImages(currentImages);
      notify(`${added} bilde${added > 1 ? 'r' : ''} lagt til`, 'success');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      notify('Oppskriften må ha et navn', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload: RecipeInput = {
        name: name.trim(),
        category,
        bookId: bookId || null,
        source: source.trim(),
        ingredients: ingredients.trim(),
        instructions: instructions.trim(),
        servings: servings.trim(),
        prepTime: prepTime.trim(),
        notes: notes.trim(),
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        images,
        imageRotations: existing?.imageRotations,
        aiGenerated: existing?.aiGenerated || prefill?.aiGenerated,
      };

      const savedId = await saveRecipe(user.uid, payload, existing?.id);
      notify(existing ? 'Endringer lagret' : 'Oppskrift lagret i kokeboka', 'success');
      onNavigate({ view: 'recipe-detail', recipeId: savedId });
    } catch {
      notify('Kunne ikke lagre oppskriften', 'error');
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
            style={{ marginBottom: '0.35rem', paddingLeft: 0 }}
            onClick={() =>
              existing
                ? onNavigate({ view: 'recipe-detail', recipeId: existing.id })
                : onNavigate({ view: 'recipes' })
            }
          >
            <ArrowLeft size={16} /> Avbryt
          </button>
          <h1>{existing ? 'Rediger oppskrift' : 'Ny oppskrift'}</h1>
        </div>
        {!existing && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate({ view: 'ai-scanner', bookId: bookId || undefined })}
          >
            <ScanLine size={16} /> Skann fra bilde med AI i stedet
          </button>
        )}
      </header>

      <form onSubmit={handleSubmit} className="card card-pad stack" style={{ maxWidth: 780 }}>
        <div className="field">
          <label htmlFor="r-name">Oppskriftsnavn *</label>
          <input
            id="r-name"
            className="input"
            required
            placeholder="F.eks. Bestemors kjøttkaker"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="r-cat">Kategori</label>
            <select
              id="r-cat"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Velg kategori...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="r-book">Kokebok (valgfritt)</label>
            <select
              id="r-book"
              className="select"
              value={bookId}
              onChange={(e) => setBookId(e.target.value)}
            >
              <option value="">Ingen kokebok valgt</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="r-source">Kilde / Fra hvem</label>
            <input
              id="r-source"
              className="input"
              placeholder="F.eks. Oldemor Kari, ca. 1955"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="r-servings">Porsjoner</label>
              <input
                id="r-servings"
                className="input"
                placeholder="4"
                value={servings}
                onChange={(e) => setServings(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="r-time">Tid (min)</label>
              <input
                id="r-time"
                className="input"
                placeholder="45"
                value={prepTime}
                onChange={(e) => setPrepTime(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="field">
          <label>Originalbilder / matbilder</label>
          <p className="field-hint">
            Ta vare på bildet av den håndskrevne oppskriften eller retten ({Math.round(getTotalImageBytes(images) / 1024)} / {Math.round(MAX_RECIPE_IMAGE_BYTES / 1024)} KB brukt)
          </p>
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} /> Last opp bilder
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera size={15} /> Ta bilde
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {images.length > 0 && (
            <div className="preview-grid">
              {images.map((img, i) => (
                <div key={i} className="preview-thumb">
                  <img src={img} alt={`Bilde ${i + 1}`} />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                    aria-label="Fjern bilde"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="r-ing">Ingredienser (én per linje)</label>
          <textarea
            id="r-ing"
            className="textarea"
            rows={7}
            placeholder={'500 g kjøttdeig\n1 løk, finhakket\n2 dl melk\n1 egg\n1 ts salt'}
            value={ingredients}
            onChange={(e) => setIngredients(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="r-inst">Fremgangsmåte (ett steg per avsnitt)</label>
          <textarea
            id="r-inst"
            className="textarea"
            rows={9}
            placeholder={'1. Bland kjøttdeig med salt og finhakket løk.\n2. Spe med melk og egg til en jevn farse.\n3. Form kjøttkaker og brun dem i smør.'}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="r-notes">Notater og tips</label>
          <textarea
            id="r-notes"
            className="textarea"
            rows={3}
            placeholder="Minner, varianter eller serveringstips..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="r-tags">Emneknagger (kommaseparert)</label>
          <input
            id="r-tags"
            className="input"
            placeholder="tradisjon, middag, julebakst"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
          />
        </div>

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate(existing ? { view: 'recipe-detail', recipeId: existing.id } : { view: 'recipes' })}
          >
            Avbryt
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Lagrer...' : 'Lagre oppskrift'}
          </button>
        </div>
      </form>
    </div>
  );
}
