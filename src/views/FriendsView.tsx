import React, { useState } from 'react';
import { BookOpen, Check, Gift, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import {
  acceptFriendRequest,
  declineFriendRequest,
  deleteSharedCookbook,
  deleteSharedRecipe,
  findProfileByEmail,
  markSharedCookbookAccepted,
  markSharedRecipeAccepted,
  removeFriend,
  saveCookbook,
  saveRecipe,
  sendFriendRequest,
} from '../lib/firestore';
import { HouseholdSyncCard } from '../components/HouseholdSyncCard';
import type { AppRoute, SharedCookbook, SharedRecipe } from '../types';

interface FriendsViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function FriendsView({ onNavigate }: FriendsViewProps) {
  const { user } = useAuth();
  const { friends, friendRequests, sharedRecipes, sharedCookbooks, notify } = useData();
  const [emailInput, setEmailInput] = useState('');
  const [sending, setSending] = useState(false);

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    const clean = emailInput.trim().toLowerCase();
    if (!clean) return;
    if (clean === user.email.toLowerCase()) {
      notify('Du kan ikke legge til deg selv', 'warning');
      return;
    }
    if (friends.some((f) => f.email.toLowerCase() === clean)) {
      notify('Dere er allerede venner', 'info');
      return;
    }

    setSending(true);
    try {
      const profile = await findProfileByEmail(clean);
      if (!profile) {
        notify('Fant ingen Kokebok-bruker med den e-postadressen. Personen må ha logget inn minst én gang.', 'warning');
        return;
      }
      await sendFriendRequest(
        {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || user.email,
          photoURL: user.photoURL,
        },
        profile
      );
      setEmailInput('');
      notify(`Venneforespørsel sendt til ${profile.displayName}`, 'success');
    } catch {
      notify('Kunne ikke sende venneforespørsel', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleImportSharedRecipe = async (share: SharedRecipe) => {
    if (!user) return;
    const r = share.recipe;
    const newId = await saveRecipe(user.uid, {
      name: r.name || 'Delt oppskrift',
      category: r.category || '',
      bookId: null,
      source: r.source || `Delt av ${share.fromName}`,
      ingredients: r.ingredients || '',
      instructions: r.instructions || '',
      servings: r.servings || '',
      prepTime: r.prepTime || '',
      notes: r.notes || '',
      tags: Array.isArray(r.tags) ? r.tags : [],
      images: Array.isArray(r.images) ? r.images : [],
    });
    await markSharedRecipeAccepted(share.id);
    notify(`Lagret «${r.name}» i din kokebok`, 'success');
    onNavigate({ view: 'recipe-detail', recipeId: newId });
  };

  const handleImportSharedBook = async (share: SharedCookbook) => {
    if (!user) return;
    const bookId = await saveCookbook(user.uid, {
      name: share.cookbook?.name || share.cookbookName || 'Delt kokebok',
      description: share.cookbook?.description || '',
      owner: share.cookbook?.owner || share.fromName,
      year: share.cookbook?.year || '',
      coverImage: share.cookbook?.coverImage || null,
    });

    for (const r of share.recipes || []) {
      await saveRecipe(user.uid, {
        name: r.name || 'Oppskrift',
        category: r.category || '',
        bookId,
        source: r.source || share.fromName,
        ingredients: r.ingredients || '',
        instructions: r.instructions || '',
        servings: r.servings || '',
        prepTime: r.prepTime || '',
        notes: r.notes || '',
        tags: Array.isArray(r.tags) ? r.tags : [],
        images: Array.isArray(r.images) ? r.images : [],
      });
    }

    await markSharedCookbookAccepted(share.id);
    notify(`Importerte kokeboken «${share.cookbookName}»`, 'success');
    onNavigate({ view: 'book-detail', bookId });
  };

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Venner & Deling</h1>
          <p className="page-subtitle">Del oppskrifter og hele familiekokebøker direkte med andre brukere</p>
        </div>
      </header>

      {/* Shared Household with Partner */}
      <HouseholdSyncCard />

      {/* Add Friend */}
      <form onSubmit={handleAddFriend} className="card card-pad stack-sm">
        <label htmlFor="friend-email" style={{ fontWeight: 600 }}>
          Legg til familie eller venn via e-post
        </label>
        <div className="row">
          <input
            id="friend-email"
            type="email"
            className="input"
            style={{ flex: 1 }}
            placeholder="navn@eksempel.no"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={sending}>
            <UserPlus size={16} /> Send forespørsel
          </button>
        </div>
      </form>

      {/* Incoming Friend Requests */}
      {friendRequests.length > 0 && (
        <section className="stack-sm">
          <h2 style={{ fontSize: '1.2rem' }}>Innkommende forespørsler ({friendRequests.length})</h2>
          {friendRequests.map((req) => (
            <div key={req.id} className="card card-pad row-between">
              <div>
                <strong>{req.fromName}</strong>
                <div className="field-hint">{req.fromEmail}</div>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    if (!user?.email) return;
                    await acceptFriendRequest(
                      {
                        uid: user.uid,
                        email: user.email,
                        displayName: user.displayName || user.email,
                        photoURL: user.photoURL,
                      },
                      req
                    );
                    notify(`${req.fromName} er nå lagt til som venn`, 'success');
                  }}
                >
                  <Check size={15} /> Godta
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => declineFriendRequest(req.id)}
                >
                  <X size={15} /> Avslå
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Received Shared Recipes & Books */}
      {(sharedRecipes.length > 0 || sharedCookbooks.length > 0) && (
        <section className="stack-sm">
          <h2 style={{ fontSize: '1.2rem' }}>Mottatt fra andre</h2>

          {sharedCookbooks.map((sc) => (
            <div key={sc.id} className="card card-pad row-between">
              <div className="row">
                <BookOpen size={20} style={{ color: 'var(--accent)' }} />
                <div>
                  <strong>{sc.cookbookName}</strong>
                  <div className="field-hint">
                    Kokebok fra {sc.fromName} • {sc.recipes?.length || 0} oppskrifter
                  </div>
                </div>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleImportSharedBook(sc)}
                >
                  {sc.accepted ? 'Importer igjen' : 'Lagre i mine bøker'}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => deleteSharedCookbook(sc.id)}
                  aria-label="Fjern"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}

          {sharedRecipes.map((sr) => (
            <div key={sr.id} className="card card-pad row-between">
              <div className="row">
                <Gift size={20} style={{ color: 'var(--warm)' }} />
                <div>
                  <strong>{sr.recipe?.name || 'Delt oppskrift'}</strong>
                  <div className="field-hint">Oppskrift fra {sr.fromName}</div>
                </div>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleImportSharedRecipe(sr)}
                >
                  {sr.accepted ? 'Lagre kopi' : 'Lagre i min kokebok'}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => deleteSharedRecipe(sr.id)}
                  aria-label="Fjern"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Friends List */}
      <section className="stack-sm">
        <h2 style={{ fontSize: '1.2rem' }}>Mine venner ({friends.length})</h2>
        {friends.length === 0 ? (
          <div className="empty-state">
            <Users size={34} style={{ color: 'var(--accent)' }} />
            <h3>Ingen venner lagt til ennå</h3>
            <p>Legg til familiemedlemmer med e-postadressen de bruker til Google-innlogging i Kokebok.</p>
          </div>
        ) : (
          <div className="card">
            {friends.map((f) => (
              <div key={f.friendUid} className="shopping-row">
                {f.photoURL ? (
                  <img src={f.photoURL} alt={f.displayName} style={{ width: 38, height: 38, borderRadius: '50%' }} />
                ) : (
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 700,
                    }}
                  >
                    {(f.displayName || 'V')[0].toUpperCase()}
                  </div>
                )}
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>{f.displayName}</div>
                  <div className="field-hint">{f.email}</div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => user && removeFriend(user.uid, f.friendUid)}
                  title="Fjern venn"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
