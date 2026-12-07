import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import admin from 'firebase-admin';
import {
  computePantryDeductions,
  decodeImageDataUrl,
  mergeShoppingItems,
  normalizeChatAgentResult,
  normalizeFridgeScanResult,
  normalizeParsedRecipe,
} from './recipe-schema.mjs';
import { resolveSafeModelQueue, validateAiJobSafety } from './guardrails.mjs';
import {
  fetchMatpratRecipe,
  getMatpratSitemapUrls,
  searchMatpratCatalog,
} from './matprat.mjs';
import { findRecipeMainImage } from './recipe-image.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const SERVICE_ACCOUNT_PATH =
  process.env.FIREBASE_SERVICE_ACCOUNT || path.join(__dirname, 'service-account.json');
const T3_REPO_DIR = process.env.T3_REPO_DIR || 'C:\\t3code\\t3code';
const T3_HOME = process.env.T3CODE_HOME || path.join(process.env.USERPROFILE || '', '.t3');
const TMP_ROOT = path.join(__dirname, '.tmp');
const HEARTBEAT_MS = 45_000;
const WORKFLOW_TIMEOUT_MS = 8 * 60 * 1000;
const GUEST_COOLDOWN_MS = 8_000;

function findT3Binaries() {
  const binMjs = path.join(T3_REPO_DIR, 'apps', 'server', 'dist', 'bin.mjs');
  if (!fs.existsSync(binMjs)) {
    throw new Error(`Fant ikke T3 Code server binærfil: ${binMjs}`);
  }
  const pnpmDir = path.join(T3_REPO_DIR, 'node_modules', '.pnpm');
  if (!fs.existsSync(pnpmDir)) {
    throw new Error(`Fant ikke ${pnpmDir}`);
  }
  const electronDir = fs.readdirSync(pnpmDir).find((entry) => entry.startsWith('electron@'));
  if (!electronDir) {
    throw new Error(`Fant ikke electron@* under ${pnpmDir}`);
  }
  const electronExe = path.join(pnpmDir, electronDir, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (!fs.existsSync(electronExe)) {
    throw new Error(`Fant ikke electron.exe: ${electronExe}`);
  }
  return { electronExe, binMjs };
}

function runT3Cli(binaries, args, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(binaries.electronExe, [binaries.binMjs, ...args], {
      cwd: T3_REPO_DIR,
      env: {
        ...process.env,
        T3CODE_HOME: T3_HOME,
        ELECTRON_RUN_AS_NODE: '1',
        T3CODE_DESKTOP_CLI_LAUNCHER: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`T3 CLI tidsavbrudd (${args.join(' ')})`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
      } else {
        reject(new Error(`T3 CLI feilet (kode ${code}): ${stderr.trim() || stdout.trim()}`));
      }
    });
  });
}

async function waitForOutputFile(outputFile, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fs.existsSync(outputFile)) {
      const content = fs.readFileSync(outputFile, 'utf8');
      if (content.trim()) {
        return JSON.parse(content);
      }
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error('Tidsavbrudd mens vi ventet på svar fra T3 Code-workflow');
}

async function main() {
  if (!fs.existsSync(SERVICE_ACCOUNT_PATH)) {
    console.error(`[FEIL] Mangler Firebase Service Account-nøkkel: ${SERVICE_ACCOUNT_PATH}`);
    process.exit(1);
  }

  const binaries = findT3Binaries();
  console.log(`[Kokebok Agent] T3 Code funnet: ${binaries.binMjs}`);

  const serviceAccount = JSON.parse(fs.readFileSync(SERVICE_ACCOUNT_PATH, 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });

  const db = admin.firestore();
  const statusRef = db.collection('system').doc('aiAgentStatus');
  const configRef = db.collection('system').doc('aiConfig');

  async function getConfiguredPrimaryModelLabel() {
    try {
      const cfgSnap = await configRef.get();
      const cfg = cfgSnap.exists ? cfgSnap.data() || {} : {};
      const queue = resolveSafeModelQueue(cfg.modelQueue);
      if (queue[0]) return `${queue[0].instanceId}/${queue[0].model}`;
    } catch {
      // Fallback to default #1 cheap model
    }
    return 'claudeAgent/claude-haiku-5-5';
  }

  async function publishStatus(online, extra = {}) {
    try {
      const activeModel = extra.activeModel || (await getConfiguredPrimaryModelLabel());
      await statusRef.set(
        {
          online,
          agentName: 'T3 Code Lokal Agent (Haiku -> Luna -> nødløsninger)',
          version: '6.3.0',
          activeModel,
          lastSeen: admin.firestore.FieldValue.serverTimestamp(),
          ...extra,
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('[Kokebok Agent] Kunne ikke oppdatere status:', err.message);
    }
  }

  await publishStatus(true);
  const heartbeat = setInterval(() => publishStatus(true), HEARTBEAT_MS);

  const shutdown = async () => {
    clearInterval(heartbeat);
    await publishStatus(false);
    console.log('\n[Kokebok Agent] Stoppet rent.');
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  const ADMIN_EMAIL = 'halvor.thorsenh@gmail.com';
  const activeJobs = new Set();
  const activeUsers = new Set();
  const lastGuestRunAt = new Map();

  async function recordAiUsage({ uid, email, jobType, modelUsed, blocked = false }) {
    const todayDate = new Date().toISOString().slice(0, 10);
    const ref = db.collection('aiUsage').doc(uid);
    try {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const cur = snap.exists ? snap.data() || {} : {};
        const sameDay = cur.todayDate === todayDate;
        tx.set(
          ref,
          {
            uid,
            email: String(email || cur.email || '').toLowerCase(),
            todayDate,
            todayCount: blocked
              ? sameDay
                ? Number(cur.todayCount || 0)
                : 0
              : (sameDay ? Number(cur.todayCount || 0) : 0) + 1,
            totalCount: Number(cur.totalCount || 0) + (blocked ? 0 : 1),
            blockedCount: Number(cur.blockedCount || 0) + (blocked ? 1 : 0),
            lastJobType: jobType,
            ...(modelUsed ? { lastModelUsed: modelUsed } : {}),
            lastUsedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
    } catch (err) {
      console.warn('[Kokebok Agent] Kunne ikke logge aiUsage:', err.message);
    }
  }

  async function resolveOrCreateCookbook(uid, bookName) {
    const wanted = String(bookName || '').trim();
    if (!wanted) return { bookId: null, resolvedName: '' };
    const booksCol = db.collection('users').doc(uid).collection('books');
    const snap = await booksCol.get();
    const wantedLower = wanted.toLowerCase();

    const exact = snap.docs.find((d) => String(d.data()?.name || '').trim().toLowerCase() === wantedLower);
    if (exact) return { bookId: exact.id, resolvedName: String(exact.data().name) };

    const partial = snap.docs.find((d) => {
      const n = String(d.data()?.name || '').trim().toLowerCase();
      return n && (n.includes(wantedLower) || wantedLower.includes(n));
    });
    if (partial) return { bookId: partial.id, resolvedName: String(partial.data().name) };

    // Create the requested cookbook automatically so the user's recipe lands right in it
    const created = await booksCol.add({
      name: wanted,
      description: 'Opprettet av Kjøkken-AI',
      owner: '',
      year: String(new Date().getFullYear()),
      coverImage: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { bookId: created.id, resolvedName: wanted };
  }

  async function getAiConfigAndQuota(uid, userEmail) {
    const cfgSnap = await configRef.get();
    const cfg = cfgSnap.exists ? cfgSnap.data() || {} : {};
    const emailLower = String(userEmail || '').toLowerCase();
    const isOwner =
      emailLower === ADMIN_EMAIL ||
      cfg.ownerUid === uid ||
      (cfg.ownerEmail && cfg.ownerEmail === emailLower);
    const modelOrder = resolveSafeModelQueue(cfg.modelQueue).map((m) => ({
      id: m.id,
      effort: m.effort,
    }));

    if (isOwner) {
      return { allowed: true, isOwner: true, modelOrder };
    }

    const pausedEmails = Array.isArray(cfg.pausedEmails) ? cfg.pausedEmails : [];
    if (pausedEmails.includes(emailLower)) {
      return {
        allowed: false,
        isOwner: false,
        modelOrder,
        reason: 'AI-tilgangen din er midlertidig pauset av administrator.',
      };
    }

    // Cooldown for non-owner users to prevent flooding
    const prevRun = lastGuestRunAt.get(uid) || 0;
    if (Date.now() - prevRun < GUEST_COOLDOWN_MS) {
      return {
        allowed: false,
        isOwner: false,
        modelOrder,
        reason: 'Vent noen sekunder før du sender en ny AI-forespørsel.',
      };
    }

    const dailyLimit = Number(cfg.dailyLimit) > 0 ? Number(cfg.dailyLimit) : 15;
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const snap = await db.collection('aiJobs').where('uid', '==', uid).get();
    const todayAiCount = snap.docs.filter((d) => {
      const data = d.data();
      const t = data.jobType || 'recipe';
      if (t === 'matprat_search' || t === 'matprat_import' || t === 'find_recipe_image') return false;
      const created = data.createdAt?.toMillis?.() || 0;
      return created >= startOfDay.getTime() && data.status !== 'failed';
    }).length;

    if (todayAiCount > dailyLimit) {
      return {
        allowed: false,
        isOwner: false,
        modelOrder,
        reason: `Daglig AI-grense (${dailyLimit} per dag) er nådd. Prøv igjen i morgen.`,
      };
    }

    return { allowed: true, isOwner: false, modelOrder };
  }

  async function upsertPantryItems(uid, detectedItems) {
    if (!detectedItems || detectedItems.length === 0) return 0;
    const pantryCol = db.collection('users').doc(uid).collection('pantry');
    const existingSnap = await pantryCol.get();
    const existingByName = new Map();
    for (const d of existingSnap.docs) {
      const name = String(d.data()?.name ?? '').trim().toLowerCase();
      if (name) existingByName.set(name, d.id);
    }

    const batch = db.batch();
    let count = 0;
    for (const item of detectedItems) {
      const existingId = existingByName.get(item.name.toLowerCase());
      const ref = existingId ? pantryCol.doc(existingId) : pantryCol.doc();
      batch.set(
        ref,
        {
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          category: item.category,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          ...(existingId ? {} : { createdAt: admin.firestore.FieldValue.serverTimestamp() }),
        },
        { merge: true }
      );
      count++;
    }
    await batch.commit();
    return count;
  }

  async function getUserHouseholdId(uid) {
    try {
      const snap = await db.collection('users').doc(uid).collection('settings').doc('user-settings').get();
      return snap.exists && snap.data()?.householdId ? String(snap.data().householdId) : null;
    } catch {
      return null;
    }
  }

  async function appendToShoppingList(uid, missingLines) {
    if (!missingLines || missingLines.length === 0) return 0;
    const householdId = await getUserHouseholdId(uid);

    if (householdId) {
      const hhRef = db.collection('households').doc(householdId);
      const hhSnap = await hhRef.get();
      if (hhSnap.exists) {
        const { items, addedCount } = mergeShoppingItems(hhSnap.data()?.shoppingList, missingLines);
        if (addedCount > 0) {
          await hhRef.set({ shoppingList: items, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
        }
        return addedCount;
      }
    }

    const listRef = db.collection('users').doc(uid).collection('settings').doc('shoppingList');
    const snap = await listRef.get();
    const existingData = snap.exists ? snap.data()?.data : [];
    const { items, addedCount } = mergeShoppingItems(existingData, missingLines);

    if (addedCount > 0) {
      await listRef.set(
        { data: items, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
    return addedCount;
  }

  async function applyPantryDeductions(uid, deductions) {
    if (!deductions || deductions.length === 0) return { removed: 0, updated: 0 };
    const pantryCol = db.collection('users').doc(uid).collection('pantry');
    const snap = await pantryCol.get();
    const existing = snap.docs.map((d) => ({
      id: d.id,
      name: String(d.data()?.name ?? ''),
      quantity: Number(d.data()?.quantity ?? 1),
    }));

    const { toDelete, toUpdate } = computePantryDeductions(existing, deductions);
    if (toDelete.length === 0 && toUpdate.length === 0) {
      return { removed: 0, updated: 0 };
    }

    const batch = db.batch();
    for (const item of toDelete) batch.delete(pantryCol.doc(item.id));
    for (const item of toUpdate) {
      batch.set(
        pantryCol.doc(item.id),
        { quantity: item.quantity, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
    await batch.commit();
    return { removed: toDelete.length, updated: toUpdate.length };
  }

  function findBestRecipeMatch(mealName, candidates) {
    const norm = (s) =>
      String(s ?? '')
        .toLowerCase()
        .replace(/æ/g, 'ae')
        .replace(/ø/g, 'o')
        .replace(/å/g, 'a')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const target = norm(mealName);
    if (!target || !Array.isArray(candidates) || candidates.length === 0) return null;

    const exact = candidates.find((r) => norm(r.name) === target);
    if (exact) return exact;

    const substring = candidates.find((r) => {
      const rn = norm(r.name);
      return rn.length >= 4 && (rn.includes(target) || target.includes(rn));
    });
    if (substring) return substring;

    const targetWords = target.split(/\s+/).filter((w) => w.length >= 3);
    if (targetWords.length === 0) return null;
    let best = null;
    let bestScore = 0;
    for (const r of candidates) {
      const rWords = norm(r.name).split(/\s+/).filter((w) => w.length >= 3);
      if (rWords.length === 0) continue;
      const overlap = targetWords.filter((w) => rWords.includes(w)).length;
      const ratio = overlap / Math.max(targetWords.length, rWords.length);
      if (overlap >= 2 || (overlap === 1 && targetWords.length === 1 && ratio >= 0.5)) {
        if (ratio > bestScore) {
          bestScore = ratio;
          best = r;
        }
      }
    }
    return best;
  }

  async function applyMealPlanUpdates(uid, updates, newlyCreatedRecipes = []) {
    if (!updates || updates.length === 0) return 0;

    // Load user's saved recipes so meal plan entries automatically link to clickable recipeId!
    const userRecipesSnap = await db.collection('users').doc(uid).collection('recipes').get();
    const allRecipes = [
      ...newlyCreatedRecipes,
      ...userRecipesSnap.docs.map((d) => ({
        id: d.id,
        name: String(d.data()?.name ?? ''),
        ingredients: String(d.data()?.ingredients ?? ''),
      })),
    ];

    const buildEntry = (u) => {
      const matched = findBestRecipeMatch(u.mealName, allRecipes);
      const entry = {
        name: matched?.name || u.mealName,
      };
      if (matched?.id) entry.recipeId = matched.id;
      const ing = u.ingredients || matched?.ingredients || '';
      if (ing) entry.ingredients = ing;
      return entry;
    };

    const householdId = await getUserHouseholdId(uid);

    if (householdId) {
      const hhRef = db.collection('households').doc(householdId);
      const hhSnap = await hhRef.get();
      if (hhSnap.exists) {
        const current = hhSnap.data()?.mealPlan || {};
        const next = { ...current };
        for (const u of updates) {
          next[u.dateKey] = buildEntry(u);
        }
        await hhRef.set({ mealPlan: next, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
        return updates.length;
      }
    }

    const ref = db.collection('users').doc(uid).collection('settings').doc('mealPlan');
    const snap = await ref.get();
    const current = (snap.exists ? snap.data()?.data : null) || {};
    const next = { ...current };
    for (const u of updates) {
      next[u.dateKey] = buildEntry(u);
    }
    await ref.set({ data: next, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    return updates.length;
  }

  async function processJob(docSnap, prelockedUid = null) {
    const jobId = docSnap.id;
    if (activeJobs.has(jobId)) return;
    activeJobs.add(jobId);

    const jobRef = docSnap.ref;
    const jobDir = path.join(TMP_ROOT, jobId);
    let lockedUid = prelockedUid;

    try {
      const claimed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(jobRef);
        if (!fresh.exists || fresh.data()?.status !== 'pending') return null;
        tx.update(jobRef, {
          status: 'processing',
          progress: 'Behandler forespørsel...',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return fresh.data();
      });

      if (!claimed) return;
      const jobType = String(claimed.jobType || 'recipe');
      console.log(`[Kokebok Agent] Starter ${jobType}-jobb ${jobId} fra ${claimed.userEmail}`);

      // ===== ZERO-AI-TOKEN MATPRAT SEARCH & IMPORT =====
      if (jobType === 'matprat_search') {
        const queryText = String(claimed.matpratQuery || '').trim();
        const urls = await getMatpratSitemapUrls();
        const results = searchMatpratCatalog(urls, queryText, 18);
        await jobRef.update({
          status: 'completed',
          progress: `Fant ${results.length} oppskrifter på MatPrat.no`,
          matpratResults: results,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`[Kokebok Agent] MatPrat-søk "${queryText}" -> ${results.length} treff (0 AI-tokens)`);
        return;
      }

      if (jobType === 'matprat_import') {
        const parsed = await fetchMatpratRecipe(claimed.matpratUrl);
        const recipeRef = await db
          .collection('users')
          .doc(claimed.uid)
          .collection('recipes')
          .add({
            ...parsed,
            bookId: claimed.bookId || null,
            aiGenerated: false,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });

        await jobRef.update({
          status: 'completed',
          progress: `Importerte «${parsed.name}» fra MatPrat.no`,
          result: parsed,
          recipeId: recipeRef.id,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`[Kokebok Agent] MatPrat-import -> "${parsed.name}" (0 AI-tokens)`);
        return;
      }

      if (jobType === 'find_recipe_image') {
        const recipeName = String(claimed.recipeName || claimed.matpratQuery || '').trim();
        const found = await findRecipeMainImage(recipeName, String(claimed.imageQuery || ''));
        if (!found) {
          await jobRef.update({
            status: 'failed',
            error: `Fant ikke et godt matbilde for «${recipeName}». Prøv et enklere rettnavn eller last opp eget bilde.`,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          return;
        }

        if (claimed.recipeId) {
          const rRef = db.collection('users').doc(claimed.uid).collection('recipes').doc(claimed.recipeId);
          const snap = await rRef.get();
          if (snap.exists) {
            const currentImages = Array.isArray(snap.data()?.images) ? snap.data().images : [];
            const deduped = [found.imageUrl, ...currentImages.filter((u) => u !== found.imageUrl)];
            await rRef.set(
              {
                images: deduped,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
        }

        await jobRef.update({
          status: 'completed',
          progress: `Fant hovedbilde (${found.source}) for «${recipeName}»`,
          foundImageUrl: found.imageUrl,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`[Kokebok Agent] Fant hovedbilde for "${recipeName}" via ${found.source} (0 AI-tokens)`);
        return;
      }

      // ===== AI JOBS (STRICT GUARDRAILS + CHEAP MODELS ONLY) =====
      // Queueing is handled before claiming in drainQueue(); keep activeUsers lock as safety guard.
      if (lockedUid !== claimed.uid) {
        activeUsers.add(claimed.uid);
        lockedUid = claimed.uid;
      }

      const textToCheck = [
        claimed.chatPrompt || '',
        claimed.rawText || '',
        claimed.hint || '',
        claimed.desiredMealsText || '',
      ].join('\n');
      const images = Array.isArray(claimed.images) ? claimed.images : [];

      const safety = validateAiJobSafety({
        jobType,
        text: textToCheck,
        imagesCount: images.length,
      });
      if (!safety.ok) {
        await recordAiUsage({ uid: claimed.uid, email: claimed.userEmail, jobType, blocked: true });
        if (jobType === 'chat') {
          await db.collection('users').doc(claimed.uid).collection('aiChat').add({
            role: 'assistant',
            text: safety.reason,
            executedActions: [],
            suggestedPrompts: [],
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
        await jobRef.update({
          status: 'failed',
          error: safety.reason,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.warn(`[Kokebok Agent] Blokkert av sikkerhetsregler (${jobId}): ${safety.reason}`);
        return;
      }

      const access = await getAiConfigAndQuota(claimed.uid, claimed.userEmail);
      if (!access.allowed) {
        await jobRef.update({
          status: 'failed',
          error: access.reason,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return;
      }
      if (!access.isOwner) {
        lastGuestRunAt.set(claimed.uid, Date.now());
      }

      fs.mkdirSync(jobDir, { recursive: true });
      const imagePaths = [];
      for (let i = 0; i < images.length; i++) {
        const { ext, buffer } = decodeImageDataUrl(images[i]);
        const filePath = path.join(jobDir, `page-${i + 1}.${ext}`);
        fs.writeFileSync(filePath, buffer);
        imagePaths.push(filePath);
      }

      const outputFile = path.join(jobDir, 'result.json');

      if (jobType === 'chat') {
        await jobRef.update({
          progress: 'Kjøkken-AI sjekker kjøleskapet og kokeboka di...',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        const ctx = claimed.contextSnapshot || {};
        const mealPlanObj = ctx.mealPlan && typeof ctx.mealPlan === 'object' ? ctx.mealPlan : {};
        const mealPlanSummary = Object.entries(mealPlanObj)
          .slice(0, 14)
          .map(([d, v]) => `- ${d}: ${v?.name || ''}`)
          .join('\n');

        const workflowInput = {
          jobId,
          projectPath: PROJECT_ROOT,
          prompt: claimed.chatPrompt || '',
          imagePaths,
          history: Array.isArray(claimed.chatHistory) ? claimed.chatHistory : [],
          today: ctx.today || new Date().toISOString().slice(0, 10),
          pantry: Array.isArray(ctx.pantry) ? ctx.pantry : [],
          recipes: Array.isArray(ctx.recipes) ? ctx.recipes : [],
          books: Array.isArray(ctx.books) ? ctx.books.map((b) => ({ name: String(b?.name || '') })).filter((b) => b.name) : [],
          shoppingList: Array.isArray(ctx.shoppingList) ? ctx.shoppingList : [],
          mealPlanSummary,
          modelOrder: access.modelOrder,
          outputFile,
        };

        await runT3Cli(binaries, [
          'workflow', 'start', 'kokebok-chat',
          '--input', JSON.stringify(workflowInput),
          '--key', `kokebok-chat-${jobId}`,
        ]);

        const output = await waitForOutputFile(outputFile, WORKFLOW_TIMEOUT_MS);
        if (!output.ok) throw new Error(output.error || 'Kjøkken-AI kunne ikke svare');

        const chatResult = normalizeChatAgentResult(output.chatResult);
        const executedActions = [];
        const newlyCreatedRecipes = [];

        // 1) Import requested MatPrat.no recipes directly into the specified cookbook!
        for (const req of chatResult.matpratToImport || []) {
          try {
            const urls = await getMatpratSitemapUrls();
            const hits = searchMatpratCatalog(urls, req.query, 3);
            if (hits.length > 0) {
              const mpRecipe = await fetchMatpratRecipe(hits[0].url);
              const { bookId, resolvedName } = await resolveOrCreateCookbook(claimed.uid, req.bookName);
              const rRef = await db.collection('users').doc(claimed.uid).collection('recipes').add({
                ...mpRecipe,
                bookId,
                aiGenerated: false,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              });
              newlyCreatedRecipes.push({ id: rRef.id, name: mpRecipe.name, ingredients: mpRecipe.ingredients || '' });
              executedActions.push({
                type: 'save_recipe',
                label: resolvedName
                  ? `MatPrat: «${mpRecipe.name}» → ${resolvedName}`
                  : `MatPrat: «${mpRecipe.name}»`,
                recipeId: rRef.id,
              });
            }
          } catch (mpErr) {
            console.warn(`[Kokebok Agent] MatPrat-import i chat feilet (${req.query}):`, mpErr.message);
          }
        }

        // 2) Save AI-authored recipes (also supporting bookName + automatic appetizing main photo!)
        for (const r of chatResult.recipesToSave) {
          const { bookName, imageQuery, ...recipeFields } = r;
          const { bookId, resolvedName } = await resolveOrCreateCookbook(claimed.uid, bookName);
          const photo = await findRecipeMainImage(r.name, imageQuery || '').catch(() => null);
          const rRef = await db.collection('users').doc(claimed.uid).collection('recipes').add({
            ...recipeFields,
            bookId,
            images: photo?.imageUrl ? [photo.imageUrl] : [],
            aiGenerated: true,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          newlyCreatedRecipes.push({ id: rRef.id, name: r.name, ingredients: recipeFields.ingredients || '' });
          executedActions.push({
            type: 'save_recipe',
            label: resolvedName ? `Lagret «${r.name}» → ${resolvedName}` : `Lagret «${r.name}»`,
            recipeId: rRef.id,
          });
        }

        if (chatResult.shoppingToAdd.length > 0) {
          const added = await appendToShoppingList(claimed.uid, chatResult.shoppingToAdd);
          if (added > 0) {
            executedActions.push({ type: 'add_shopping', label: `La til ${added} varer på handlelisten` });
          }
        }

        if (chatResult.pantryToAdd.length > 0) {
          const count = await upsertPantryItems(claimed.uid, chatResult.pantryToAdd);
          if (count > 0) {
            executedActions.push({ type: 'update_pantry', label: `La til ${count} varer i matkammeret` });
          }
        }

        if (chatResult.pantryToDeduct.length > 0) {
          const { removed, updated } = await applyPantryDeductions(claimed.uid, chatResult.pantryToDeduct);
          if (removed + updated > 0) {
            executedActions.push({
              type: 'deduct_pantry',
              label: `Oppdaterte matkammeret (${removed} fjernet, ${updated} justert)`,
            });
          }
        }

        if (chatResult.mealPlanUpdates.length > 0) {
          const count = await applyMealPlanUpdates(claimed.uid, chatResult.mealPlanUpdates, newlyCreatedRecipes);
          if (count > 0) {
            executedActions.push({
              type: 'set_meal_plan',
              label: `Oppdaterte ukemenyen (${count} dag${count > 1 ? 'er' : ''})`,
            });
          }
        }

        await db.collection('users').doc(claimed.uid).collection('aiChat').add({
          role: 'assistant',
          text: chatResult.reply,
          modelUsed: output.modelUsed || 'T3 Code',
          executedActions,
          suggestedPrompts: chatResult.suggestedPrompts,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        await jobRef.update({
          status: 'completed',
          progress: 'Svarte i Kjøkken-AI',
          modelUsed: output.modelUsed || 'T3 Code',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        await recordAiUsage({
          uid: claimed.uid,
          email: claimed.userEmail,
          jobType: 'chat',
          modelUsed: output.modelUsed || 'T3 Code',
        });
        await publishStatus(true, { activeModel: output.modelUsed || 'T3 Code' });
        console.log(`[Kokebok Agent] Chat fullført (${output.modelUsed}, ${executedActions.length} handlinger)`);
        return;
      }

      if (jobType === 'fridge') {
        await jobRef.update({
          progress: 'T3 Code analyserer kjøleskapet og sjekker hva du mangler...',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        const workflowInput = {
          jobId,
          projectPath: PROJECT_ROOT,
          imagePaths,
          desiredMealsText: claimed.desiredMealsText || '',
          desiredRecipes: Array.isArray(claimed.desiredRecipes) ? claimed.desiredRecipes : [],
          existingPantry: Array.isArray(claimed.existingPantry) ? claimed.existingPantry : [],
          modelOrder: access.modelOrder,
          outputFile,
        };

        await runT3Cli(binaries, [
          'workflow', 'start', 'kokebok-kjoleskap',
          '--input', JSON.stringify(workflowInput),
          '--key', `kokebok-fridge-${jobId}`,
        ]);

        const output = await waitForOutputFile(outputFile, WORKFLOW_TIMEOUT_MS);
        if (!output.ok) throw new Error(output.error || 'T3 Code kunne ikke analysere kjøleskapet');

        const fridgeResult = normalizeFridgeScanResult(output.fridgeResult);
        let pantryAddedCount = 0;
        let shoppingAddedCount = 0;

        if (claimed.addToPantry !== false) {
          pantryAddedCount = await upsertPantryItems(claimed.uid, fridgeResult.detectedItems);
        }
        if (claimed.addMissingToShoppingList !== false) {
          shoppingAddedCount = await appendToShoppingList(claimed.uid, fridgeResult.missingShoppingItems);
        }

        await jobRef.update({
          status: 'completed',
          progress: fridgeResult.summary,
          modelUsed: output.modelUsed || 'T3 Code',
          fridgeResult,
          pantryAddedCount,
          shoppingAddedCount,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        await recordAiUsage({
          uid: claimed.uid,
          email: claimed.userEmail,
          jobType: 'fridge',
          modelUsed: output.modelUsed || 'T3 Code',
        });
        await publishStatus(true, { activeModel: output.modelUsed || 'T3 Code' });
        console.log(`[Kokebok Agent] Kjøleskap fullført (${output.modelUsed})`);
        return;
      }

      // Default: recipe scan
      const workflowInput = {
        jobId,
        projectPath: PROJECT_ROOT,
        imagePaths,
        rawText: claimed.rawText || '',
        hint: claimed.hint || '',
        modelOrder: access.modelOrder,
        outputFile,
      };

      await jobRef.update({
        progress: 'T3 Code AI leser og tolker oppskriften...',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await runT3Cli(binaries, [
        'workflow', 'start', 'kokebok-oppskrift',
        '--input', JSON.stringify(workflowInput),
        '--key', `kokebok-${jobId}`,
      ]);

      const output = await waitForOutputFile(outputFile, WORKFLOW_TIMEOUT_MS);
      if (!output.ok) throw new Error(output.error || 'T3 Code kunne ikke tolke oppskriften');

      const normalized = normalizeParsedRecipe(output.recipe);
      const { imageQuery, ...recipe } = normalized;
      const dishPhoto = await findRecipeMainImage(recipe.name, imageQuery || '').catch(() => null);
      const finalImages = dishPhoto?.imageUrl
        ? [dishPhoto.imageUrl, ...images]
        : images;
      let savedRecipeId = null;

      if (claimed.mode === 'auto_save') {
        const recipeRef = await db.collection('users').doc(claimed.uid).collection('recipes').add({
          ...recipe,
          bookId: claimed.bookId || null,
          images: finalImages,
          aiGenerated: true,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        savedRecipeId = recipeRef.id;
      }

      await jobRef.update({
        status: 'completed',
        progress: savedRecipeId ? 'Lagret automatisk i kokeboka!' : 'Klar til forhåndsvisning',
        modelUsed: output.modelUsed || 'T3 Code',
        result: { ...recipe, ...(dishPhoto?.imageUrl ? { suggestedImageUrl: dishPhoto.imageUrl } : {}) },
        recipeId: savedRecipeId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await recordAiUsage({
        uid: claimed.uid,
        email: claimed.userEmail,
        jobType: 'recipe',
        modelUsed: output.modelUsed || 'T3 Code',
      });
      await publishStatus(true, { activeModel: output.modelUsed || 'T3 Code' });
      console.log(`[Kokebok Agent] Oppskrift fullført -> "${recipe.name}" (${output.modelUsed})`);
    } catch (err) {
      console.error(`[Kokebok Agent] Jobb ${jobId} feilet:`, err.message);
      await jobRef
        .update({
          status: 'failed',
          error: err.message || 'Ukjent feil under behandling',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    } finally {
      activeJobs.delete(jobId);
      if (lockedUid) activeUsers.delete(lockedUid);
      fs.rmSync(jobDir, { recursive: true, force: true });
      setImmediate(() => drainPendingQueue());
    }
  }

  let latestPendingDocs = [];

  function isZeroAiJobType(jobType) {
    return jobType === 'matprat_search' || jobType === 'matprat_import' || jobType === 'find_recipe_image';
  }

  function drainPendingQueue() {
    // Process oldest pending jobs first so multi-page cookbook batches run in exact page order
    const ordered = [...latestPendingDocs].sort((a, b) => {
      const ta = a.data()?.createdAt?.toMillis?.() || 0;
      const tb = b.data()?.createdAt?.toMillis?.() || 0;
      return ta - tb;
    });

    for (const docSnap of ordered) {
      if (activeJobs.has(docSnap.id)) continue;
      const data = docSnap.data();
      if (!data || data.status !== 'pending') continue;
      const jobType = String(data.jobType || 'recipe');

      if (isZeroAiJobType(jobType)) {
        processJob(docSnap);
        continue;
      }

      const uid = String(data.uid || '');
      if (!uid || activeUsers.has(uid)) {
        // Leave pending in queue; will be picked up automatically when current job finishes
        continue;
      }

      activeUsers.add(uid);
      processJob(docSnap, uid);
    }
  }

  console.log('[Kokebok Agent] Lytter i sanntid på Firestore aiJobs (oppskrift, hel kokebok-kø, kjøleskap, chat, MatPrat)...');
  db.collection('aiJobs')
    .where('status', '==', 'pending')
    .onSnapshot(
      (snapshot) => {
        latestPendingDocs = snapshot.docs;
        drainPendingQueue();
      },
      (err) => {
        console.error('[Kokebok Agent] Firestore-lytter feilet:', err.message);
      }
    );
}

main().catch((err) => {
  console.error('[Kokebok Agent] Fatal oppstartsfeil:', err);
  process.exit(1);
});
