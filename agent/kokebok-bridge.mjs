import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import admin from 'firebase-admin';
import { decodeImageDataUrl, normalizeParsedRecipe } from './recipe-schema.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const SERVICE_ACCOUNT_PATH =
  process.env.FIREBASE_SERVICE_ACCOUNT || path.join(__dirname, 'service-account.json');
const T3_REPO_DIR = process.env.T3_REPO_DIR || 'C:\\t3code\\t3code';
const T3_HOME = process.env.T3CODE_HOME || path.join(process.env.USERPROFILE || '', '.t3');
const TMP_ROOT = path.join(__dirname, '.tmp');
const HEARTBEAT_MS = 45_000;
const WORKFLOW_TIMEOUT_MS = 10 * 60 * 1000;

function findT3Binaries() {
  const binMjs = path.join(T3_REPO_DIR, 'apps', 'server', 'dist', 'bin.mjs');
  if (!fs.existsSync(binMjs)) {
    throw new Error(`Fant ikke T3 Code server binærfil: ${binMjs}`);
  }

  const pnpmDir = path.join(T3_REPO_DIR, 'node_modules', '.pnpm');
  if (!fs.existsSync(pnpmDir)) {
    throw new Error(`Fant ikke ${pnpmDir}`);
  }

  const electronDir = fs
    .readdirSync(pnpmDir)
    .find((entry) => entry.startsWith('electron@'));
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
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('Tidsavbrudd mens vi ventet på svar fra T3 Code-workflow');
}

async function main() {
  if (!fs.existsSync(SERVICE_ACCOUNT_PATH)) {
    console.error(`[FEIL] Mangler Firebase Service Account-nøkkel: ${SERVICE_ACCOUNT_PATH}`);
    console.error('Last ned nøkkelen fra Firebase Console -> Project settings -> Service accounts -> Generate new private key');
    console.error('og lagre den som agent/service-account.json');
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

  async function publishStatus(online, extra = {}) {
    try {
      await statusRef.set(
        {
          online,
          agentName: 'T3 Code Lokal Agent',
          version: '6.0.0',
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

  const activeJobs = new Set();

  async function checkDailyQuota(uid, userEmail) {
    const cfgSnap = await configRef.get();
    if (!cfgSnap.exists) return { allowed: true };
    const cfg = cfgSnap.data() || {};
    const emailLower = String(userEmail || '').toLowerCase();
    if (cfg.ownerUid === uid || (cfg.ownerEmail && cfg.ownerEmail === emailLower)) {
      return { allowed: true };
    }

    const dailyLimit = Number(cfg.dailyLimit) > 0 ? Number(cfg.dailyLimit) : 15;
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const snap = await db
      .collection('aiJobs')
      .where('uid', '==', uid)
      .get();

    const todayCount = snap.docs.filter((d) => {
      const data = d.data();
      const created = data.createdAt?.toMillis?.() || 0;
      return created >= startOfDay.getTime() && data.status !== 'failed';
    }).length;

    if (todayCount > dailyLimit) {
      return {
        allowed: false,
        reason: `Daglig skannegrense (${dailyLimit} per dag) er nådd. Prøv igjen i morgen.`,
      };
    }
    return { allowed: true };
  }

  async function processJob(docSnap) {
    const jobId = docSnap.id;
    if (activeJobs.has(jobId)) return;
    activeJobs.add(jobId);

    const jobRef = docSnap.ref;
    const jobDir = path.join(TMP_ROOT, jobId);

    try {
      // Atomically claim the job so two listeners never double-process it
      const claimed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(jobRef);
        if (!fresh.exists || fresh.data()?.status !== 'pending') return null;
        tx.update(jobRef, {
          status: 'processing',
          progress: 'Forbereder bilder for T3 Code...',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return fresh.data();
      });

      if (!claimed) return;
      console.log(`[Kokebok Agent] Starter jobb ${jobId} fra ${claimed.userEmail}`);

      const quota = await checkDailyQuota(claimed.uid, claimed.userEmail);
      if (!quota.allowed) {
        await jobRef.update({
          status: 'failed',
          error: quota.reason,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return;
      }

      fs.mkdirSync(jobDir, { recursive: true });
      const imagePaths = [];
      const images = Array.isArray(claimed.images) ? claimed.images : [];
      for (let i = 0; i < images.length; i++) {
        const { ext, buffer } = decodeImageDataUrl(images[i]);
        const filePath = path.join(jobDir, `page-${i + 1}.${ext}`);
        fs.writeFileSync(filePath, buffer);
        imagePaths.push(filePath);
      }

      const outputFile = path.join(jobDir, 'result.json');
      const workflowInput = {
        jobId,
        projectPath: PROJECT_ROOT,
        imagePaths,
        rawText: claimed.rawText || '',
        hint: claimed.hint || '',
        outputFile,
      };

      await jobRef.update({
        progress: 'T3 Code AI leser og tolker oppskriften...',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await runT3Cli(binaries, [
        'workflow',
        'start',
        'kokebok-oppskrift',
        '--input',
        JSON.stringify(workflowInput),
        '--key',
        `kokebok-${jobId}`,
      ]);

      const output = await waitForOutputFile(outputFile, WORKFLOW_TIMEOUT_MS);
      if (!output.ok) {
        throw new Error(output.error || 'T3 Code kunne ikke tolke oppskriften');
      }

      const recipe = normalizeParsedRecipe(output.recipe);
      let savedRecipeId = null;

      if (claimed.mode === 'auto_save') {
        const recipeRef = await db
          .collection('users')
          .doc(claimed.uid)
          .collection('recipes')
          .add({
            ...recipe,
            bookId: claimed.bookId || null,
            images,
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
        result: recipe,
        recipeId: savedRecipeId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await publishStatus(true, { activeModel: output.modelUsed || 'T3 Code' });
      console.log(`[Kokebok Agent] Fullførte jobb ${jobId} -> "${recipe.name}" (${output.modelUsed})`);
    } catch (err) {
      console.error(`[Kokebok Agent] Jobb ${jobId} feilet:`, err.message);
      await jobRef
        .update({
          status: 'failed',
          error: err.message || 'Ukjent feil under tolkning',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    } finally {
      activeJobs.delete(jobId);
      fs.rmSync(jobDir, { recursive: true, force: true });
    }
  }

  console.log('[Kokebok Agent] Lytter i sanntid på Firestore aiJobs (status == pending)...');
  db.collection('aiJobs')
    .where('status', '==', 'pending')
    .onSnapshot(
      (snapshot) => {
        for (const docSnap of snapshot.docs) {
          processJob(docSnap);
        }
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
