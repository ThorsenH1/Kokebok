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

// ===== 3) KJØKKEN-AI AGENT CHAT (INSPIRASJON, OPPSKRIFTER, MATKAMMER-TREKK) =====

const ChatJobPayload = Schema.Struct({
  jobId: Schema.String,
  projectPath: Schema.String,
  prompt: Schema.String,
  imagePaths: Schema.Array(Schema.String),
  history: Schema.Array(
    Schema.Struct({
      role: Schema.String,
      text: Schema.String,
    })
  ),
  today: Schema.String,
  pantry: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      quantity: Schema.Number,
      unit: Schema.String,
      expiryDate: Schema.optional(Schema.String),
    })
  ),
  recipes: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      category: Schema.String,
      ingredients: Schema.String,
    })
  ),
  shoppingList: Schema.Array(Schema.String),
  mealPlanSummary: Schema.String,
  outputFile: Schema.String,
});

const ChatAgentResultSchema = Schema.Struct({
  reply: Schema.String,
  recipesToSave: Schema.Array(ParsedRecipeSchema),
  shoppingToAdd: Schema.Array(Schema.String),
  pantryToAdd: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      quantity: Schema.Number,
      unit: Schema.String,
      category: Schema.String,
    })
  ),
  pantryToDeduct: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      amount: Schema.Number,
      removeAll: Schema.Boolean,
    })
  ),
  mealPlanUpdates: Schema.Array(
    Schema.Struct({
      dateKey: Schema.String,
      mealName: Schema.String,
      ingredients: Schema.String,
    })
  ),
  suggestedPrompts: Schema.Array(Schema.String),
});

function buildChatBrief(payload: {
  prompt: string;
  imagePaths: readonly string[];
  history: readonly { role: string; text: string }[];
  today: string;
  pantry: readonly { name: string; quantity: number; unit: string; expiryDate?: string }[];
  recipes: readonly { name: string; category: string; ingredients: string }[];
  shoppingList: readonly string[];
  mealPlanSummary: string;
}): string {
  const parts: string[] = [
    "Du er Kjøkken-AI, den personlige matlagings- og kokebok-agenten i Familiens Kokebok.",
    `Dagens dato er ${payload.today}.`,
    "IKKE endre noen kodefiler i prosjektet. Svar kun via det strukturerte JSON-svarskjemaet.",
    "",
  ];

  if (payload.pantry.length > 0) {
    parts.push("Brukerens kjøleskap / matkammer akkurat nå:");
    payload.pantry.slice(0, 70).forEach((p) => {
      parts.push(`- ${p.name}: ${p.quantity} ${p.unit}${p.expiryDate ? ` (utløper ${p.expiryDate})` : ""}`);
    });
    parts.push("");
  } else {
    parts.push("Brukerens matkammer er tomt for øyeblikket.\n");
  }

  if (payload.recipes.length > 0) {
    parts.push("Brukerens lagrede oppskrifter i kokeboka:");
    payload.recipes.slice(0, 45).forEach((r) => {
      parts.push(`- ${r.name} (${r.category || "annet"}): ${r.ingredients.replace(/\n/g, ", ").slice(0, 180)}`);
    });
    parts.push("");
  }

  if (payload.shoppingList.length > 0) {
    parts.push(`Allerede på handlelisten: ${payload.shoppingList.slice(0, 40).join(", ")}\n`);
  }

  if (payload.mealPlanSummary.trim()) {
    parts.push(`Planlagt ukemeny:\n${payload.mealPlanSummary}\n`);
  }

  if (payload.history.length > 0) {
    parts.push("Tidligere meldinger i denne samtalen:");
    payload.history.slice(-8).forEach((m) => {
      parts.push(`${m.role === "user" ? "Bruker" : "Kjøkken-AI"}: ${m.text}`);
    });
    parts.push("");
  }

  if (payload.imagePaths.length > 0) {
    parts.push("Brukeren la ved bilde(r) du SKAL inspisere med fil-leseverktøyet ditt:");
    payload.imagePaths.forEach((p, idx) => parts.push(`- Bilde ${idx + 1}: ${p}`));
    parts.push("");
  }

  parts.push(`Ny melding fra brukeren:\n${payload.prompt}\n`);

  parts.push(
    "Regler for svaret ditt (norsk bokmål):",
    "- `reply`: Varmt, konkret og nyttig svar. Prioriter råvarer i kjøleskapet (spesielt de som snart går ut på dato) når brukeren ber om middagstips.",
    "- Bruk handlingsfeltene BARE når brukeren ber om det eller det er tydelig ønsket (la dem ellers være tomme lister `[]`):",
    "  - `recipesToSave`: Legg kun inn oppskrift her når brukeren ber om å lagre/legge til en oppskrift i kokeboka (gyldig `category` fra: " + VALID_RECIPE_CATEGORIES.join(", ") + ").",
    "  - `shoppingToAdd`: Legg kun inn manglende varer her når brukeren ber om å oppdatere/legge til i handlelisten.",
    "  - `pantryToAdd`: Legg inn varer her når brukeren sier de har kjøpt/lagt til noe i kjøleskapet (gyldig `category` fra: " + VALID_PANTRY_CATEGORIES.join(", ") + ").",
    "  - `pantryToDeduct`: Bruk denne når brukeren sier de har laget en rett eller brukt/kastet ingredienser! Oppgi eksakt varenavn fra matkammerlisten (`name`), hvor mye som ble brukt (`amount`), og `removeAll: true` hvis alt ble brukt opp.",
    "  - `mealPlanUpdates`: Bruk denne hvis brukeren ber deg sette opp middag på en bestemt dag (`dateKey` i format YYYY-MM-DD basert på dagens dato).",
    "- `suggestedPrompts`: 2–3 korte, smarte oppfølgingsspørsmål/handlinger på norsk som passer naturlig etter svaret ditt (f.eks. 'Lagre dette som oppskrift i kokeboka', 'Legg det jeg mangler på handlelisten', 'Trekk fra ingrediensene fra kjøleskapet')."
  );

  return parts.join("\n");
}

workflow(
  "kokebok-chat",
  {
    version: 1,
    payload: ChatJobPayload,
    concurrency: 3,
  },
  Effect.fn(function* (payload) {
    yield* title(`Kokebok chat ${payload.jobId.slice(0, 8)}`);
    yield* tags(["kokebok", "ai-chat"]);

    const brief = buildChatBrief(payload);
    const tommeLeverandorer = new Set<string>();
    let parsed: {
      reply: string;
      recipesToSave: readonly unknown[];
      shoppingToAdd: readonly string[];
      pantryToAdd: readonly unknown[];
      pantryToDeduct: readonly unknown[];
      mealPlanUpdates: readonly unknown[];
      suggestedPrompts: readonly string[];
    } | null = null;
    let modelUsed = "";
    const feil: string[] = [];

    for (const modell of BILDEMODELL_LISTE) {
      if (tommeLeverandorer.has(modell.instanceId)) continue;

      const res = yield* agent.try(stegnavn("svar-chat", modell), {
        project: payload.projectPath,
        brief,
        model: modell,
        runtimeMode: "auto",
        timeout: "4 minutes",
        returns: ChatAgentResultSchema,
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
      const errorMsg = `Alle AI-modeller feilet: ${feil.join(" | ").slice(0, 400)}`;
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
          JSON.stringify({ ok: true, modelUsed: used, chatResult: finalResult }, null, 2),
          "utf8"
        );
      })
    );

    return { ok: true, modelUsed: used };
  })
);
