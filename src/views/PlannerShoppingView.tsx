import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Share2,
  ShoppingCart,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { getWeekDays } from '../lib/dates';
import {
  checkIngredientsAgainstPantry,
  extractIngredientLines,
  findMatchingRecipeByName,
} from '../lib/ingredients';
import { Modal } from '../components/Modal';
import { HouseholdSyncCard } from '../components/HouseholdSyncCard';
import type { AppRoute } from '../types';

interface PlannerShoppingViewProps {
  initialTab?: 'mealplan' | 'shopping';
  onNavigate: (route: AppRoute) => void;
}

export function PlannerShoppingView({
  initialTab = 'mealplan',
  onNavigate,
}: PlannerShoppingViewProps) {
  const {
    recipes,
    pantryItems,
    household,
    mealPlan,
    shoppingList,
    updateMealPlan,
    updateShoppingList,
    addItemsToShoppingList,
    notify,
  } = useData();

  const [tab, setTab] = useState<'mealplan' | 'shopping'>(initialTab);
  const [weekOffset, setWeekOffset] = useState(0);
  const [pickingDate, setPickingDate] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [quickMealName, setQuickMealName] = useState('');
  const [newShoppingItem, setNewShoppingItem] = useState('');
  const [shoppingSort, setShoppingSort] = useState<'added' | 'alpha'>('added');

  const week = useMemo(() => getWeekDays(weekOffset), [weekOffset]);

  const filteredPickerRecipes = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return recipes.filter((r) => !q || r.name.toLowerCase().includes(q));
  }, [recipes, pickerSearch]);

  const handleAssignRecipe = async (recipeId: string) => {
    if (!pickingDate) return;
    const recipe = recipes.find((r) => r.id === recipeId);
    if (!recipe) return;
    await updateMealPlan({
      ...mealPlan,
      [pickingDate]: {
        name: recipe.name,
        recipeId: recipe.id,
        ingredients: recipe.ingredients,
      },
    });
    setPickingDate(null);
    setPickerSearch('');
  };

  const handleAssignQuickMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickingDate || !quickMealName.trim()) return;
    await updateMealPlan({
      ...mealPlan,
      [pickingDate]: { name: quickMealName.trim() },
    });
    setQuickMealName('');
    setPickingDate(null);
  };

  const handleRemoveDay = async (dateKey: string) => {
    const next = { ...mealPlan };
    delete next[dateKey];
    await updateMealPlan(next);
  };

  const handleGenerateShoppingFromWeek = async () => {
    const lines: string[] = [];
    for (const day of week.days) {
      const entry = mealPlan[day.dateKey];
      if (!entry) continue;
      const linked =
        (entry.recipeId ? recipes.find((r) => r.id === entry.recipeId) : undefined) ||
        findMatchingRecipeByName(entry.name, recipes);
      if (linked?.ingredients) {
        lines.push(...extractIngredientLines(linked.ingredients));
        continue;
      }
      if (entry.ingredients) {
        lines.push(...extractIngredientLines(entry.ingredients));
      }
    }

    if (lines.length === 0) {
      notify('Ingen oppskrifter med ingredienser planlagt i denne uken', 'warning');
      return;
    }

    const check = checkIngredientsAgainstPantry(lines, pantryItems);
    const toAdd = pantryItems.length > 0 ? check.missingLines : lines;

    if (toAdd.length === 0) {
      notify('Du har allerede alle ingrediensene til ukemenyen i matkammeret!', 'success');
      return;
    }

    const added = await addItemsToShoppingList(toAdd);
    const skipped = lines.length - toAdd.length;
    const targetLabel = household ? 'felles handleliste' : 'handlelisten';
    if (added > 0) {
      notify(
        skipped > 0
          ? `La til ${added} manglende varer på ${targetLabel} (hoppet over ${skipped} du allerede har)`
          : `La til ${added} varer på ${targetLabel}`,
        'success'
      );
    } else {
      notify(`Alle manglende varer står allerede på ${targetLabel}`, 'info');
    }
    setTab('shopping');
  };

  const handleAddShoppingItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShoppingItem.trim()) return;
    await addItemsToShoppingList([newShoppingItem.trim()]);
    setNewShoppingItem('');
  };

  const toggleShoppingItem = async (text: string) => {
    const next = shoppingList.map((item) =>
      item.text === text ? { ...item, checked: !item.checked } : item
    );
    await updateShoppingList(next);
  };

  const removeShoppingItem = async (text: string) => {
    await updateShoppingList(shoppingList.filter((item) => item.text !== text));
  };

  const clearCheckedShopping = async () => {
    const next = shoppingList.filter((i) => !i.checked);
    await updateShoppingList(next);
    notify('Avkryssede varer fjernet', 'success');
  };

  const shareShopping = async () => {
    const openItems = shoppingList.filter((i) => !i.checked);
    if (openItems.length === 0) {
      notify('Ingen uavkryssede varer å dele', 'info');
      return;
    }
    const text = `Handleliste:\n${openItems.map((i) => `- ${i.text}`).join('\n')}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Handleliste', text });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(text);
    notify('Handlelisten er kopiert', 'success');
  };

  const sortedShopping = useMemo(() => {
    const copy = [...shoppingList];
    if (shoppingSort === 'alpha') {
      copy.sort((a, b) => a.text.localeCompare(b.text, 'no'));
    }
    return copy.sort((a, b) => Number(a.checked) - Number(b.checked));
  }, [shoppingList, shoppingSort]);

  const checkedCount = shoppingList.filter((i) => i.checked).length;

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Ukemeny & Handleliste</h1>
          <p className="page-subtitle">Planlegg ukens middager og lag handleliste med ett klikk</p>
        </div>

        <div className="tabs">
          <button
            type="button"
            className={`tab-btn ${tab === 'mealplan' ? 'active' : ''}`}
            onClick={() => setTab('mealplan')}
          >
            Ukemeny
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'shopping' ? 'active' : ''}`}
            onClick={() => setTab('shopping')}
          >
            Handleliste ({shoppingList.length - checkedCount})
          </button>
        </div>
      </header>

      <HouseholdSyncCard />

      {tab === 'mealplan' ? (
        <div className="stack">
          <div className="row-between card card-pad">
            <div className="row">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setWeekOffset((w) => w - 1)}
                aria-label="Forrige uke"
              >
                <ChevronLeft size={18} />
              </button>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>
                Uke {week.weekNumber}, {week.year}
              </strong>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setWeekOffset((w) => w + 1)}
                aria-label="Neste uke"
              >
                <ChevronRight size={18} />
              </button>
              {weekOffset !== 0 && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setWeekOffset(0)}>
                  Denne uken
                </button>
              )}
            </div>

            <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerateShoppingFromWeek}>
              <ShoppingCart size={15} />{' '}
              {pantryItems.length > 0 ? 'Legg manglende i handleliste' : 'Lag handleliste for uken'}
            </button>
          </div>

          <div className="week-grid">
            {week.days.map((day) => {
              const entry = mealPlan[day.dateKey];
              const linkedRecipe = entry
                ? (entry.recipeId ? recipes.find((r) => r.id === entry.recipeId) : undefined) ||
                  findMatchingRecipeByName(entry.name, recipes)
                : undefined;
              return (
                <div key={day.dateKey} className={`day-card ${day.isToday ? 'today' : ''}`}>
                  <div className="row" style={{ minWidth: 0, flex: 1, flexWrap: 'nowrap', gap: '0.7rem' }}>
                    {linkedRecipe?.images?.[0] && (
                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'recipe-detail', recipeId: linkedRecipe.id })}
                        style={{
                          padding: 0,
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          overflow: 'hidden',
                          width: 48,
                          height: 48,
                          flexShrink: 0,
                          background: 'var(--bg-subtle)',
                        }}
                        title={`Åpne «${linkedRecipe.name}»`}
                      >
                        <img
                          src={linkedRecipe.images[0]}
                          alt={linkedRecipe.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </button>
                    )}

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                        {day.dayName} {day.dayNumber}. {day.monthLabel}
                        {day.isToday ? ' • I dag' : ''}
                      </div>
                      {entry ? (
                        linkedRecipe ? (
                          <button
                            type="button"
                            className="day-recipe-link"
                            onClick={() => onNavigate({ view: 'recipe-detail', recipeId: linkedRecipe.id })}
                          >
                            <span>{entry.name}</span>
                            <ArrowRight size={14} style={{ flexShrink: 0 }} />
                          </button>
                        ) : (
                          <div style={{ marginTop: '0.2rem' }}>
                            <div style={{ fontWeight: 600 }}>{entry.name}</div>
                            <button
                              type="button"
                              className="day-ai-create-link"
                              onClick={() =>
                                onNavigate({
                                  view: 'ai-chat',
                                  initialPrompt: `Lag og lagre en nøyaktig oppskrift på "${entry.name}" i kokeboka mi, og koble den til ukemenyen for ${day.dayName.toLowerCase()} (${day.dateKey}).`,
                                })
                              }
                            >
                              <Sparkles size={12} /> Lag & koble oppskrift med AI
                            </button>
                          </div>
                        )
                      ) : (
                        <div style={{ color: 'var(--ink-muted)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
                          Ikke planlagt
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="row" style={{ flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setPickingDate(day.dateKey)}
                    >
                      {entry ? 'Bytt' : 'Velg'}
                    </button>
                    {entry && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleRemoveDay(day.dateKey)}
                        aria-label="Fjern middag"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="stack">
          <form onSubmit={handleAddShoppingItem} className="row">
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="Legg til vare (f.eks. 2 l melk, brød)..."
              value={newShoppingItem}
              onChange={(e) => setNewShoppingItem(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={16} /> Legg til
            </button>
          </form>

          <div className="row-between">
            <span className="field-hint tabular">
              {shoppingList.length} varer • {checkedCount} kjøpt
            </span>
            <div className="row">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShoppingSort((s) => (s === 'added' ? 'alpha' : 'added'))}
              >
                Sorter: {shoppingSort === 'added' ? 'Rekkefølge' : 'A–Å'}
              </button>
              {checkedCount > 0 && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={clearCheckedShopping}>
                  <Check size={14} /> Fjern kjøpte
                </button>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={shareShopping}>
                <Share2 size={14} /> Del
              </button>
            </div>
          </div>

          {sortedShopping.length === 0 ? (
            <div className="empty-state">
              <ShoppingCart size={34} style={{ color: 'var(--accent)' }} />
              <h3>Handlelisten er tom</h3>
              <p>Legg til varer over, eller generer direkte fra ukemenyen eller en oppskrift.</p>
            </div>
          ) : (
            <div className="card">
              {sortedShopping.map((item) => (
                <div key={item.text} className={`shopping-row ${item.checked ? 'checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => toggleShoppingItem(item.text)}
                  />
                  <span className="shopping-text" onClick={() => toggleShoppingItem(item.text)} style={{ cursor: 'pointer' }}>
                    {item.text}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => removeShoppingItem(item.text)}
                    aria-label="Fjern vare"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Meal Picker Modal */}
      <Modal
        open={pickingDate !== null}
        title="Velg middag"
        onClose={() => setPickingDate(null)}
      >
        <div className="stack">
          <form onSubmit={handleAssignQuickMeal} className="row">
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="Skriv fritekst (f.eks. Restemat, Taco)..."
              value={quickMealName}
              onChange={(e) => setQuickMealName(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary btn-sm">
              Bruk tekst
            </button>
          </form>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
            <input
              className="input"
              placeholder="Søk i dine oppskrifter..."
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              style={{ marginBottom: '0.75rem' }}
            />
            <div className="stack-sm" style={{ maxHeight: 300, overflowY: 'auto' }}>
              {filteredPickerRecipes.length === 0 ? (
                <p className="field-hint">Ingen treff i oppskriftene dine.</p>
              ) : (
                filteredPickerRecipes.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="btn btn-secondary"
                    style={{ justifyContent: 'space-between' }}
                    onClick={() => handleAssignRecipe(r.id)}
                  >
                    <span>{r.name}</span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>Velg</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
