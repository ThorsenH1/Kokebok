import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { ingredientsToString, normalizeShoppingList } from './ingredients';
import { timestampToMs } from './dates';
import type {
  AiAgentStatus,
  AiConfig,
  AiJob,
  AiUsageRecord,
  Category,
  ChatMessage,
  Cookbook,
  CookbookInput,
  Friend,
  FriendRequest,
  Household,
  HouseholdMember,
  MealPlan,
  PantryItem,
  PublicProfile,
  Recipe,
  RecipeInput,
  SharedCookbook,
  SharedRecipe,
  ShoppingItem,
  UserSettings,
} from '../types';
import { DEFAULT_CATEGORIES } from '../types';

function userSubcollection(uid: string, name: string) {
  return collection(db, 'users', uid, name);
}

export function normalizeRecipeDoc(id: string, raw: Record<string, unknown>): Recipe {
  return {
    id,
    name: String(raw.name ?? 'Uten navn'),
    category: String(raw.category ?? ''),
    bookId: raw.bookId ? String(raw.bookId) : null,
    source: String(raw.source ?? ''),
    ingredients: ingredientsToString(raw.ingredients),
    instructions: String(raw.instructions ?? ''),
    servings: raw.servings !== undefined && raw.servings !== null ? String(raw.servings) : '',
    prepTime: raw.prepTime !== undefined && raw.prepTime !== null ? String(raw.prepTime) : '',
    notes: String(raw.notes ?? ''),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String).filter(Boolean) : [],
    images: Array.isArray(raw.images) ? raw.images.map(String).filter(Boolean) : [],
    imageRotations:
      raw.imageRotations && typeof raw.imageRotations === 'object'
        ? (raw.imageRotations as Record<number, number>)
        : undefined,
    favorite: Boolean(raw.favorite),
    aiGenerated: Boolean(raw.aiGenerated),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export function normalizeBookDoc(id: string, raw: Record<string, unknown>): Cookbook {
  return {
    id,
    name: String(raw.name ?? 'Uten tittel'),
    description: String(raw.description ?? ''),
    owner: String(raw.owner ?? ''),
    year: String(raw.year ?? ''),
    coverImage: raw.coverImage ? String(raw.coverImage) : null,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export function normalizePantryDoc(id: string, raw: Record<string, unknown>): PantryItem {
  const validCats = new Set(['meieri', 'gronnsaker', 'kjott_fisk', 'torrvarer', 'krydder', 'fryser', 'annet']);
  const rawCat = String(raw.category ?? 'annet');
  return {
    id,
    name: String(raw.name ?? ''),
    quantity: Number(raw.quantity) > 0 ? Number(raw.quantity) : 1,
    unit: String(raw.unit ?? 'stk'),
    category: (validCats.has(rawCat) ? rawCat : 'annet') as PantryItem['category'],
    expiryDate: raw.expiryDate ? String(raw.expiryDate) : undefined,
    notes: raw.notes ? String(raw.notes) : undefined,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

// ===== Public Profile =====
export async function syncPublicProfile(profile: PublicProfile): Promise<void> {
  await setDoc(
    doc(db, 'publicProfiles', profile.uid),
    {
      uid: profile.uid,
      email: profile.email.toLowerCase(),
      displayName: profile.displayName || 'Kokk',
      photoURL: profile.photoURL || null,
      isPublic: profile.isPublic !== false,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// ===== Categories =====
export async function ensureDefaultCategories(uid: string, existing: Category[]): Promise<void> {
  const existingIds = new Set(existing.map((c) => c.id));
  const missing = DEFAULT_CATEGORIES.filter((c) => !existingIds.has(c.id));
  if (missing.length === 0) return;

  const batch = writeBatch(db);
  for (const cat of missing) {
    batch.set(doc(db, 'users', uid, 'categories', cat.id), {
      ...cat,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  }
  await batch.commit();
}

export async function saveCategory(uid: string, category: Category): Promise<void> {
  await setDoc(
    doc(db, 'users', uid, 'categories', category.id),
    { ...category, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function deleteCategory(uid: string, categoryId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'categories', categoryId));
}

// ===== Recipes =====
export async function saveRecipe(
  uid: string,
  recipe: Partial<RecipeInput>,
  existingId?: string
): Promise<string> {
  const payload = {
    ...recipe,
    updatedAt: serverTimestamp(),
  };

  if (existingId) {
    await setDoc(doc(db, 'users', uid, 'recipes', existingId), payload, { merge: true });
    return existingId;
  }

  const ref = await addDoc(userSubcollection(uid, 'recipes'), {
    ...payload,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function deleteRecipe(uid: string, recipeId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'recipes', recipeId));
}

// ===== Cookbooks =====
export async function saveCookbook(
  uid: string,
  book: Partial<CookbookInput>,
  existingId?: string
): Promise<string> {
  const payload = {
    ...book,
    updatedAt: serverTimestamp(),
  };
  if (existingId) {
    await setDoc(doc(db, 'users', uid, 'books', existingId), payload, { merge: true });
    return existingId;
  }
  const ref = await addDoc(userSubcollection(uid, 'books'), {
    ...payload,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function deleteCookbook(uid: string, bookId: string, affectedRecipeIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', uid, 'books', bookId));
  for (const rid of affectedRecipeIds) {
    batch.set(doc(db, 'users', uid, 'recipes', rid), { bookId: null, updatedAt: serverTimestamp() }, { merge: true });
  }
  await batch.commit();
}

// ===== Settings, Meal Plan, Shopping List, Favorites =====
export async function saveUserSettings(uid: string, settings: UserSettings): Promise<void> {
  await setDoc(
    doc(db, 'users', uid, 'settings', 'user-settings'),
    { ...settings, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function saveMealPlan(uid: string, mealPlan: MealPlan): Promise<void> {
  await setDoc(
    doc(db, 'users', uid, 'settings', 'mealPlan'),
    { data: mealPlan, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function saveShoppingList(uid: string, list: ShoppingItem[]): Promise<void> {
  const clean = stripUndefinedDeep(normalizeShoppingList(list));
  await setDoc(
    doc(db, 'users', uid, 'settings', 'shoppingList'),
    { data: clean, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function saveFavorites(uid: string, favoriteIds: string[]): Promise<void> {
  await setDoc(
    doc(db, 'users', uid, 'settings', 'favorites'),
    { data: Array.from(new Set(favoriteIds)), updatedAt: serverTimestamp() },
    { merge: true }
  );
}

// ===== Shared Household (Partner-synced Meal Plan & Shopping List) =====
function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export async function createHousehold(input: {
  owner: HouseholdMember;
  name: string;
  initialMealPlan: MealPlan;
  initialShoppingList: ShoppingItem[];
}): Promise<Household> {
  const inviteCode = generateInviteCode();
  const householdRef = doc(collection(db, 'households'));
  const cleanList = stripUndefinedDeep(normalizeShoppingList(input.initialShoppingList));
  const cleanMealPlan = stripUndefinedDeep(input.initialMealPlan || {});
  const cleanOwner: HouseholdMember = {
    uid: input.owner.uid,
    email: String(input.owner.email || '').toLowerCase(),
    displayName: String(input.owner.displayName || input.owner.email || 'Medlem'),
  };

  const data: Omit<Household, 'id'> = {
    name: input.name.trim() || 'Vår husstand',
    inviteCode,
    ownerUid: cleanOwner.uid,
    memberUids: [cleanOwner.uid],
    members: [cleanOwner],
    mealPlan: cleanMealPlan,
    shoppingList: cleanList,
  };

  await setDoc(householdRef, {
    ...stripUndefinedDeep(data),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await setDoc(doc(db, 'householdInvites', inviteCode), {
    householdId: householdRef.id,
    householdName: data.name,
    ownerUid: input.owner.uid,
    createdAt: serverTimestamp(),
  });

  await setDoc(
    doc(db, 'users', input.owner.uid, 'settings', 'user-settings'),
    { householdId: householdRef.id, updatedAt: serverTimestamp() },
    { merge: true }
  );

  return { id: householdRef.id, ...data };
}

export async function joinHouseholdByCode(
  codeRaw: string,
  member: HouseholdMember
): Promise<string> {
  const code = codeRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) {
    throw new Error('Ugyldig invitasjonskode');
  }

  const inviteSnap = await getDoc(doc(db, 'householdInvites', code));
  if (!inviteSnap.exists()) {
    throw new Error('Fant ingen husstand med den koden. Sjekk koden og prøv igjen.');
  }

  const householdId = String(inviteSnap.data()?.householdId || '');
  if (!householdId) {
    throw new Error('Invitasjonskoden er utløpt.');
  }

  await updateDoc(doc(db, 'households', householdId), {
    memberUids: arrayUnion(member.uid),
    members: arrayUnion({
      uid: member.uid,
      email: member.email.toLowerCase(),
      displayName: member.displayName || member.email,
    }),
    updatedAt: serverTimestamp(),
  });

  await setDoc(
    doc(db, 'users', member.uid, 'settings', 'user-settings'),
    { householdId, updatedAt: serverTimestamp() },
    { merge: true }
  );

  return householdId;
}

export async function leaveHousehold(uid: string, household: Household): Promise<void> {
  const remainingMembers = (household.members || []).filter((m) => m.uid !== uid);
  await updateDoc(doc(db, 'households', household.id), {
    memberUids: arrayRemove(uid),
    members: remainingMembers,
    updatedAt: serverTimestamp(),
  });

  await setDoc(
    doc(db, 'users', uid, 'settings', 'user-settings'),
    { householdId: null, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function saveHouseholdMealPlan(householdId: string, mealPlan: MealPlan): Promise<void> {
  await updateDoc(doc(db, 'households', householdId), {
    mealPlan: stripUndefinedDeep(mealPlan || {}),
    updatedAt: serverTimestamp(),
  });
}

export async function saveHouseholdShoppingList(
  householdId: string,
  list: ShoppingItem[]
): Promise<void> {
  await updateDoc(doc(db, 'households', householdId), {
    shoppingList: stripUndefinedDeep(normalizeShoppingList(list)),
    updatedAt: serverTimestamp(),
  });
}

export function subscribeHousehold(
  householdId: string,
  onChange: (household: Household | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'households', householdId),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onChange({
        id: snap.id,
        name: String(d.name ?? 'Vår husstand'),
        inviteCode: String(d.inviteCode ?? ''),
        ownerUid: String(d.ownerUid ?? ''),
        memberUids: Array.isArray(d.memberUids) ? d.memberUids.map(String) : [],
        members: Array.isArray(d.members) ? (d.members as HouseholdMember[]) : [],
        mealPlan: (d.mealPlan as MealPlan) || {},
        shoppingList: normalizeShoppingList(d.shoppingList),
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      });
    },
    () => onChange(null)
  );
}

// ===== Pantry =====
export async function savePantryItem(
  uid: string,
  item: Omit<PantryItem, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const payload = { ...stripUndefinedDeep(item), updatedAt: serverTimestamp() };
  if (existingId) {
    await setDoc(doc(db, 'users', uid, 'pantry', existingId), payload, { merge: true });
    return existingId;
  }
  const ref = await addDoc(userSubcollection(uid, 'pantry'), {
    ...payload,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function deletePantryItem(uid: string, itemId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'pantry', itemId));
}

// ===== Friends & Sharing =====
export async function findProfileByEmail(email: string): Promise<PublicProfile | null> {
  const clean = email.trim().toLowerCase();
  if (!clean) return null;
  const q = query(collection(db, 'publicProfiles'), where('email', '==', clean), limit(1));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const d = snap.docs[0].data();
  return {
    uid: String(d.uid || snap.docs[0].id),
    email: String(d.email || clean),
    displayName: String(d.displayName || clean),
    photoURL: d.photoURL ? String(d.photoURL) : null,
    isPublic: d.isPublic !== false,
  };
}

export async function sendFriendRequest(
  from: { uid: string; email: string; displayName: string; photoURL: string | null },
  to: PublicProfile
): Promise<void> {
  await addDoc(collection(db, 'friendRequests'), {
    fromUid: from.uid,
    fromEmail: from.email.toLowerCase(),
    fromName: from.displayName || from.email,
    fromPhoto: from.photoURL || null,
    toUid: to.uid,
    toEmail: to.email.toLowerCase(),
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}

export async function acceptFriendRequest(
  currentUser: { uid: string; email: string; displayName: string; photoURL: string | null },
  request: FriendRequest
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'friendRequests', request.id), {
    status: 'accepted',
    acceptedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'users', currentUser.uid, 'friends', request.fromUid),
    {
      friendUid: request.fromUid,
      email: request.fromEmail,
      displayName: request.fromName,
      photoURL: request.fromPhoto || null,
      addedAt: serverTimestamp(),
    },
    { merge: true }
  );
  batch.set(
    doc(db, 'users', request.fromUid, 'friends', currentUser.uid),
    {
      friendUid: currentUser.uid,
      email: currentUser.email.toLowerCase(),
      displayName: currentUser.displayName || currentUser.email,
      photoURL: currentUser.photoURL || null,
      addedAt: serverTimestamp(),
    },
    { merge: true }
  );
  await batch.commit();
}

export async function declineFriendRequest(requestId: string): Promise<void> {
  await deleteDoc(doc(db, 'friendRequests', requestId));
}

export async function removeFriend(uid: string, friendUid: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'friends', friendUid));
}

export async function shareRecipeWithFriend(
  from: { uid: string; displayName: string; email: string },
  toUid: string,
  recipe: Recipe
): Promise<void> {
  const { id: _id, createdAt: _c, updatedAt: _u, bookId: _b, ...cleanRecipe } = recipe;
  await addDoc(collection(db, 'sharedRecipes'), {
    fromUid: from.uid,
    fromName: from.displayName || from.email,
    fromEmail: from.email.toLowerCase(),
    toUid,
    recipe: cleanRecipe,
    viewed: false,
    accepted: false,
    sharedAt: serverTimestamp(),
  });
}

export async function shareCookbookWithFriend(
  from: { uid: string; displayName: string; email: string },
  toUid: string,
  book: Cookbook,
  recipes: Recipe[]
): Promise<void> {
  const { id: _id, createdAt: _c, updatedAt: _u, ...cleanBook } = book;
  // Strip large images if combined size exceeds safe Firestore threshold (~850 KB)
  const cleanRecipes = recipes.map(({ id: _rid, bookId: _bid, createdAt: _rc, updatedAt: _ru, ...rest }) => rest);
  await addDoc(collection(db, 'sharedCookbooks'), {
    fromUid: from.uid,
    fromName: from.displayName || from.email,
    fromEmail: from.email.toLowerCase(),
    toUid,
    cookbookName: book.name,
    cookbook: cleanBook,
    recipes: cleanRecipes,
    viewed: false,
    accepted: false,
    sharedAt: serverTimestamp(),
  });
}

export async function deleteSharedRecipe(shareId: string): Promise<void> {
  await deleteDoc(doc(db, 'sharedRecipes', shareId));
}

export async function markSharedRecipeAccepted(shareId: string): Promise<void> {
  await updateDoc(doc(db, 'sharedRecipes', shareId), { accepted: true, viewed: true });
}

export async function deleteSharedCookbook(shareId: string): Promise<void> {
  await deleteDoc(doc(db, 'sharedCookbooks', shareId));
}

export async function markSharedCookbookAccepted(shareId: string): Promise<void> {
  await updateDoc(doc(db, 'sharedCookbooks', shareId), { accepted: true, viewed: true });
}

// ===== T3 Code Local AI Agent Queue & Config =====
export async function saveAiConfig(config: AiConfig): Promise<void> {
  await setDoc(
    doc(db, 'system', 'aiConfig'),
    {
      ownerUid: config.ownerUid,
      ownerEmail: config.ownerEmail.toLowerCase(),
      allowedEmails: Array.from(
        new Set(config.allowedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
      ),
      pausedEmails: Array.from(
        new Set((config.pausedEmails || []).map((e) => e.trim().toLowerCase()).filter(Boolean))
      ),
      dailyLimit: Math.max(1, Math.min(200, Math.round(config.dailyLimit || 15))),
      ...(config.modelQueue ? { modelQueue: config.modelQueue } : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function createMatpratSearchJob(input: {
  uid: string;
  userEmail: string;
  query: string;
}): Promise<string> {
  const ref = await addDoc(collection(db, 'aiJobs'), {
    uid: input.uid,
    userEmail: input.userEmail.toLowerCase(),
    jobType: 'matprat_search',
    status: 'pending',
    mode: 'preview',
    bookId: null,
    images: [],
    matpratQuery: input.query.trim(),
    progress: 'Søker på MatPrat.no...',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function createMatpratImportJob(input: {
  uid: string;
  userEmail: string;
  url: string;
  bookId: string | null;
}): Promise<string> {
  const ref = await addDoc(collection(db, 'aiJobs'), {
    uid: input.uid,
    userEmail: input.userEmail.toLowerCase(),
    jobType: 'matprat_import',
    status: 'pending',
    mode: 'auto_save',
    bookId: input.bookId || null,
    images: [],
    matpratUrl: input.url.trim(),
    progress: 'Henter oppskrift fra MatPrat.no...',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function createFindRecipeImageJob(input: {
  uid: string;
  userEmail: string;
  recipeName: string;
  recipeId?: string;
}): Promise<string> {
  const ref = await addDoc(collection(db, 'aiJobs'), {
    uid: input.uid,
    userEmail: input.userEmail.toLowerCase(),
    jobType: 'find_recipe_image',
    status: 'pending',
    mode: input.recipeId ? 'auto_save' : 'preview',
    bookId: null,
    images: [],
    recipeName: input.recipeName.trim(),
    ...(input.recipeId ? { recipeId: input.recipeId } : {}),
    progress: `Finner matbilde for «${input.recipeName.trim()}»...`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function createAiScanJob(input: {
  uid: string;
  userEmail: string;
  mode: 'auto_save' | 'preview';
  bookId: string | null;
  hint?: string;
  images: string[];
  rawText?: string;
}): Promise<string> {
  const ref = await addDoc(collection(db, 'aiJobs'), {
    uid: input.uid,
    userEmail: input.userEmail.toLowerCase(),
    jobType: 'recipe',
    status: 'pending',
    mode: input.mode,
    bookId: input.bookId || null,
    hint: input.hint?.trim() || '',
    images: input.images,
    rawText: input.rawText?.trim() || '',
    progress: 'Venter på lokal T3 Code-agent...',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function createFridgeScanJob(input: {
  uid: string;
  userEmail: string;
  images: string[];
  desiredMealsText: string;
  desiredRecipes: Array<{ name: string; ingredients: string }>;
  existingPantry: Array<{ name: string; quantity: number; unit: string }>;
  addToPantry: boolean;
  addMissingToShoppingList: boolean;
}): Promise<string> {
  const ref = await addDoc(collection(db, 'aiJobs'), {
    uid: input.uid,
    userEmail: input.userEmail.toLowerCase(),
    jobType: 'fridge',
    status: 'pending',
    mode: input.addToPantry || input.addMissingToShoppingList ? 'auto_save' : 'preview',
    bookId: null,
    images: input.images,
    desiredMealsText: input.desiredMealsText.trim(),
    desiredRecipes: input.desiredRecipes.slice(0, 20).map((r) => ({
      name: String(r.name || ''),
      ingredients: String(r.ingredients || '').slice(0, 600),
    })),
    existingPantry: input.existingPantry.slice(0, 80).map((p) => ({
      name: String(p.name || ''),
      quantity: Number.isFinite(p.quantity) ? p.quantity : 1,
      unit: String(p.unit || 'stk'),
    })),
    addToPantry: input.addToPantry,
    addMissingToShoppingList: input.addMissingToShoppingList,
    progress: 'Venter på lokal T3 Code-agent...',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function deleteAiJob(jobId: string): Promise<void> {
  await deleteDoc(doc(db, 'aiJobs', jobId));
}

// ===== AI Kitchen Chat =====
export async function sendAiChatMessage(input: {
  uid: string;
  userEmail: string;
  message: string;
  images?: string[];
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  pantry: Array<{ id: string; name: string; quantity: number; unit: string; expiryDate?: string }>;
  recipes: Array<{ id: string; name: string; category: string; ingredients: string }>;
  books: Array<{ id: string; name: string }>;
  shoppingList: Array<{ text: string; checked: boolean }>;
  mealPlan: MealPlan;
}): Promise<string> {
  // 1. Save user message immediately in conversation history
  await addDoc(userSubcollection(input.uid, 'aiChat'), {
    role: 'user',
    text: input.message.trim(),
    images: input.images || [],
    createdAt: serverTimestamp(),
  });

  // 2. Enqueue job for local T3 Code agent
  const ref = await addDoc(collection(db, 'aiJobs'), {
    uid: input.uid,
    userEmail: input.userEmail.toLowerCase(),
    jobType: 'chat',
    status: 'pending',
    mode: 'auto_save',
    bookId: null,
    images: input.images || [],
    chatPrompt: input.message.trim(),
    chatHistory: input.history.slice(-10).map((m) => ({
      role: m.role,
      text: String(m.text || '').slice(0, 1200),
    })),
    contextSnapshot: {
      pantry: input.pantry.slice(0, 80).map((p) => ({
        id: String(p.id || ''),
        name: String(p.name || ''),
        quantity: Number.isFinite(p.quantity) ? p.quantity : 1,
        unit: String(p.unit || 'stk'),
        ...(p.expiryDate ? { expiryDate: String(p.expiryDate) } : {}),
      })),
      recipes: input.recipes.slice(0, 60).map((r) => ({
        id: String(r.id || ''),
        name: String(r.name || ''),
        category: String(r.category || ''),
        ingredients: String(r.ingredients || '').slice(0, 450),
      })),
      books: input.books.slice(0, 40).map((b) => ({ id: String(b.id || ''), name: String(b.name || '') })),
      shoppingList: input.shoppingList.filter((i) => !i.checked).slice(0, 50).map((i) => String(i.text || '')),
      mealPlan: Object.fromEntries(
        Object.entries(input.mealPlan || {})
          .slice(0, 21)
          .map(([k, v]) => [
            k,
            {
              name: String(v?.name || ''),
              ...(v?.recipeId ? { recipeId: String(v.recipeId) } : {}),
              ...(v?.ingredients ? { ingredients: String(v.ingredients).slice(0, 300) } : {}),
            },
          ])
      ),
      today: new Date().toISOString().slice(0, 10),
    },
    progress: 'Kjøkken-AI tenker...',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function clearAiChatHistory(uid: string, messageIds: string[]): Promise<void> {
  if (messageIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of messageIds) {
    batch.delete(doc(db, 'users', uid, 'aiChat', id));
  }
  await batch.commit();
}

// ===== Real-time Subscriptions =====
export interface SubscriptionCallbacks {
  onRecipes: (recipes: Recipe[]) => void;
  onBooks: (books: Cookbook[]) => void;
  onCategories: (categories: Category[]) => void;
  onPantry: (items: PantryItem[]) => void;
  onSettings: (settings: Partial<UserSettings>) => void;
  onMealPlan: (plan: MealPlan) => void;
  onShoppingList: (list: ShoppingItem[]) => void;
  onFavorites: (ids: string[]) => void;
  onFriends: (friends: Friend[]) => void;
  onFriendRequests: (reqs: FriendRequest[]) => void;
  onSharedRecipes: (shares: SharedRecipe[]) => void;
  onSharedCookbooks: (shares: SharedCookbook[]) => void;
  onAiStatus: (status: AiAgentStatus | null) => void;
  onAiConfig: (config: AiConfig | null) => void;
  onAiJobs: (jobs: AiJob[]) => void;
  onAiChat: (messages: ChatMessage[]) => void;
  onAiUsage?: (usage: AiUsageRecord[]) => void;
}

export function subscribeAdminUsage(onUsage: (usage: AiUsageRecord[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'aiUsage'),
    (snap) => {
      const list = snap.docs
        .map((d) => ({ uid: d.id, ...(d.data() as Omit<AiUsageRecord, 'uid'>) }))
        .sort((a, b) => (b.todayCount || 0) - (a.todayCount || 0) || (b.totalCount || 0) - (a.totalCount || 0));
      onUsage(list);
    },
    () => onUsage([])
  );
}

export function subscribeUserData(uid: string, cb: SubscriptionCallbacks): () => void {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(userSubcollection(uid, 'recipes'), (snap) => {
      const list = snap.docs
        .map((d) => normalizeRecipeDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
      cb.onRecipes(list);
    })
  );

  unsubs.push(
    onSnapshot(userSubcollection(uid, 'books'), (snap) => {
      const list = snap.docs
        .map((d) => normalizeBookDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
      cb.onBooks(list);
    })
  );

  unsubs.push(
    onSnapshot(userSubcollection(uid, 'categories'), (snap) => {
      const existing = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          name: String(data.name ?? d.id),
          icon: String(data.icon ?? '📝'),
        };
      });
      if (existing.length < DEFAULT_CATEGORIES.length) {
        ensureDefaultCategories(uid, existing).catch(() => {});
      }
      const map = new Map(existing.map((c) => [c.id, c]));
      for (const def of DEFAULT_CATEGORIES) {
        if (!map.has(def.id)) map.set(def.id, def);
      }
      cb.onCategories(Array.from(map.values()));
    })
  );

  unsubs.push(
    onSnapshot(userSubcollection(uid, 'pantry'), (snap) => {
      const items = snap.docs
        .map((d) => normalizePantryDoc(d.id, d.data() as Record<string, unknown>))
        .filter((item) => item.name.trim().length > 0);
      cb.onPantry(items);
    })
  );

  unsubs.push(
    onSnapshot(userSubcollection(uid, 'settings'), (snap) => {
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        if (d.id === 'user-settings') {
          cb.onSettings({
            darkMode: Boolean(data.darkMode),
            fontSize:
              data.fontSize === 'small' || data.fontSize === 'large' ? data.fontSize : 'normal',
            profilePublic: data.profilePublic !== false,
            householdId: data.householdId ? String(data.householdId) : null,
          });
        } else if (d.id === 'mealPlan') {
          cb.onMealPlan((data.data as MealPlan) || {});
        } else if (d.id === 'shoppingList') {
          cb.onShoppingList(normalizeShoppingList(data.data));
        } else if (d.id === 'favorites') {
          cb.onFavorites(Array.isArray(data.data) ? (data.data as string[]) : []);
        }
      }
    })
  );

  unsubs.push(
    onSnapshot(userSubcollection(uid, 'friends'), (snap) => {
      cb.onFriends(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            friendUid: String(data.friendUid ?? d.id),
            email: String(data.email ?? ''),
            displayName: String(data.displayName ?? data.email ?? 'Venn'),
            photoURL: data.photoURL ? String(data.photoURL) : null,
            addedAt: data.addedAt,
          };
        })
      );
    })
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'friendRequests'),
        where('toUid', '==', uid),
        where('status', '==', 'pending')
      ),
      (snap) => {
        cb.onFriendRequests(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, 'id'>) }))
        );
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'sharedRecipes'), where('toUid', '==', uid), limit(40)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SharedRecipe, 'id'>) }))
          .sort((a, b) => timestampToMs(b.sharedAt) - timestampToMs(a.sharedAt));
        cb.onSharedRecipes(list);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'sharedCookbooks'), where('toUid', '==', uid), limit(25)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SharedCookbook, 'id'>) }))
          .sort((a, b) => timestampToMs(b.sharedAt) - timestampToMs(a.sharedAt));
        cb.onSharedCookbooks(list);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'system', 'aiAgentStatus'),
      (snap) => {
        cb.onAiStatus(snap.exists() ? (snap.data() as AiAgentStatus) : null);
      },
      () => cb.onAiStatus(null)
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'system', 'aiConfig'),
      (snap) => {
        cb.onAiConfig(snap.exists() ? (snap.data() as AiConfig) : null);
      },
      () => cb.onAiConfig(null)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'aiJobs'), where('uid', '==', uid), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AiJob, 'id'>) }))
          .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
        cb.onAiJobs(list);
      },
      () => cb.onAiJobs([])
    )
  );

  unsubs.push(
    onSnapshot(
      userSubcollection(uid, 'aiChat'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
          .sort((a, b) => timestampToMs(a.createdAt) - timestampToMs(b.createdAt));
        cb.onAiChat(list);
      },
      () => cb.onAiChat([])
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}
