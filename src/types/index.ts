export interface Category {
  id: string;
  name: string;
  icon: string;
}

export interface Recipe {
  id: string;
  name: string;
  category: string;
  bookId: string | null;
  source: string;
  ingredients: string;
  instructions: string;
  servings: string;
  prepTime: string;
  notes: string;
  tags: string[];
  images: string[];
  imageRotations?: Record<number, number>;
  favorite?: boolean;
  aiGenerated?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RecipeInput = Omit<Recipe, 'id' | 'createdAt' | 'updatedAt'>;

export interface Cookbook {
  id: string;
  name: string;
  description: string;
  owner: string;
  year: string;
  coverImage: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CookbookInput = Omit<Cookbook, 'id' | 'createdAt' | 'updatedAt'>;

export interface MealPlanEntry {
  name: string;
  recipeId?: string;
  ingredients?: string;
}

export type MealPlan = Record<string, MealPlanEntry>;

export interface ShoppingItem {
  text: string;
  checked: boolean;
  addedAt?: number;
  category?: string;
}

export type PantryCategory =
  | 'meieri'
  | 'gronnsaker'
  | 'kjott_fisk'
  | 'torrvarer'
  | 'krydder'
  | 'fryser'
  | 'annet';

export interface PantryItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category: PantryCategory;
  expiryDate?: string; // YYYY-MM-DD
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HouseholdMember {
  uid: string;
  email: string;
  displayName: string;
}

export interface Household {
  id: string;
  name: string;
  inviteCode: string;
  ownerUid: string;
  memberUids: string[];
  members: HouseholdMember[];
  mealPlan: MealPlan;
  shoppingList: ShoppingItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserSettings {
  darkMode: boolean;
  fontSize: 'small' | 'normal' | 'large';
  profilePublic: boolean;
  householdId?: string | null;
}

export interface PublicProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  isPublic?: boolean;
}

export interface Friend {
  id: string;
  friendUid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  addedAt?: unknown;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  fromEmail: string;
  fromName: string;
  fromPhoto: string | null;
  toUid: string;
  toEmail: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt?: unknown;
}

export interface SharedRecipe {
  id: string;
  fromUid: string;
  fromName: string;
  fromEmail?: string;
  toUid: string;
  recipe: Partial<Recipe>;
  viewed?: boolean;
  accepted?: boolean;
  sharedAt?: unknown;
}

export interface SharedCookbook {
  id: string;
  fromUid: string;
  fromName: string;
  fromEmail?: string;
  toUid: string;
  cookbookName: string;
  cookbook: Partial<Cookbook>;
  recipes: Partial<Recipe>[];
  viewed?: boolean;
  accepted?: boolean;
  sharedAt?: unknown;
}

export interface AiAgentStatus {
  online: boolean;
  lastSeen?: unknown;
  agentName?: string;
  activeModel?: string;
  version?: string;
}

export interface CheapModelEntry {
  id: 'haiku' | 'luna' | 'hydrogen' | 'terra' | 'copilot';
  enabled: boolean;
  effort: 'low' | 'medium';
}

export const CHEAP_MODELS_CATALOG: ReadonlyArray<{
  id: CheapModelEntry['id'];
  label: string;
  provider: string;
  defaultEffort: 'low' | 'medium';
  hasEffort: boolean;
}> = [
  { id: 'haiku', label: 'Claude Haiku 5.5', provider: 'Claude (standard #1)', defaultEffort: 'medium', hasEffort: true },
  { id: 'luna', label: 'Codex GPT-6 Luna', provider: 'Codex / OpenAI (standard #2)', defaultEffort: 'medium', hasEffort: true },
  { id: 'terra', label: 'Codex GPT-6.1 Terra', provider: 'Codex / OpenAI (nødløsning)', defaultEffort: 'low', hasEffort: true },
  { id: 'copilot', label: 'GitHub Copilot', provider: 'GitHub Copilot (nødløsning)', defaultEffort: 'low', hasEffort: false },
  { id: 'hydrogen', label: 'Gemini 4 Hydrogen', provider: 'Google Antigravity (siste nødløsning)', defaultEffort: 'low', hasEffort: true },
];

export const DEFAULT_CHEAP_MODEL_QUEUE: CheapModelEntry[] = CHEAP_MODELS_CATALOG.map((m) => ({
  id: m.id,
  enabled: true,
  effort: m.defaultEffort,
}));

export const ADMIN_EMAIL = 'halvor.thorsenh@gmail.com';

export interface AiConfig {
  ownerUid: string;
  ownerEmail: string;
  allowedEmails: string[];
  pausedEmails?: string[];
  dailyLimit: number;
  modelQueue?: CheapModelEntry[];
  updatedAt?: unknown;
}

export interface AiUsageRecord {
  uid: string;
  email: string;
  displayName?: string;
  todayDate: string;
  todayCount: number;
  totalCount: number;
  blockedCount: number;
  lastJobType?: string;
  lastModelUsed?: string;
  lastUsedAt?: unknown;
}

export type AiJobStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type AiJobType = 'recipe' | 'fridge' | 'chat' | 'matprat_search' | 'matprat_import' | 'find_recipe_image';

export interface MatpratSearchResult {
  url: string;
  title: string;
  section: string;
}

export interface ExecutedChatAction {
  type: 'save_recipe' | 'add_shopping' | 'update_pantry' | 'deduct_pantry' | 'set_meal_plan';
  label: string;
  recipeId?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  images?: string[];
  modelUsed?: string;
  executedActions?: ExecutedChatAction[];
  suggestedPrompts?: string[];
  createdAt?: unknown;
}

export interface ParsedRecipeResult {
  name: string;
  category: string;
  source: string;
  ingredients: string;
  instructions: string;
  servings: string;
  prepTime: string;
  notes: string;
  tags: string[];
  suggestedImageUrl?: string;
}

export interface FridgeDetectedItem {
  name: string;
  quantity: number;
  unit: string;
  category: PantryCategory;
}

export interface FridgeScanResult {
  summary: string;
  detectedItems: FridgeDetectedItem[];
  alreadyHaveItems: string[];
  missingShoppingItems: string[];
}

export interface AiJob {
  id: string;
  uid: string;
  userEmail: string;
  jobType?: AiJobType;
  status: AiJobStatus;
  mode: 'auto_save' | 'preview';
  bookId: string | null;
  hint?: string;
  images: string[];
  rawText?: string;
  desiredMealsText?: string;
  desiredRecipes?: Array<{ name: string; ingredients: string }>;
  existingPantry?: Array<{ name: string; quantity: number; unit: string }>;
  addToPantry?: boolean;
  addMissingToShoppingList?: boolean;
  progress?: string;
  modelUsed?: string;
  recipeId?: string;
  result?: ParsedRecipeResult;
  fridgeResult?: FridgeScanResult;
  matpratQuery?: string;
  matpratUrl?: string;
  matpratResults?: MatpratSearchResult[];
  recipeName?: string;
  foundImageUrl?: string;
  pantryAddedCount?: number;
  shoppingAddedCount?: number;
  error?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppRoute =
  | { view: 'dashboard' }
  | { view: 'recipes'; categoryId?: string; favoritesOnly?: boolean; search?: string }
  | { view: 'recipe-detail'; recipeId: string }
  | { view: 'recipe-editor'; recipeId?: string; prefill?: Partial<RecipeInput> }
  | { view: 'ai-scanner'; bookId?: string; tab?: 'recipe' | 'fridge' }
  | { view: 'ai-chat'; initialPrompt?: string }
  | { view: 'matprat'; bookId?: string }
  | { view: 'books' }
  | { view: 'book-detail'; bookId: string }
  | { view: 'book-editor'; bookId?: string }
  | { view: 'planner'; tab?: 'mealplan' | 'shopping' }
  | { view: 'pantry' }
  | { view: 'friends' }
  | { view: 'admin' }
  | { view: 'settings' };

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'forrett', name: 'Forretter', icon: '🥗' },
  { id: 'hovedrett', name: 'Hovedretter', icon: '🍽️' },
  { id: 'dessert', name: 'Desserter', icon: '🍰' },
  { id: 'bakst', name: 'Bakst', icon: '🥧' },
  { id: 'supe', name: 'Supper & Gryter', icon: '🍲' },
  { id: 'salat', name: 'Salater', icon: '🥬' },
  { id: 'fisk', name: 'Fisk & Sjømat', icon: '🐟' },
  { id: 'kjott', name: 'Kjøtt', icon: '🥩' },
  { id: 'vegetar', name: 'Vegetar', icon: '🥕' },
  { id: 'drikke', name: 'Drikke', icon: '🍹' },
  { id: 'sylting', name: 'Sylting & Konservering', icon: '🫙' },
  { id: 'jul', name: 'Julemat', icon: '🎄' },
  { id: 'tradisjon', name: 'Tradisjonsmat', icon: '📜' },
  { id: 'annet', name: 'Annet', icon: '📝' },
];

export const PANTRY_CATEGORIES: { id: PantryCategory; label: string; icon: string }[] = [
  { id: 'meieri', label: 'Meieri & Egg', icon: '🥛' },
  { id: 'gronnsaker', label: 'Frukt & Grønt', icon: '🥕' },
  { id: 'kjott_fisk', label: 'Kjøtt & Fisk', icon: '🐟' },
  { id: 'torrvarer', label: 'Tørrvarer & Baking', icon: '🌾' },
  { id: 'krydder', label: 'Krydder & Oljer', icon: '🧂' },
  { id: 'fryser', label: 'Fryser', icon: '❄️' },
  { id: 'annet', label: 'Annet', icon: '🫙' },
];
