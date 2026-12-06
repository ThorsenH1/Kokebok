import React, { useMemo, useState } from 'react';
import { ArrowRight, Package, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { deletePantryItem, savePantryItem } from '../lib/firestore';
import { getExpiryStatus } from '../lib/dates';
import { matchRecipesWithPantry } from '../lib/ingredients';
import { Modal } from '../components/Modal';
import { PANTRY_CATEGORIES, type AppRoute, type PantryCategory, type PantryItem } from '../types';

interface PantryViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function PantryView({ onNavigate }: PantryViewProps) {
  const { user } = useAuth();
  const { pantryItems, recipes, notify } = useData();

  const [tab, setTab] = useState<'items' | 'suggestions'>('items');
  const [catFilter, setCatFilter] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PantryItem | null>(null);

  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('stk');
  const [category, setCategory] = useState<PantryCategory>('torrvarer');
  const [expiryDate, setExpiryDate] = useState('');

  const openAdd = () => {
    setEditing(null);
    setName('');
    setQuantity('1');
    setUnit('stk');
    setCategory('torrvarer');
    setExpiryDate('');
    setModalOpen(true);
  };

  const openEdit = (item: PantryItem) => {
    setEditing(item);
    setName(item.name);
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setCategory(item.category);
    setExpiryDate(item.expiryDate || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    await savePantryItem(
      user.uid,
      {
        name: name.trim(),
        quantity: parseFloat(quantity) || 1,
        unit: unit.trim() || 'stk',
        category,
        expiryDate: expiryDate || undefined,
      },
      editing?.id
    );
    setModalOpen(false);
    notify(editing ? 'Vare oppdatert' : 'Lagt til i matkammeret', 'success');
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    await deletePantryItem(user.uid, id);
    notify('Fjernet fra matkammeret', 'info');
  };

  const sortedItems = useMemo(() => {
    return pantryItems
      .filter((i) => !catFilter || i.category === catFilter)
      .sort((a, b) => {
        const aExp = a.expiryDate || '9999-12-31';
        const bExp = b.expiryDate || '9999-12-31';
        if (aExp !== bExp) return aExp.localeCompare(bExp);
        return a.name.localeCompare(b.name, 'no');
      });
  }, [pantryItems, catFilter]);

  const recipeMatches = useMemo(
    () => matchRecipesWithPantry(recipes, pantryItems),
    [recipes, pantryItems]
  );

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Matkammer</h1>
          <p className="page-subtitle">Hold oversikt over råvarer, utløpsdatoer og se hva du kan lage</p>
        </div>

        <div className="row">
          <div className="tabs">
            <button
              type="button"
              className={`tab-btn ${tab === 'items' ? 'active' : ''}`}
              onClick={() => setTab('items')}
            >
              Varer ({pantryItems.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'suggestions' ? 'active' : ''}`}
              onClick={() => setTab('suggestions')}
            >
              <Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Hva kan jeg lage? ({recipeMatches.length})
            </button>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate({ view: 'ai-scanner', tab: 'fridge' })}
          >
            <Sparkles size={16} /> Skann kjøleskap
          </button>
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Plus size={16} /> Legg til vare
          </button>
        </div>
      </header>

      {tab === 'items' ? (
        <>
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${catFilter === '' ? 'active' : ''}`}
              onClick={() => setCatFilter('')}
            >
              Alle ({pantryItems.length})
            </button>
            {PANTRY_CATEGORIES.map((c) => {
              const count = pantryItems.filter((i) => i.category === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`chip ${catFilter === c.id ? 'active' : ''}`}
                  onClick={() => setCatFilter(c.id)}
                >
                  <span>{c.icon}</span>
                  <span>{c.label}</span>
                  {count > 0 && <span>({count})</span>}
                </button>
              );
            })}
          </div>

          {sortedItems.length === 0 ? (
            <div className="empty-state">
              <Package size={34} style={{ color: 'var(--accent)' }} />
              <h3>Matkammeret er tomt</h3>
              <p>Legg inn råvarer du har hjemme for å få varsel om utløpsdato og forslag til oppskrifter.</p>
              <button type="button" className="btn btn-primary" onClick={openAdd}>
                <Plus size={16} /> Legg til første vare
              </button>
            </div>
          ) : (
            <div className="card">
              {sortedItems.map((item) => {
                const cat = PANTRY_CATEGORIES.find((c) => c.id === item.category);
                const exp = getExpiryStatus(item.expiryDate);
                return (
                  <div key={item.id} className="shopping-row">
                    <span style={{ fontSize: '1.25rem' }}>{cat?.icon || '🫙'}</span>
                    <div
                      style={{ flex: 1, cursor: 'pointer' }}
                      onClick={() => openEdit(item)}
                    >
                      <div style={{ fontWeight: 600 }}>{item.name}</div>
                      <div className="row" style={{ gap: '0.5rem', marginTop: '0.15rem' }}>
                        <span className="field-hint tabular">
                          {item.quantity} {item.unit}
                        </span>
                        {exp.status !== 'none' && (
                          <span className={`pantry-badge ${exp.status}`}>{exp.label}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleDelete(item.id)}
                      aria-label="Slett vare"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : recipeMatches.length === 0 ? (
        <div className="empty-state">
          <Sparkles size={34} style={{ color: 'var(--accent)' }} />
          <h3>Ingen treff ennå</h3>
          <p>Legg inn flere varer i matkammeret for å matche mot ingrediensene i oppskriftene dine.</p>
        </div>
      ) : (
        <div className="stack-sm">
          {recipeMatches.map((m) => (
            <div key={m.recipe.id} className="card card-pad row-between">
              <div className="stack-sm" style={{ gap: '0.25rem', flex: 1 }}>
                <div className="row">
                  <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem' }}>
                    {m.recipe.name}
                  </strong>
                  <span className="tag ai tabular">
                    {m.matchPercent}% match ({m.matchedCount}/{m.totalIngredients})
                  </span>
                </div>
                <div className="field-hint">
                  Du har: {m.matchedNames.join(', ')}
                </div>
                {m.missingLines.length > 0 && (
                  <div className="field-hint">
                    Mangler {m.missingLines.length} ingredienser (bl.a. {m.missingLines.slice(0, 3).join(', ')})
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate({ view: 'recipe-detail', recipeId: m.recipe.id })}
              >
                Åpne <ArrowRight size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Rediger vare' : 'Legg til i matkammeret'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="stack">
          <div className="field">
            <label htmlFor="p-name">Varenavn *</label>
            <input
              id="p-name"
              className="input"
              required
              placeholder="F.eks. Hvetemel, egg, fløte..."
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="p-qty">Mengde</label>
              <input
                id="p-qty"
                type="number"
                step="0.1"
                min="0.1"
                className="input"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="p-unit">Enhet</label>
              <select
                id="p-unit"
                className="select"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              >
                <option value="stk">stk</option>
                <option value="g">g</option>
                <option value="kg">kg</option>
                <option value="dl">dl</option>
                <option value="liter">liter</option>
                <option value="pk">pk</option>
                <option value="boks">boks</option>
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="p-cat">Kategori</label>
              <select
                id="p-cat"
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as PantryCategory)}
              >
                {PANTRY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="p-exp">Utløpsdato (valgfritt)</label>
              <input
                id="p-exp"
                type="date"
                className="input"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
              />
            </div>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Avbryt
            </button>
            <button type="submit" className="btn btn-primary">
              Lagre vare
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
