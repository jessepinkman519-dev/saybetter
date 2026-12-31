import { deviceTranslate } from './device';
const translationCache = new Map<string, string>();

function cacheKey(text: string, target: string, source: string): string {
  return `${source}>${target}|${text}`;
}

export function getCachedTranslation(text: string, target: string, source = 'en'): string | undefined {
  return translationCache.get(cacheKey(text, target, source));
}

export async function translateText(
  text: string,
  target: string,
  signal?: AbortSignal,
  source = 'en',
): Promise<string> {
  const key = cacheKey(text, target, source);
  const cached = translationCache.get(key);
  if (cached) return cached;

  if (source === target) return text;
  const local = await deviceTranslate(text, source, target, signal).catch(() => null);
  signal?.throwIfAborted();
  if (local) return local;

  let response: Response;
  try {
    response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, target, source }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('The translation service could not be reached. Check your connection and try again.');
  }

  const data = (await response.json().catch(() => null)) as { translation?: string; error?: string } | null;
  if (!response.ok) {
    throw new Error(data?.error || 'Translation is unavailable right now. Try again.');
  }
  if (!data?.translation) {
    throw new Error('The translation service returned an empty result. Try again.');
  }

  if (translationCache.size > 250) {
    const oldest = translationCache.keys().next().value;
    if (oldest) translationCache.delete(oldest);
  }
  translationCache.set(key, data.translation);
  return data.translation;
}
