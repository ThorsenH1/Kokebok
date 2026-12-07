import { fetchMatpratRecipe, getMatpratSitemapUrls, searchMatpratCatalog } from './matprat.mjs';

const FETCH_TIMEOUT_MS = 8000;

const NORWEGIAN_FILLER_WORDS = new Set([
  'hjemmelaget',
  'hjemmelagde',
  'hjemmelagd',
  'bestemors',
  'mormors',
  'farmors',
  'mammas',
  'pappas',
  'familiens',
  'klassisk',
  'klassiske',
  'enkel',
  'enkle',
  'rask',
  'raske',
  'god',
  'gode',
  'beste',
  'deilig',
  'saftig',
  'spro',
  'sprø',
  'kremet',
  'varm',
  'kald',
  'norsk',
  'tradisjonell',
  'oppskrift',
  'med',
  'og',
  'pa',
  'på',
  'av',
  'til',
  'for',
  'fra',
  'den',
  'det',
  'i',
  'uten',
]);

export function extractDishKeywords(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/å/g, 'a')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !NORWEGIAN_FILLER_WORDS.has(w));
}

async function fetchJsonWithTimeout(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FamiliensKokebok/6.0 (https://kokebok.halvorthorsen.com)',
        ...headers,
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function findImageOnMatprat(recipeName) {
  const keywords = extractDishKeywords(recipeName);
  const queries = [String(recipeName ?? '').trim()];
  if (keywords.length >= 2) queries.push(keywords.slice(0, 3).join(' '));
  if (keywords.length >= 1) queries.push(keywords[0]);

  const urls = await getMatpratSitemapUrls();
  const seenUrls = new Set();

  for (const q of queries) {
    if (!q) continue;
    const hits = searchMatpratCatalog(urls, q, 4);
    for (const hit of hits) {
      if (seenUrls.has(hit.url)) continue;
      seenUrls.add(hit.url);

      // Verify strong dish relevance so we don't attach an unrelated photo
      const hitKeywords = extractDishKeywords(hit.title);
      const overlap = keywords.filter((k) =>
        hitKeywords.some((hk) => hk === k || hk.includes(k) || k.includes(hk))
      );
      if (keywords.length > 0 && overlap.length === 0) continue;

      try {
        const parsed = await fetchMatpratRecipe(hit.url);
        const img = parsed.images?.[0];
        if (img && img.startsWith('https://')) {
          return { imageUrl: img, source: 'MatPrat.no' };
        }
      } catch {
        // Try next candidate
      }
    }
  }
  return null;
}

async function findImageOnTheMealDb(imageQuery) {
  const cleaned = String(imageQuery ?? '').trim();
  if (!cleaned) return null;

  const queries = [cleaned];
  const words = cleaned.split(/\s+/).filter((w) => w.length >= 3);
  if (words.length > 2) queries.push(words.slice(0, 2).join(' '));
  if (words.length > 1) queries.push(words[words.length - 1]);

  for (const q of queries) {
    const data = await fetchJsonWithTimeout(
      `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`
    );
    const thumb = data?.meals?.[0]?.strMealThumb;
    if (typeof thumb === 'string' && thumb.startsWith('https://')) {
      return { imageUrl: thumb, source: 'TheMealDB' };
    }
  }
  return null;
}

const BAD_WIKIMEDIA_TITLE = /(logo|icon|map|flag|diagram|chart|portrait|person|chef|kitchen|restaurant|book|cover|packaging|bottle|supermarket|building|sign)/i;

async function findImageOnWikimedia(queryText) {
  const cleaned = String(queryText ?? '').trim();
  if (!cleaned) return null;

  const apiUrl =
    'https://commons.wikimedia.org/w/api.php' +
    `?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=8` +
    `&gsrsearch=${encodeURIComponent(`${cleaned} filetype:bitmap`)}` +
    `&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1200`;

  const data = await fetchJsonWithTimeout(apiUrl);
  const pages = Object.values(data?.query?.pages || {});
  if (pages.length === 0) return null;

  const sorted = pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const page of sorted) {
    const title = String(page?.title ?? '');
    if (BAD_WIKIMEDIA_TITLE.test(title)) continue;

    const info = page?.imageinfo?.[0];
    if (!info) continue;
    const mime = String(info.mime ?? '').toLowerCase();
    if (mime !== 'image/jpeg' && mime !== 'image/webp' && mime !== 'image/png') continue;

    const width = Number(info.width || 0);
    const height = Number(info.height || 0);
    if (width < 450 || height < 300) continue;
    const ratio = width / height;
    if (ratio < 0.65 || ratio > 2.4) continue;

    const thumbUrl = info.thumburl || info.url;
    if (typeof thumbUrl === 'string' && thumbUrl.startsWith('https://')) {
      return { imageUrl: thumbUrl, source: 'Wikimedia Commons' };
    }
  }
  return null;
}

/**
 * Finds an appetizing, dish-matched main recipe photo with 0 AI tokens:
 * 1) MatPrat.no (authentic Norwegian studio food photography)
 * 2) TheMealDB (international dishes via English imageQuery)
 * 3) Wikimedia Commons (broad culinary fallback)
 */
export async function findRecipeMainImage(recipeName, imageQuery = '') {
  const safeName = String(recipeName ?? '').trim();
  const safeQuery = String(imageQuery ?? '').trim();
  if (!safeName && !safeQuery) return null;

  try {
    const matprat = await findImageOnMatprat(safeName);
    if (matprat) return matprat;
  } catch {
    // Continue to next source
  }

  try {
    const mealDb = await findImageOnTheMealDb(safeQuery || safeName);
    if (mealDb) return mealDb;
  } catch {
    // Continue to next source
  }

  try {
    const wiki = await findImageOnWikimedia(safeQuery || `${safeName} food dish`);
    if (wiki) return wiki;
  } catch {
    // Final fallback: no image found
  }

  return null;
}
