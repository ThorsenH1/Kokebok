const ALLOWED_MATPRAT_HOSTS = new Set(['www.matprat.no', 'matprat.no']);
const SITEMAP_URL = 'https://www.matprat.no/sitemap.xml';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

let sitemapCache = { urls: [], loadedAt: 0 };

/**
 * Strictly validates that a URL belongs to matprat.no/oppskrifter/ (prevents SSRF).
 */
export function validateMatpratUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl ?? '').trim());
  } catch {
    throw new Error('Ugyldig lenke. Lim inn en fullstendig MatPrat.no-adresse.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Kun https-lenker til matprat.no er tillatt.');
  }
  if (!ALLOWED_MATPRAT_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('Kun oppskrifter fra matprat.no kan importeres her.');
  }
  if (!parsed.pathname.toLowerCase().startsWith('/oppskrifter/')) {
    throw new Error('Lenken må peke til en oppskriftsside på matprat.no/oppskrifter/...');
  }

  parsed.protocol = 'https:';
  parsed.hostname = 'www.matprat.no';
  return parsed.toString();
}

function normalizeNorwegianSearch(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/å/g, 'a')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function slugToReadableTitle(url) {
  const parts = String(url)
    .replace(/^https?:\/\/[^/]+/i, '')
    .split('/')
    .filter(Boolean);
  const slug = parts[parts.length - 1] || '';
  const cleaned = slug.replace(/\d+$/, '').replace(/--+/g, ' og ').replace(/-/g, ' ').trim();
  if (!cleaned) return 'MatPrat-oppskrift';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function mapMatpratCategory(url, rawCategory) {
  const haystack = `${url} ${Array.isArray(rawCategory) ? rawCategory.join(' ') : rawCategory || ''}`.toLowerCase();
  if (/\b(suppe|gryte|lapskaus)\b/.test(haystack)) return 'supe';
  if (/\b(forrett|tapas)\b/.test(haystack)) return 'forrett';
  if (/\bsalat\b/.test(haystack)) return 'salat';
  if (/\b(dessert|iskrem|sorbet|pudding|mousse)\b/.test(haystack)) return 'dessert';
  if (/\b(bakst|kake|bolle|boller|brød|brod|muffins|vaffel|vafler|pai|terte)\b/.test(haystack)) return 'bakst';
  if (/\b(fisk|laks|torsk|sei|reker|sjømat|sjomat|fiskegrateng|fiskesuppe)\b/.test(haystack)) return 'fisk';
  if (/\b(vegetar|vegan|linse|linser|bønne|bønner)\b/.test(haystack)) return 'vegetar';
  if (/\b(jul|julemat|ribbe|pinnekjøtt|pinnekjott|lussekatt|pepperkake)\b/.test(haystack)) return 'jul';
  if (/\b(drikke|smoothie|gløgg|glogg)\b/.test(haystack)) return 'drikke';
  if (/\b(sylt|syltetøy|marmelade)\b/.test(haystack)) return 'sylting';
  if (/\btradisjon\b/.test(haystack)) return 'tradisjon';
  if (/\b(biff|kjøtt|kjott|svin|lam|kylling|storfe|kjøttkaker|kjottkaker)\b/.test(haystack)) return 'kjott';
  return 'hovedrett';
}

export function parseIsoDurationMinutes(iso) {
  if (!iso) return '';
  const match = String(iso).match(/^PT(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!match) return '';
  const hours = parseInt(match[1] || '0', 10);
  const mins = parseInt(match[2] || '0', 10);
  const total = hours * 60 + mins;
  return total > 0 ? String(total) : '';
}

function decodeHtmlEntities(str) {
  return String(str ?? '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

const SPINOFF_WORDS = new Set([
  'burger',
  'boller',
  'bolle',
  'vaffel',
  'vafler',
  'muffin',
  'muffins',
  'sandwich',
  'brandade',
  'deig',
  'snurrer',
  'rester',
  'wrap',
  'wraps',
  'taco',
  'saus',
  'tilbehor',
  'dressing',
  'marinade',
  'krydder',
]);

/**
 * Searches a list of MatPrat recipe URLs cleanly in memory with Norwegian transliteration,
 * preferring whole-word dish matches over compound spin-offs (e.g. "ramen" > "ramenburger").
 */
export function searchMatpratCatalog(urls, query, limit = 15) {
  const normQuery = normalizeNorwegianSearch(query);
  if (!normQuery) return [];
  const terms = normQuery.split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const termSet = new Set(terms);

  const scored = [];
  for (const url of urls) {
    const pathParts = String(url)
      .replace(/^https?:\/\/[^/]+/i, '')
      .split('/')
      .filter(Boolean);
    const slugPart = pathParts.slice(1).join(' ');
    const normSlug = normalizeNorwegianSearch(slugPart);
    const rawLastSlug = (pathParts[pathParts.length - 1] || '').replace(/\d+$/, '');
    const titleSlug = normalizeNorwegianSearch(rawLastSlug);
    const titleWords = titleSlug.split(/\s+/).filter(Boolean);

    let score = 0;
    let matchedTerms = 0;

    if (titleSlug === normQuery) score += 220;
    else if (titleSlug.startsWith(`${normQuery} `)) score += 110;
    else if (titleSlug.includes(` ${normQuery} `) || titleSlug.endsWith(` ${normQuery}`)) score += 85;
    else if (titleSlug.includes(normQuery)) score += 30;

    for (const term of terms) {
      if (titleWords.includes(term)) {
        score += 55;
        matchedTerms++;
      } else if (titleSlug.includes(term)) {
        // Compound/substring match (e.g. "ramenburger" for "ramen") gets lower priority than exact word
        score += 18;
        matchedTerms++;
      } else if (normSlug.includes(term)) {
        score += 8;
        matchedTerms++;
      }
    }

    // Penalize derivative/spin-off titles unless the user explicitly asked for that spin-off word
    for (const w of titleWords) {
      if (SPINOFF_WORDS.has(w) && !termSet.has(w)) {
        score -= 45;
      } else {
        for (const sp of SPINOFF_WORDS) {
          if (w !== sp && w.endsWith(sp) && !termSet.has(w) && !termSet.has(sp)) {
            score -= 45;
            break;
          }
        }
      }
    }

    if (matchedTerms === terms.length && score > 0) {
      const section = pathParts.length >= 3 ? pathParts[1] : 'oppskrifter';
      scored.push({
        url,
        title: slugToReadableTitle(url),
        section,
        score,
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.title.length - b.title.length)
    .slice(0, limit)
    .map(({ url, title, section }) => ({ url, title, section }));
}

/**
 * Parses Schema.org Recipe JSON-LD from a MatPrat HTML page into a normalized Kokebok recipe.
 */
export function parseMatpratRecipeHtml(html, url) {
  const blocks = [
    ...String(html ?? '').matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  ];

  let recipeNode = null;
  for (const match of blocks) {
    try {
      const parsed = JSON.parse(match[1]);
      const candidates = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed['@graph'])
          ? parsed['@graph']
          : [parsed];
      for (const item of candidates) {
        const type = item?.['@type'];
        if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) {
          recipeNode = item;
          break;
        }
      }
      if (recipeNode) break;
    } catch {
      // Ignore invalid JSON-LD blocks
    }
  }

  if (!recipeNode) {
    throw new Error('Fant ingen strukturert oppskrift på denne MatPrat-siden.');
  }

  const name = decodeHtmlEntities(recipeNode.name || slugToReadableTitle(url));
  const rawIngredients = Array.isArray(recipeNode.recipeIngredient) ? recipeNode.recipeIngredient : [];
  const ingredients = rawIngredients.map(decodeHtmlEntities).filter(Boolean).join('\n');

  const steps = [];
  const rawInstructions = recipeNode.recipeInstructions;
  const collectStep = (node) => {
    if (!node) return;
    if (typeof node === 'string') {
      const txt = decodeHtmlEntities(node);
      if (txt) steps.push(txt);
    } else if (Array.isArray(node)) {
      node.forEach(collectStep);
    } else if (typeof node === 'object') {
      if (Array.isArray(node.itemListElement)) {
        node.itemListElement.forEach(collectStep);
      } else if (node.text) {
        const txt = decodeHtmlEntities(node.text);
        if (txt) steps.push(txt);
      }
    }
  };
  collectStep(rawInstructions);

  const instructions = steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n');

  const yieldRaw = Array.isArray(recipeNode.recipeYield)
    ? recipeNode.recipeYield[0]
    : recipeNode.recipeYield;
  const yieldMatch = String(yieldRaw ?? '').match(/(\d+)/);
  const servings = yieldMatch ? yieldMatch[1] : String(yieldRaw ?? '').trim();

  const prepTime =
    parseIsoDurationMinutes(recipeNode.totalTime) ||
    parseIsoDurationMinutes(recipeNode.cookTime) ||
    parseIsoDurationMinutes(recipeNode.prepTime);

  let imageUrl = '';
  if (typeof recipeNode.image === 'string') {
    imageUrl = recipeNode.image;
  } else if (Array.isArray(recipeNode.image)) {
    const first = recipeNode.image[0];
    imageUrl = typeof first === 'string' ? first : first?.url || '';
  } else if (recipeNode.image && typeof recipeNode.image === 'object') {
    imageUrl = recipeNode.image.url || '';
  }

  const keywordsRaw = recipeNode.keywords;
  const tags = Array.from(
    new Set(
      [
        'matprat',
        ...(typeof keywordsRaw === 'string'
          ? keywordsRaw.split(',')
          : Array.isArray(keywordsRaw)
            ? keywordsRaw
            : []),
      ]
        .map((t) => decodeHtmlEntities(t).toLowerCase())
        .filter((t) => t.length >= 2 && t.length <= 24)
        .slice(0, 6)
    )
  );

  const desc = decodeHtmlEntities(recipeNode.description || '');
  const notes = [desc, `Importert fra MatPrat.no: ${url}`].filter(Boolean).join('\n\n');

  return {
    name,
    category: mapMatpratCategory(url, recipeNode.recipeCategory),
    source: 'MatPrat.no',
    ingredients,
    instructions,
    servings,
    prepTime,
    notes,
    tags,
    images: imageUrl && imageUrl.startsWith('https://') ? [imageUrl] : [],
  };
}

export async function getMatpratSitemapUrls() {
  const now = Date.now();
  if (sitemapCache.urls.length > 0 && now - sitemapCache.loadedAt < CACHE_TTL_MS) {
    return sitemapCache.urls;
  }

  const res = await fetch(SITEMAP_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FamiliensKokebok/6.0)' },
  });
  if (!res.ok) {
    throw new Error(`Kunne ikke hente MatPrat-indeks (${res.status})`);
  }
  const xml = await res.text();
  const urls = Array.from(
    new Set(
      [...xml.matchAll(/<loc>(https:\/\/www\.matprat\.no\/oppskrifter\/[^<]+)<\/loc>/g)].map(
        (m) => m[1]
      )
    )
  ).filter((u) => u.split('/').filter(Boolean).length >= 3);

  sitemapCache = { urls, loadedAt: now };
  return urls;
}

export async function fetchMatpratRecipe(rawUrl) {
  const url = validateMatpratUrl(rawUrl);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FamiliensKokebok/6.0)' },
  });
  if (!res.ok) {
    throw new Error(`Kunne ikke hente oppskriften fra MatPrat.no (HTTP ${res.status})`);
  }
  const html = await res.text();
  return parseMatpratRecipeHtml(html, url);
}
