export declare const ALLOWED_CHEAP_MODELS: ReadonlyArray<{
  id: string;
  label: string;
  providerLabel: string;
  instanceId: string;
  model: string;
  optionKey: string | null;
  defaultEffort: 'low' | 'medium';
}>;

export declare const DEFAULT_MODEL_QUEUE: Array<{
  id: string;
  enabled: boolean;
  effort: 'low' | 'medium';
}>;

export declare function resolveSafeModelQueue(configuredQueue: unknown): Array<{
  id: string;
  instanceId: string;
  model: string;
  effort: string;
  options: Array<{ id: string; value: string }>;
}>;

export declare function validateAiJobSafety(input: {
  jobType: string;
  text: string;
  imagesCount?: number;
}): { ok: true } | { ok: false; reason: string };
