import { validSource, type Source } from './intent';
import { LANGUAGES } from '../data/languages';
import { TONES, type Tone } from './coach';

export type HistoryItem = {
  source?: Source;
  text: string;
  target: string;
  tone: Tone;
  goal: string;
  at: number;
};

export type SharedAsk = {
  source?: Source;
  text: string;
  target: string;
  tone: Tone;
  goal: string;
};

const HISTORY_KEY = 'saybetter:history:v1';
const MAX_ITEMS = 8;
const MAX_TEXT = 6000;
const MAX_GOAL = 200;

function isTone(value: unknown): value is Tone {
  return TONES.some((tone) => tone.value === value);
}

function isTarget(value: unknown): value is string {
  return typeof value === 'string' && LANGUAGES.some((language) => language.code === value);
}

export function loadHistory(): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const value = entry as Record<string, unknown>;
        if (typeof value.text !== 'string' || !value.text.trim()) return [];
        return [
          {
            source: validSource(value.source),
            text: value.text.trim().slice(0, MAX_TEXT),
            target: isTarget(value.target) ? value.target : 'es',
            tone: isTone(value.tone) ? value.tone : 'clear',
            goal: typeof value.goal === 'string' ? value.goal.slice(0, MAX_GOAL) : '',
            at: typeof value.at === 'number' && Number.isFinite(value.at) ? value.at : 0,
          },
        ];
      })
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function saveHistory(items: HistoryItem[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // Local storage may be blocked or full.
  }
}

export function addHistory(items: HistoryItem[], entry: HistoryItem): HistoryItem[] {
  const text = entry.text.trim().slice(0, MAX_TEXT);
  if (!text) return items;
  const rest = items.filter((item) => !(item.text === text && item.target === entry.target));
  return [{ ...entry, text, goal: entry.goal.trim().slice(0, MAX_GOAL) }, ...rest].slice(0, MAX_ITEMS);
}

export function timeAgo(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(timestamp).toLocaleDateString();
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeShare(state: SharedAsk): string {
  return toBase64Url(
    JSON.stringify({
      v: 1,
      source: state.source,
      text: state.text.trim().slice(0, MAX_TEXT),
      target: state.target,
      tone: state.tone,
      goal: state.goal.trim().slice(0, MAX_GOAL),
    }),
  );
}

export function readShareFromUrl(): SharedAsk | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const encoded = params.get('ask');
    if (!encoded || encoded.length > 12000) return null;
    const data = JSON.parse(fromBase64Url(encoded)) as Record<string, unknown>;
    if (typeof data.text !== 'string' || !data.text.trim() || !isTarget(data.target) || !isTone(data.tone)) {
      return null;
    }
    return {
      source: validSource(data.source),
      text: data.text.trim().slice(0, MAX_TEXT),
      target: data.target,
      tone: data.tone,
      goal: typeof data.goal === 'string' ? data.goal.slice(0, MAX_GOAL) : '',
    };
  } catch {
    return null;
  }
}
