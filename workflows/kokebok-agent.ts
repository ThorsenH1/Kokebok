// T3 Code Workflow: Familiens Kokebok — Lokal AI-oppskriftsskanner
// Installeres i C:\Users\hat\.t3\workflows\kokebok-agent.ts
// Bruker eksisterende felles/reserve.ts for modellvalg og automatisk kvote-fallback.

import * as fs from "node:fs";
import * as path from "node:path";
import { RESERVELISTE, erKvotefeil, stegnavn } from "./felles/reserve.ts";

const { workflow, agent, step, title, tags, stop } = T3;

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

const VALID_CATEGORIES = [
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

function buildBrief(payload: {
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
    "- Skriv alt på naturlig, tydelig bokmål (norsk). Hvis kilden er på et annet språk, oversett pent til norsk.",
    "- `name`: Navnet på retten/oppskriften (f.eks. 'Bestemors kjøttkaker').",
    `- \`category\`: Velg ÉN av disse ID-ene: ${VALID_CATEGORIES.join(", ")}.`,
    "- `source`: Hvem oppskriften er fra eller kilden hvis det fremgår av bildet/hintet (ellers tom streng '').",
    "- `ingredients`: Én ingrediens per linje (med mengde og enhet, f.eks. '500 g kjøttdeig\\n2 dl melk').",
    "- `instructions`: Tydelig steg-for-steg fremgangsmåte, ett steg per linje (f.eks. '1. Bland ...\\n2. Stek ...').",
    "- `servings`: Antall porsjoner som kort streng (f.eks. '4' eller '12 stk', eller '' hvis ukjent).",
    "- `prepTime`: Omtrentlig total tid i minutter som tallstreng (f.eks. '45', eller '' hvis ukjent).",
    "- `notes`: Eventuelle tips, steketemperaturer, håndskrevne merknader eller minner fra oppskriften.",
    "- `tags`: 2–5 relevante norske emneknagger i små bokstaver (f.eks. ['bakst', 'tradisjon', 'jul']).",
    "- Hvis håndskrift er vanskelig å lese på et ord, gjør beste rimelige tolkning og nevn usikkerheten kort i `notes`."
  );

  return parts.join("\n");
}

workflow(
  "kokebok-oppskrift",
  {
    version: 1,
    payload: KokebokScanPayload,
    concurrency: 2,
  },
  Effect.fn(function* (payload) {
    yield* title(`Kokebok AI-skann ${payload.jobId.slice(0, 8)}`);
    yield* tags(["kokebok", "ai-skann"]);

    const brief = buildBrief(payload);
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

    for (const modell of RESERVELISTE) {
      if (tommeLeverandorer.has(modell.instanceId)) continue;

      const res = yield* agent.try(stegnavn("les-oppskrift", modell), {
        project: payload.projectPath,
        brief,
        model: modell,
        runtimeMode: "auto",
        timeout: "8 minutes",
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
      const errorMsg = `Alle AI-modeller feilet: ${feil.join(" | ").slice(0, 400)}`;
      yield* step(
        "skriv-feil",
        { returns: Schema.Void },
        Effect.sync(() => {
          fs.mkdirSync(path.dirname(payload.outputFile), { recursive: true });
          fs.writeFileSync(
            payload.outputFile,
            JSON.stringify({ ok: false, error: errorMsg }, null, 2),
            "utf8"
          );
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
