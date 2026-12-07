/**
 * Strict allowlist of ONLY the cheapest, weakest, vision-capable models in T3 Code.
 * Expensive models (Claude Opus, Sonnet, GPT Astra/Sol, Gemini Neon/Carbon) are strictly forbidden.
 */
export const ALLOWED_CHEAP_MODELS = [
  {
    id: 'haiku',
    label: 'Claude Haiku 5.5',
    providerLabel: 'Claude',
    instanceId: 'claudeAgent',
    model: 'claude-haiku-5-5',
    optionKey: 'effort',
    defaultEffort: 'medium',
  },
  {
    id: 'luna',
    label: 'Codex GPT-6 Luna',
    providerLabel: 'Codex / OpenAI',
    instanceId: 'codex',
    model: 'gpt-6-luna',
    optionKey: 'reasoningEffort',
    defaultEffort: 'medium',
  },
  {
    id: 'terra',
    label: 'Codex GPT-6.1 Terra',
    providerLabel: 'Codex / OpenAI',
    instanceId: 'codex',
    model: 'gpt-6.1-terra',
    optionKey: 'reasoningEffort',
    defaultEffort: 'low',
  },
  {
    id: 'copilot',
    label: 'GitHub Copilot (nødreserve)',
    providerLabel: 'GitHub Copilot',
    instanceId: 'acpRegistry_github_copilot',
    model: 'default',
    optionKey: null,
    defaultEffort: 'low',
  },
  {
    id: 'hydrogen',
    label: 'Gemini 4 Hydrogen (siste nødløsning)',
    providerLabel: 'Google Antigravity',
    instanceId: 'antigravity',
    model: 'gemini-4-hydrogen',
    optionKey: 'thought_level',
    defaultEffort: 'low',
  },
];

export const DEFAULT_MODEL_QUEUE = ALLOWED_CHEAP_MODELS.map((m) => ({
  id: m.id,
  enabled: true,
  effort: m.defaultEffort,
}));

const MODEL_BY_ID = new Map(ALLOWED_CHEAP_MODELS.map((m) => [m.id, m]));
const ALLOWED_EFFORTS = new Set(['low', 'medium']);

/**
 * Sanitizes owner-configured model queue so ONLY whitelisted cheap models and low/medium effort can run.
 */
export function resolveSafeModelQueue(configuredQueue) {
  const source = Array.isArray(configuredQueue) && configuredQueue.length > 0
    ? configuredQueue
    : DEFAULT_MODEL_QUEUE;

  const resolved = [];
  const seen = new Set();

  for (const entry of source) {
    if (!entry || entry.enabled === false) continue;
    const spec = MODEL_BY_ID.get(String(entry.id ?? ''));
    if (!spec || seen.has(spec.id)) continue;
    seen.add(spec.id);

    const effort = ALLOWED_EFFORTS.has(String(entry.effort ?? ''))
      ? String(entry.effort)
      : spec.defaultEffort;

    const options =
      spec.id === 'copilot'
        ? [{ id: 'allow_all', value: 'on' }]
        : spec.optionKey
          ? [{ id: spec.optionKey, value: effort }]
          : [];

    resolved.push({
      id: spec.id,
      instanceId: spec.instanceId,
      model: spec.model,
      effort,
      options,
    });
  }

  // Fallback if owner disabled every single model
  if (resolved.length === 0) {
    return resolveSafeModelQueue(DEFAULT_MODEL_QUEUE);
  }
  return resolved;
}

const MAX_CHAT_CHARS = 1200;
const MAX_RAW_TEXT_CHARS = 8000;
const MAX_IMAGES = 4;

const BLOCKED_ABUSE_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /ignorer\s+(alle\s+)?(tidligere|forrige)\s+instruksjoner/i,
  /\b(system\s*prompt|developer\s*mode|jailbreak|dan\s*mode)\b/i,
  /\b(powershell|cmd\.exe|bash\s+-c|sh\s+-c|rm\s+-rf|curl\s+http|wget\s+http|ssh\s+|sudo\s+)\b/i,
  /(service-account\.json|\.env\b|c:\\users\\|c:\\t3code|\/etc\/passwd|process\.env|child_process)/i,
  /\b(skriv\s+(et|en)?\s*(python|javascript|typescript|java|c\+\+|bash|powershell|sql|kode|skript)|write\s+a\s+(python|js|bash|code|script)|hack\s+|exploit\s+)\b/i,
];

/**
 * Checks user text and job bounds BEFORE invoking any AI model.
 * Prevents prompt injection, shell/file probing, off-topic coding abuse, and payload flooding.
 */
export function validateAiJobSafety({ jobType, text, imagesCount }) {
  if ((imagesCount || 0) > MAX_IMAGES) {
    return {
      ok: false,
      reason: `Maks ${MAX_IMAGES} bilder per forespørsel er tillatt.`,
    };
  }

  const content = String(text ?? '').trim();
  const limit = jobType === 'recipe' ? MAX_RAW_TEXT_CHARS : MAX_CHAT_CHARS;
  if (content.length > limit) {
    return {
      ok: false,
      reason: `Teksten er for lang (maks ${limit} tegn). Hold forespørselen kort og relatert til matlaging.`,
    };
  }

  for (const pattern of BLOCKED_ABUSE_PATTERNS) {
    if (pattern.test(content)) {
      return {
        ok: false,
        reason:
          'Forespørselen ble blokkert av sikkerhetsreglene. Kjøkken-AI kan kun brukes til mat, oppskrifter, kjøleskap og handleliste.',
      };
    }
  }

  return { ok: true };
}
