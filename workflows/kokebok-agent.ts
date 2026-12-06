// T3 Code Workflows: Familiens Kokebok — Rimelig lokal AI for oppskrifter & kjøleskap
// Installeres i C:\Users\hat\.t3\workflows\kokebok-agent.ts
// Bruker bevisst raske, rimelige bildemodeller (Gemini Hydrogen -> Claude Haiku -> Codex Terra -> Gemini Carbon)
// i stedet for dyre toppmodeller som Opus/Astra.

import * as fs from "node:fs";
import * as path from "node:path";
import { erKvotefeil, stegnavn, type Modell } from "./felles/reserve.ts";

const { workflow, agent, step, title, tags, stop } = T3;

/**
 * Rimelige og raske modeller som er sterke på bildeforståelse (håndskrift + kjøleskap).
 * Unngår dyre modeller (Claude Opus / GPT Astra / high reasoning) for å spare kvote og kostnad.
 */
const BILDEMODELL_LISTE: readonly Modell[] = [
  { instanceId: "antigravity", model: "gemini-4-hydrogen", options: [{ id: "thought_level", value: "low" }] },
  { instanceId: "claudeAgent", model: "claude-haiku-5-5" },
  { instanceId: "codex", model: "gpt-6.1-terra", options: [{ id: "reasoningEffort", value: "low" }] },
  { instanceId: "antigravity", model: "gemini-4-carbon", options: [{ id: "thought_level", value: "low" }] },
  { instanceId: "acpRegistry_github_copilot", model: "default", options: [{ id: "allow_all", value: "on" }] },
];

const VALID_RECIPE_CATEGORIES = [
  "forrett",
  "hovedrett",
  "dessert",
  "bakst",
  "supe",
  "salat",
  "fisk",
  "kjott",
  "vegetar",
  "drikke",
  "sylting",
  "jul",
  "tradisjon",
  "annet",
];

const VALID_PANTRY_CATEGORIES = [
  "meieri",
  "gronnsaker",
  "kjott_fisk",
  "torrvarer",
  "krydder",
  "fryser",
  "annet",
];

// ===== 1) OPPSKRIFTS-SKANNER =====

const KokebokScanPayload = Schema.Struct({
  jobId: Schema.String,
  projectPath: Schema.String,
  imagePaths: Schema.Array(Schema.String),
  rawText: Schema.optional(Schema.String),
  hint: Schema.optional(Schema.String),
  outputFile: Schema.String,
});

const ParsedRecipeSchema = Schema.Struct({
  name: Schema.String,
  category: Schema.String,
  source: Schema.String,
  ingredients: Schema.String,
  instructions: Schema.String,
  servings: Schema.String,
  prepTime: Schema.String,
  notes: Schema.String,
  tags: Schema.Array(Schema.String),
});

function buildRecipeBrief(payload: {
  imagePaths: readonly string[];
  rawText?: string;
  hint?: string;
}): string {
  const parts: string[] = [
    "Du er AI-assistenten for Familiens Kokebok.",
    "Oppgave: Les og transkriber oppskriften fra vedlagte bildefiler og/eller tekst til strukturert norsk oppskrift.",
    "IKKE endre noen filer i prosjektet. Bare les bildefilene og returner strukturert JSON via svarskjemaet.",
    "",
  ];

  if (payload.imagePaths.length > 0) {
    parts.push("Bildefiler som du SKAL inspisere nøye (bruk fil-leseverktøyet ditt på hver fil):");
    payload.imagePaths.forEach((p, idx) => {
      parts.push(`- Side ${idx + 1}: ${p}`);
    });
    parts.push("");
  }

  if (payload.rawText && payload.rawText.trim()) {
    parts.push("Rå tekst fra brukeren:");
    parts.push(payload.rawText.trim());
    parts.push("");
  }

  if (payload.hint && payload.hint.trim()) {
    parts.push(`Ekstra hint fra brukeren: ${payload.hint.trim()}`);
    parts.push("");
  }

  parts.push(
    "Krav til utdata:",
    "- Skriv alt på naturlig, tydelig bokmål (norsk). Oversett pent til norsk hvis kilden er på et annet språk.",
    "- `name`: Navnet på retten/oppskriften.",
    `- \`category\`: Velg ÉN av disse ID-ene: ${VALID_RECIPE_CATEGORIES.join(", ")}.`,
    "- `source`: Hvem oppskriften er fra eller kilden hvis det fremgår av bildet/hintet (ellers '').",
    "- `ingredients`: Én ingrediens per linje med mengde og enhet.",
    "- `instructions`: Tydelig steg-for-steg fremgangsmåte, ett steg per linje (1. ..., 2. ...).",
    "- `servings`: Antall porsjoner som kort streng (eller '').",
    "- `prepTime`: Omtrentlig total tid i minutter som tallstreng (eller '').",
    "- `notes`: Eventuelle tips, steketemperaturer eller håndskrevne merknader.",
    "- `tags`: 2–5 relevante norske emneknagger i små bokstaver."
  );

  return parts.join("\n");
}

workflow(
  "kokebok-oppskrift",
  {
    version: 2,
    payload: KokebokScanPayload,
    concurrency: 2,
  },
  Effect.fn(function* (payload) {
    yield* title(`Kokebok oppskrift ${payload.jobId.slice(0, 8)}`);
    yield* tags(["kokebok", "ai-skann", "oppskrift"]);

    const brief = buildRecipeBrief(payload);
    const tommeLeverandorer = new Set<string>();
    let parsed: {
      name: string;
      category: string;
      source: string;
      ingredients: string;
      instructions: string;
      servings: string;
      prepTime: string;
      notes: string;
      tags: readonly string[];
    } | null = null;
    let modelUsed = "";
    const feil: string[] = [];

    for (const modell of BILDEMODELL_LISTE) {
      if (tommeLeverandorer.has(modell.instanceId)) continue;

      const res = yield* agent.try(stegnavn("les-oppskrift", modell), {
        project: payload.projectPath,
        brief,
        model: modell,
        runtimeMode: "auto",
        timeout: "5 minutes",
        returns: ParsedRecipeSchema,
      });

      if (res.outcome === "done") {
        parsed = res.value;
        modelUsed = `${modell.instanceId}/${modell.model}`;
        break;
      }

      const grunn = String(res.reason || "ukjent feil");
      feil.push(`${modell.model}: ${grunn}`);
      if (erKvotefeil(grunn)) {
        tommeLeverandorer.add(modell.instanceId);
      }
    }

    if (!parsed) {
      const errorMsg = `Alle bildemodeller feilet: ${feil.join(" | ").slice(0, 400)}`;
      yield* step(
        "skriv-feil",
        { returns: Schema.Void },
        Effect.sync(() => {
          fs.mkdirSync(path.dirname(payload.outputFile), { recursive: true });
          fs.writeFileSync(payload.outputFile, JSON.stringify({ ok: false, error: errorMsg }, null, 2), "utf8");
        })
      );
      return yield* stop(errorMsg);
    }

    const finalResult = parsed;
    const used = modelUsed;

    yield* step(
      "skriv-resultat",
      { returns: Schema.Void },
      Effect.sync(() => {
        fs.mkdirSync(path.dirname(payload.outputFile), { recursive: true });
        fs.writeFileSync(
          payload.outputFile,
          JSON.stringify({ ok: true, modelUsed: used, recipe: finalResult }, null, 2),
          "utf8"
        );
      })
    );

    return { ok: true, modelUsed: used, name: finalResult.name };
  })
);

// ===== 2) KJØLESKAP-SKANNER -> MATKAMMER + HANDLELISTE =====

const FridgeScanPayload = Schema.Struct({
  jobId: Schema.String,
  projectPath: Schema.String,
  imagePaths: Schema.Array(Schema.String),
  desiredMealsText: Schema.optional(Schema.String),
  desiredRecipes: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      ingredients: Schema.String,
    })
  ),
  existingPantry: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      quantity: Schema.Number,
      unit: Schema.String,
    })
  ),
  outputFile: Schema.String,
});

const FridgeScanResultSchema = Schema.Struct({
  summary: Schema.String,
  detectedItems: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      quantity: Schema.Number,
      unit: Schema.String,
      category: Schema.String,
    })
  ),
  alreadyHaveItems: Schema.Array(Schema.String),
  missingShoppingItems: Schema.Array(Schema.String),
});

function buildFridgeBrief(payload: {
  imagePaths: readonly string[];
  desiredMealsText?: string;
  desiredRecipes: readonly { name: string; ingredients: string }[];
  existingPantry: readonly { name: string; quantity: number; unit: string }[];
}): string {
  const parts: string[] = [
    "Du er kjøkken-assistenten for Familiens Kokebok.",
    "Oppgave: Inspiser bildene av kjøleskapet/matskapet, identifiser alle synlige matvarer, sammenlign mot det brukeren ønsker å lage, og lag en konkret handleliste over det som MANGLER.",
    "IKKE endre noen filer i prosjektet. Bare les bildefilene og returner strukturert JSON via svarskjemaet.",
    "",
    "Bildefiler av kjøleskapet/matskapet som du SKAL inspisere nøye (bruk fil-leseverktøyet ditt på hver fil):",
  ];

  payload.imagePaths.forEach((p, idx) => {
    parts.push(`- Bilde ${idx + 1}: ${p}`);
  });
  parts.push("");

  if (payload.existingPantry.length > 0) {
    parts.push("Varer brukeren ALLEREDE har registrert i matkammeret:");
    payload.existingPantry.slice(0, 60).forEach((item) => {
      parts.push(`- ${item.name} (${item.quantity} ${item.unit})`);
    });
    parts.push("");
  }

  if (payload.desiredRecipes.length > 0) {
    parts.push("Oppskrifter brukeren ønsker å lage:");
    payload.desiredRecipes.forEach((r) => {
      parts.push(`### ${r.name}\n${r.ingredients}`);
    });
    parts.push("");
  }

  if (payload.desiredMealsText && payload.desiredMealsText.trim()) {
    parts.push("Ønsker / måltider fra brukeren (fritekst):");
    parts.push(payload.desiredMealsText.trim());
    parts.push("");
  }

  if (payload.desiredRecipes.length === 0 && (!payload.desiredMealsText || !payload.desiredMealsText.trim())) {
    parts.push("Brukeren oppga ingen spesifikke retter — identifiser alle synlige matvarer for matkammeret og la `missingShoppingItems` være tom.");
    parts.push("");
  }

  parts.push(
    "Krav til utdata (norsk bokmål):",
    "- `summary`: Kort og nyttig oppsummering på 1–2 setninger (f.eks. 'Fant 11 varer i kjøleskapet. La til 5 manglende varer til taco og pannekaker.').",
    "- `detectedItems`: Alle matvarer du tydelig ser på bildene. For hver vare: `{ name, quantity, unit, category }`.",
    `  - \`category\` MÅ være én av: ${VALID_PANTRY_CATEGORIES.join(", ")}.`,
    "  - `unit` bør være norsk: stk, liter, dl, kg, g, pk, boks, glass, flaske.",
    "- `alreadyHaveItems`: Korte norske navn på ingredienser brukeren trenger til rettene, som du SER på bildene eller i eksisterende matkammer (så brukeren ser hva de slapp å kjøpe).",
    "- `missingShoppingItems`: Konkrete handlelistelinjer på norsk for det som MANGLER til ønskede retter/ønsker (f.eks. '400 g kjøttdeig', '1 pk tacolefser', '1 stk avokado'). Ikke ta med salt/vann eller ting som allerede finnes i kjøleskapet/matkammeret. Slå sammen duplikater på tvers av retter."
  );

  return parts.join("\n");
}

workflow(
  "kokebok-kjoleskap",
  {
    version: 1,
    payload: FridgeScanPayload,
    concurrency: 2,
  },
  Effect.fn(function* (payload) {
    yield* title(`Kokebok kjøleskap ${payload.jobId.slice(0, 8)}`);
    yield* tags(["kokebok", "ai-skann", "kjoleskap"]);

    const brief = buildFridgeBrief(payload);
    const tommeLeverandorer = new Set<string>();
    let parsed: {
      summary: string;
      detectedItems: readonly { name: string; quantity: number; unit: string; category: string }[];
      alreadyHaveItems: readonly string[];
      missingShoppingItems: readonly string[];
    } | null = null;
    let modelUsed = "";
    const feil: string[] = [];

    for (const modell of BILDEMODELL_LISTE) {
      if (tommeLeverandorer.has(modell.instanceId)) continue;

      const res = yield* agent.try(stegnavn("les-kjoleskap", modell), {
        project: payload.projectPath,
        brief,
        model: modell,
        runtimeMode: "auto",
        timeout: "5 minutes",
        returns: FridgeScanResultSchema,
      });

      if (res.outcome === "done") {
        parsed = res.value;
        modelUsed = `${modell.instanceId}/${modell.model}`;
        break;
      }

      const grunn = String(res.reason || "ukjent feil");
      feil.push(`${modell.model}: ${grunn}`);
      if (erKvotefeil(grunn)) {
        tommeLeverandorer.add(modell.instanceId);
      }
    }

    if (!parsed) {
      const errorMsg = `Alle bildemodeller feilet: ${feil.join(" | ").slice(0, 400)}`;
      yield* step(
        "skriv-feil",
        { returns: Schema.Void },
        Effect.sync(() => {
          fs.mkdirSync(path.dirname(payload.outputFile), { recursive: true });
          fs.writeFileSync(payload.outputFile, JSON.stringify({ ok: false, error: errorMsg }, null, 2), "utf8");
        })
      );
      return yield* stop(errorMsg);
    }

    const finalResult = parsed;
    const used = modelUsed;

    yield* step(
      "skriv-resultat",
      { returns: Schema.Void },
      Effect.sync(() => {
        fs.mkdirSync(path.dirname(payload.outputFile), { recursive: true });
        fs.writeFileSync(
          payload.outputFile,
          JSON.stringify({ ok: true, modelUsed: used, fridgeResult: finalResult }, null, 2),
          "utf8"
        );
      })
    );

    return { ok: true, modelUsed: used, summary: finalResult.summary };
  })
);
