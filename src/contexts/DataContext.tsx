import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  createHousehold,
  joinHouseholdByCode,
  leaveHousehold,
  saveFavorites,
  saveHouseholdMealPlan,
  saveHouseholdShoppingList,
  saveMealPlan,
  saveShoppingList,
  saveUserSettings,
  subscribeAdminUsage,
  subscribeHousehold,
  subscribeUserData,
  syncPublicProfile,
} from '../lib/firestore';
import { timestampToMs } from '../lib/dates';
import type {
  AiAgentStatus,
  AiConfig,
  AiJob,
  AiUsageRecord,
  Category,
  ChatMessage,
  Cookbook,
  Friend,
  FriendRequest,
  Household,
  MealPlan,
  PantryItem,
  Recipe,
  SharedCookbook,
  SharedRecipe,
  ShoppingItem,
  UserSettings,
} from '../types';
import { ADMIN_EMAIL, DEFAULT_CATEGORIES } from '../types';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface DataContextValue {
  recipes: Recipe[];
  books: Cookbook[];
  categories: Category[];
  pantryItems: PantryItem[];
  settings: UserSettings;
  household: Household | null;
  mealPlan: MealPlan;
  shoppingList: ShoppingItem[];
  favorites: string[];
  friends: Friend[];
  friendRequests: FriendRequest[];
  sharedRecipes: SharedRecipe[];
  sharedCookbooks: SharedCookbook[];
  aiStatus: AiAgentStatus | null;
  aiAgentOnline: boolean;
  aiConfig: AiConfig | null;
  aiJobs: AiJob[];
  aiChat: ChatMessage[];
  aiUsage: AiUsageRecord[];
  hasAiAccess: boolean;
  isAiOwner: boolean;
  isAiPaused: boolean;
  unreadSocialCount: number;
  toasts: ToastMessage[];
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: number) => void;
  toggleFavorite: (recipeId: string) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  updateMealPlan: (next: MealPlan) => Promise<void>;
  updateShoppingList: (next: ShoppingItem[]) => Promise<void>;
  addItemsToShoppingList: (lines: string[]) => Promise<number>;
  createPartnerHousehold: (name: string) => Promise<Household | null>;
  joinPartnerHousehold: (code: string) => Promise<void>;
  leavePartnerHousehold: () => Promise<void>;
}

const DEFAULT_SETTINGS: UserSettings = {
  darkMode: false,
  fontSize: 'normal',
  profilePublic: true,
  householdId: null,
};

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [books, setBooks] = useState<Cookbook[]>([]);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [household, setHousehold] = useState<Household | null>(null);
  const [personalMealPlan, setPersonalMealPlan] = useState<MealPlan>({});
  const [personalShoppingList, setPersonalShoppingList] = useState<ShoppingItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [sharedRecipes, setSharedRecipes] = useState<SharedRecipe[]>([]);
  const [sharedCookbooks, setSharedCookbooks] = useState<SharedCookbook[]>([]);
  const [aiStatus, setAiStatus] = useState<AiAgentStatus | null>(null);
  const [aiConfig, setAiConfig] = useState<AiConfig | null>(null);
  const [aiJobs, setAiJobs] = useState<AiJob[]>([]);
  const [aiChat, setAiChat] = useState<ChatMessage[]>([]);
  const [aiUsage, setAiUsage] = useState<AiUsageRecord[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Refresh clock every 30s to evaluate AI agent heartbeat freshness
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Apply theme & font size to document root
  useEffect(() => {
    document.documentElement.dataset.theme = settings.darkMode ? 'dark' : 'light';
    document.documentElement.dataset.fontSize = settings.fontSize;
  }, [settings.darkMode, settings.fontSize]);

  useEffect(() => {
    if (!user) {
      setRecipes([]);
      setBooks([]);
      setCategories(DEFAULT_CATEGORIES);
      setPantryItems([]);
      setSettings(DEFAULT_SETTINGS);
      setHousehold(null);
      setPersonalMealPlan({});
      setPersonalShoppingList([]);
      setFavorites([]);
      setFriends([]);
      setFriendRequests([]);
      setSharedRecipes([]);
      setSharedCookbooks([]);
      setAiStatus(null);
      setAiConfig(null);
      setAiJobs([]);
      setAiChat([]);
      return;
    }

    return subscribeUserData(user.uid, {
      onRecipes: setRecipes,
      onBooks: setBooks,
      onCategories: setCategories,
      onPantry: setPantryItems,
      onSettings: (saved) => setSettings((prev) => ({ ...prev, ...saved })),
      onMealPlan: setPersonalMealPlan,
      onShoppingList: setPersonalShoppingList,
      onFavorites: setFavorites,
      onFriends: setFriends,
      onFriendRequests: setFriendRequests,
      onSharedRecipes: setSharedRecipes,
      onSharedCookbooks: setSharedCookbooks,
      onAiStatus: setAiStatus,
      onAiConfig: setAiConfig,
      onAiJobs: setAiJobs,
      onAiChat: setAiChat,
    });
  }, [user]);

  const notify = (text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  };

  const dismissToast = (id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const toggleFavorite = async (recipeId: string) => {
    if (!user) return;
    const isFav = favorites.includes(recipeId);
    const next = isFav ? favorites.filter((id) => id !== recipeId) : [...favorites, recipeId];
    setFavorites(next);
    await saveFavorites(user.uid, next);
    notify(isFav ? 'Fjernet fra favoritter' : 'Lagt til i favoritter', 'success');
  };

  const updateSettings = async (patch: Partial<UserSettings>) => {
    if (!user) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveUserSettings(user.uid, next);
    if (patch.profilePublic !== undefined && user.email) {
      await syncPublicProfile({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || 'Kokk',
        photoURL: user.photoURL,
        isPublic: next.profilePublic,
      });
    }
  };

  // Subscribe to shared household when user belongs to one
  useEffect(() => {
    if (!user || !settings.householdId) {
      setHousehold(null);
      return;
    }
    return subscribeHousehold(settings.householdId, setHousehold);
  }, [user, settings.householdId]);

  const mealPlan = household ? household.mealPlan : personalMealPlan;
  const shoppingList = household ? household.shoppingList : personalShoppingList;

  const updateMealPlan = async (next: MealPlan) => {
    if (!user) return;
    if (household) {
      await saveHouseholdMealPlan(household.id, next);
    } else {
      setPersonalMealPlan(next);
      await saveMealPlan(user.uid, next);
    }
  };

  const updateShoppingList = async (next: ShoppingItem[]) => {
    if (!user) return;
    if (household) {
      await saveHouseholdShoppingList(household.id, next);
    } else {
      setPersonalShoppingList(next);
      await saveShoppingList(user.uid, next);
    }
  };

  const createPartnerHousehold = async (name: string): Promise<Household | null> => {
    if (!user?.email) return null;
    const created = await createHousehold({
      owner: {
        uid: user.uid,
        email: user.email.toLowerCase(),
        displayName: user.displayName || user.email,
      },
      name,
      initialMealPlan: personalMealPlan,
      initialShoppingList: personalShoppingList,
    });
    setSettings((prev) => ({ ...prev, householdId: created.id }));
    notify(`Opprettet felles husstand «${created.name}» (kode: ${created.inviteCode})`, 'success');
    return created;
  };

  const joinPartnerHousehold = async (code: string) => {
    if (!user?.email) return;
    const id = await joinHouseholdByCode(code, {
      uid: user.uid,
      email: user.email.toLowerCase(),
      displayName: user.displayName || user.email,
    });
    setSettings((prev) => ({ ...prev, householdId: id }));
    notify('Koblet til felles husstand! Ukemeny og handleliste er nå synkronisert.', 'success');
  };

  const leavePartnerHousehold = async () => {
    if (!user || !household) return;
    await leaveHousehold(user.uid, household);
    setSettings((prev) => ({ ...prev, householdId: null }));
    setHousehold(null);
    notify('Forlot felles husstand — bruker nå din egen ukemeny og handleliste', 'info');
  };

  const addItemsToShoppingList = async (lines: string[]): Promise<number> => {
    if (!user) return 0;
    const existingLower = new Set(shoppingList.map((i) => i.text.toLowerCase()));
    const additions: ShoppingItem[] = [];
    for (const raw of lines) {
      const text = raw.replace(/^[-•*]\s*/, '').trim();
      if (!text || text.endsWith(':')) continue;
      if (!existingLower.has(text.toLowerCase())) {
        existingLower.add(text.toLowerCase());
        additions.push({ text, checked: false, addedAt: Date.now() });
      }
    }
    if (additions.length === 0) return 0;
    const next = [...shoppingList, ...additions];
    await updateShoppingList(next);
    return additions.length;
  };

  const aiAgentOnline = useMemo(() => {
    if (!aiStatus?.online) return false;
    const lastSeenMs = timestampToMs(aiStatus.lastSeen);
    // Heartbeat runs every 45s; consider online if seen within last 2.5 minutes
    return lastSeenMs > 0 && nowMs - lastSeenMs < 150_000;
  }, [aiStatus, nowMs]);

  const isAiOwner = useMemo(() => {
    if (!user) return false;
    const email = user.email?.toLowerCase() || '';
    if (email === ADMIN_EMAIL) return true;
    if (!aiConfig) return false;
    return aiConfig.ownerUid === user.uid || (email !== '' && aiConfig.ownerEmail === email);
  }, [user, aiConfig]);

  const isAiPaused = useMemo(() => {
    if (!user || isAiOwner || !aiConfig) return false;
    const email = user.email?.toLowerCase() || '';
    return email !== '' && (aiConfig.pausedEmails || []).includes(email);
  }, [user, isAiOwner, aiConfig]);

  const hasAiAccess = useMemo(() => {
    if (!user) return false;
    if (isAiOwner) return true;
    if (!aiConfig || isAiPaused) return false;
    const email = user.email?.toLowerCase() || '';
    return email !== '' && (aiConfig.allowedEmails || []).includes(email);
  }, [user, aiConfig, isAiOwner, isAiPaused]);

  // Subscribe to all users' AI usage metrics when signed in as admin
  useEffect(() => {
    if (!user || !isAiOwner) {
      setAiUsage([]);
      return;
    }
    return subscribeAdminUsage(setAiUsage);
  }, [user, isAiOwner]);

  const unreadSocialCount = useMemo(() => {
    const reqs = friendRequests.length;
    const unacceptedRecipes = sharedRecipes.filter((s) => !s.accepted && !s.viewed).length;
    const unacceptedBooks = sharedCookbooks.filter((s) => !s.accepted && !s.viewed).length;
    return reqs + unacceptedRecipes + unacceptedBooks;
  }, [friendRequests, sharedRecipes, sharedCookbooks]);

  return (
    <DataContext.Provider
      value={{
        recipes,
        books,
        categories,
        pantryItems,
        settings,
        household,
        mealPlan,
        shoppingList,
        favorites,
        friends,
        friendRequests,
        sharedRecipes,
        sharedCookbooks,
        aiStatus,
        aiAgentOnline,
        aiConfig,
        aiJobs,
        aiChat,
        aiUsage,
        hasAiAccess,
        isAiOwner,
        isAiPaused,
        unreadSocialCount,
        toasts,
        notify,
        dismissToast,
        toggleFavorite,
        updateSettings,
        updateMealPlan,
        updateShoppingList,
        addItemsToShoppingList,
        createPartnerHousehold,
        joinPartnerHousehold,
        leavePartnerHousehold,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData må brukes inne i DataProvider');
  return ctx;
}
