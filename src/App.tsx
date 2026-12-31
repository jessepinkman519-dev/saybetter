import { devicePrompt } from './lib/device';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  HelpCircle,
  History,
  ImagePlus,
  Keyboard,
  Lightbulb,
  LoaderCircle,
  Mic,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Square,
  Target,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FaceToFace } from './components/FaceToFace';
import { FeedbackControl } from './components/FeedbackControl';
import { HowItWorks } from './components/HowItWorks';
import { LanguagePicker } from './components/LanguagePicker';
import { RecentModal } from './components/RecentModal';
import { LANGUAGES, findLanguage } from './data/languages';
import { useSpeechRecognition } from './hooks/useSpeechRecognition';
import { useVoiceRecorder } from './hooks/useVoiceRecorder';
import { intentCoach, sources, detectSource, type Source } from './lib/intent';
import { TONES, type CoachResult, type Tone } from './lib/coach';
import {
  addHistory,
  encodeShare,
  loadHistory,
  readShareFromUrl,
  saveHistory,
  type HistoryItem,
} from './lib/history';
import { getCachedTranslation, translateText } from './lib/translate';

const preview = import.meta.env.VITE_LOCAL_PREVIEW === '1';
const SAMPLES = [
  {
    label: 'Buscar clientes',
    text: 'Necesito dos clientes en Medford para pintar casas. No puedo pagar anuncios.',
  },
  {
    label: 'Email my landlord',
    text: 'I need to ask my landlord to fix my heater, it’s been broken for a week and I want to sound firm but polite',
  },
  {
    label: 'Explain compound interest',
    text: 'explain how compound interest works, I’m a total beginner',
  },
];

const WAVE_BARS = [6, 10, 15, 9, 20, 13, 7, 17, 11, 22, 14, 8, 18, 12, 6, 16, 9, 20, 10, 7, 13, 8, 5, 11];

function joinSpeech(first: string, second: string): string {
  const a = first.trim();
  const b = second.trim();
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

function readStoredTone(): Tone {
  try {
    const saved = window.localStorage.getItem('saybetter:tone');
    if (saved && TONES.some((item) => item.value === saved)) return saved as Tone;
  } catch {
    // Local storage may be blocked.
  }
  return 'clear';
}

type TranslationStatus = 'idle' | 'loading' | 'done' | 'error';

type TranslationState = {
  text: string;
  target: string;
  value: string;
  status: TranslationStatus;
  error: string | null;
};

function useTranslatedText(rawText: string, targetCode: string, delayMs: number, source: string) {
  const text = rawText.trim();
  const [retryCount, setRetryCount] = useState(0);
  const [state, setState] = useState<TranslationState>({
    text: '',
    target: targetCode,
    value: '',
    status: 'idle',
    error: null,
  });

  useEffect(() => {
    if (!text) {
      setState({ text: '', target: targetCode, value: '', status: 'idle', error: null });
      return;
    }

    const cached = getCachedTranslation(text, targetCode, source);
    if (cached) {
      setState({ text, target: targetCode, value: cached, status: 'done', error: null });
      return;
    }

    setState({
      text,
      target: targetCode,
      value: '',
      status: 'loading',
      error: null,
    });

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const value = await translateText(text, targetCode, controller.signal, source);
        if (controller.signal.aborted) return;
        setState((previous) =>
          previous.text === text && previous.target === targetCode
            ? { text, target: targetCode, value, status: 'done', error: null }
            : previous,
        );
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : 'Translation failed. Try again.';
        setState((previous) =>
          previous.text === text && previous.target === targetCode
            ? { ...previous, status: 'error', error: message }
            : previous,
        );
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [text, targetCode, delayMs, retryCount, source]);

  const retry = useCallback(() => setRetryCount((count) => count + 1), []);
  return { ...state, retry };
}

type AiCoachPayload = {
  enhanced?: boolean;
  category?: string;
  betterAsk?: string;
  missingDetails?: string[];
  whyStronger?: string[];
};

function useAiCoach(options: {
  cloud: boolean;
  enabled: boolean;
  text: string;
  goal: string;
  details: string;
  tone: Tone;
  targetName: string;
  local: CoachResult | null;
}) {
  const { cloud, enabled, text, goal, details, tone, targetName, local } = options;
  const [aiResult, setAiResult] = useState<{ key: string; device?: boolean; result: CoachResult } | null>(null);
  const [pending, setPending] = useState(false);

  const requestKey = useMemo(
    () => JSON.stringify([cloud, text.trim(), goal.trim(), details.trim(), tone, targetName, local?.betterAsk ?? '']),
    [cloud, text, goal, details, tone, targetName, local?.betterAsk],
  );

  useEffect(() => {
    if (!enabled || !text.trim() || !local) {
      setPending(false);
      return;
    }

    setPending(true);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const device = await devicePrompt(options, controller.signal).catch(() => null);
        if (controller.signal.aborted) return;
        if (device) {
          setAiResult({ key: requestKey, device: true, result: {
            ...local, enhanced: true, betterAsk: device,
            whyStronger: ['Rephrased on this device. Check facts and constraints before use.'],
          }});
          return;
        }
        if (!cloud) return;
        const response = await fetch('/api/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: text.trim(),
            goal: goal.trim(),
            details: details.trim(),
            tone,
            sourceLanguage: targetName,
            localDraft: local,
          }),
          signal: controller.signal,
        });
        const data = (await response.json().catch(() => null)) as AiCoachPayload | null;
        if (data?.enhanced && data.betterAsk) {
          setAiResult({
            key: requestKey,
            result: {
              category: data.category || local.category,
              betterAsk: data.betterAsk,
              missingDetails: Array.isArray(data.missingDetails) ? data.missingDetails.slice(0, 4) : local.missingDetails,
              whyStronger: data.whyStronger?.length ? data.whyStronger.slice(0, 3) : local.whyStronger,
              enhanced: true,
            },
          });
        } else {
          setAiResult((previous) => (previous?.key === requestKey ? null : previous));
        }
      } catch {
        // Keep the built-in coach when the optional AI call fails.
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }, 850);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // The request key captures every input that changes the AI draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, requestKey]);

  const active = enabled && aiResult && aiResult.key === requestKey ? aiResult.result : null;

  return {
    coach: active ?? local,
    isAiActive: Boolean(active),
    onDevice: Boolean(active && aiResult?.device),
    pending: enabled && pending && Boolean(text.trim()),
  };
}

function IconButton(props: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`icon-btn${props.active ? ' is-active' : ''}`}
      onClick={props.onClick}
      disabled={props.disabled}
      aria-label={props.label}
      title={props.label}
    >
      {props.children}
    </button>
  );
}

function SkeletonLines({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`skeleton-lines${compact ? ' is-compact' : ''}`} role="status" aria-label="Translating">
      <span />
      <span />
      <span />
    </div>
  );
}

function BrandMark() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path
        d="M4 6.8A2.8 2.8 0 0 1 6.8 4h7.9a2.8 2.8 0 0 1 2.8 2.8v4.4a2.8 2.8 0 0 1-2.8 2.8H10l-3.8 3.1V14A2.8 2.8 0 0 1 4 11.2V6.8Z"
        fill="currentColor"
      />
      <path
        d="M10.5 17.6v2.6a2.4 2.4 0 0 0 2.4 2.4h4.5l2.9 2.4v-2.4a2.4 2.4 0 0 0 1.7-2.4v-3.8a2.4 2.4 0 0 0-2.4-2.4h-5.3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function App() {
  const [sharedBoot] = useState(() => readShareFromUrl());
  const [sourceChoice, setSource] = useState<Source | 'auto'>(sharedBoot?.source ?? 'auto');
  const [translateOn, setTranslate] = useState(false);
  const [privateMode, setPrivate] = useState(preview || Boolean(sharedBoot));
  const speech = useSpeechRecognition(findLanguage(sourceChoice === 'auto' ? 'en' : sourceChoice).speech);
  const [inputMode, setInputMode] = useState<'voice' | 'type'>(() => (sharedBoot || !speech.supported ? 'type' : 'voice'));
  const [typed, setTyped] = useState(() => sharedBoot?.text ?? '');
  const [targetCode, setTargetCode] = useState(() => {
    if (sharedBoot) return sharedBoot.target;
    try {
      const saved = window.localStorage.getItem('saybetter:target');
      if (saved && LANGUAGES.some((language) => language.code === saved)) return saved;
    } catch {
      // Local storage may be blocked.
    }
    return 'es';
  });
  const [tone, setTone] = useState<Tone>(() => sharedBoot?.tone ?? readStoredTone());
  const [goal, setGoal] = useState(() => sharedBoot?.goal ?? '');
  const [health, setHealth] = useState<{ aiCoach: boolean; transcription: boolean; imageReading: boolean } | null>(null);
  const [showHow, setShowHow] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [faceToFaceOpen, setFaceToFaceOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [extraDetails, setExtraDetails] = useState<{ label: string; value: string }[]>([]);
  const [pendingHint, setPendingHint] = useState<string | null>(null);
  const [hintDraft, setHintDraft] = useState('');
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>(() => loadHistory());
  const [importError, setImportError] = useState<string | null>(null);
  const [screenshotBusy, setScreenshotBusy] = useState(false);

  const stageBodyRef = useRef<HTMLDivElement>(null);
  const typeAreaRef = useRef<HTMLTextAreaElement>(null);
  const screenshotInputRef = useRef<HTMLInputElement>(null);
  const focusTypeRef = useRef(false);

  const appendTyped = useCallback((text: string) => {
    setInputMode('type');
    setTyped((previous) => (previous.trim() ? `${previous.trim()} ${text}` : text));
  }, []);
  const recorder = useVoiceRecorder(appendTyped, sourceChoice === 'auto' ? 'en' : sourceChoice);

  const synthAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const targetLanguage = findLanguage(targetCode);

  useEffect(() => {
    let alive = true;
    if (preview) return;
    fetch('/api/health')
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { aiCoach?: boolean; transcription?: boolean; imageReading?: boolean } | null) => {
        if (alive) {
          setHealth({
            aiCoach: Boolean(data?.aiCoach),
            transcription: Boolean(data?.transcription),
            imageReading: Boolean(data?.imageReading),
          });
        }
      })
      .catch(() => {
        if (alive) setHealth({ aiCoach: false, transcription: false, imageReading: false });
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('saybetter:target', targetCode);
    } catch {
      // Local storage may be blocked.
    }
  }, [targetCode]);

  useEffect(() => {
    try {
      window.localStorage.setItem('saybetter:tone', tone);
    } catch {
      // Local storage may be blocked.
    }
  }, [tone]);

  useEffect(() => {
    saveHistory(historyItems);
  }, [historyItems]);

  useEffect(() => {
    if (!sharedBoot) return;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }, [sharedBoot]);

  useEffect(() => {
    if (!synthAvailable) return;
    const loadVoices = () => window.speechSynthesis.getVoices();
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
  }, [synthAvailable]);

  const voiceText = joinSpeech(speech.finalText, speech.interimText);
  const activeText = (inputMode === 'type' ? typed : voiceText).trim();
  const source = sourceChoice === 'auto' ? (inputMode === 'type' && detectSource(activeText)) || 'en' : sourceChoice;
  const sourceLanguage = findLanguage(source);
  const translating = translateOn && source !== targetCode;
  const hasText = activeText.length > 0;

  const detailsText = useMemo(
    () => extraDetails.map((item) => `${item.label}: ${item.value}`).join('; '),
    [extraDetails],
  );
  const localCoach = useMemo(
    () => intentCoach(activeText, source, goal, detailsText, tone),
    [activeText, source, goal, tone, detailsText],
  );

  const [allowCloud, setAllowCloud] = useState(false);
  const aiEnabled = Boolean(health?.aiCoach) && allowCloud && !privateMode;
  const ai = useAiCoach({
    cloud: aiEnabled,
    enabled: (aiEnabled || (['en','es','ja'].includes(source) && 'LanguageModel' in globalThis)) && localCoach?.category !== 'Exact format' && localCoach?.category !== 'Check correction',
    text: activeText,
    goal,
    details: detailsText,
    tone,
    targetName: sourceLanguage.name,
    local: localCoach,
  });
  const coach = ai.coach;
  const openHints = coach
    ? coach.missingDetails.filter((detail) => !extraDetails.some((item) => item.label === detail))
    : [];

  const rawTranslation = useTranslatedText(translating ? activeText : '', targetCode, 550, source);
  const askText = coach?.betterAsk ?? '';
  const askTranslation = useTranslatedText(translating && !ai.pending ? askText : '', targetCode, 450, source);

  const rawFresh = rawTranslation.text === activeText && rawTranslation.target === targetCode;
  const rawStatus: TranslationStatus = !translating || !hasText ? 'idle' : !rawFresh ? 'loading' : rawTranslation.status;
  const rawValue =
    rawFresh && rawStatus === 'done' ? rawTranslation.value : '';
  const rawLoading = rawStatus === 'loading';

  const askFresh = askTranslation.text === askText && askTranslation.target === targetCode;
  const askStatus: TranslationStatus = !translating || !askText ? 'idle' : !askFresh ? 'loading' : askTranslation.status;
  const askValue =
    askFresh && askStatus === 'done' ? askTranslation.value : '';
  const askLoading = askStatus === 'loading';

  const translatingNow = hasText && (rawLoading || askLoading || ai.pending);

  const stageStatus = speech.listening
    ? 'listening'
    : hasText
      ? ai.pending && !rawLoading && !askLoading
        ? 'sharpening'
        : translatingNow
          ? 'working'
          : rawStatus === 'error' || askStatus === 'error' ? 'limited' : 'ready'
      : 'idle';
  const stageStatusLabel = speech.listening
    ? 'Listening'
    : hasText
      ? stageStatus === 'sharpening'
        ? 'Sharpening'
        : stageStatus === 'working'
          ? 'Translating'
          : stageStatus === 'limited' ? 'Translation issue' : 'Prompt ready'
      : inputMode === 'type'
        ? 'Type below'
        : speech.supported
          ? 'Waiting for you'
          : 'Type instead';

  const rawCopyKey = `raw-copy-${targetCode}`;
  const rawPlayKey = `raw-play-${targetCode}`;
  const askCopyKey = 'ask-source-copy';
  const askPlayKey = 'ask-source-play';
  const askTargetCopyKey = `ask-target-copy-${targetCode}`;
  const askTargetPlayKey = `ask-target-play-${targetCode}`;

  const canUseRaw = rawStatus === 'done' && Boolean(rawValue);
  const canUseBetterAsk = Boolean(coach);
  const canUseAskTranslation = askStatus === 'done' && Boolean(askValue);

  useEffect(() => {
    if (!synthAvailable) return;
    window.speechSynthesis.cancel();
    setSpeakingKey(null);
  }, [activeText, targetCode, synthAvailable]);

  useEffect(() => {
    return () => {
      if (synthAvailable) window.speechSynthesis.cancel();
    };
  }, [synthAvailable]);

  useEffect(() => {
    if (inputMode !== 'voice') return;
    const node = stageBodyRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [voiceText, inputMode]);

  useEffect(() => {
    if (inputMode !== 'type' || !focusTypeRef.current) return;
    focusTypeRef.current = false;
    const timer = window.setTimeout(() => typeAreaRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [inputMode]);

  useEffect(() => {
    if (privateMode || !hasText || speech.listening || !coach || ai.pending || activeText.length < 3) return;
    const timer = window.setTimeout(() => {
      setHistoryItems((items) =>
        addHistory(items, { source, text: activeText, target: targetCode, tone, goal: goal.trim(), at: Date.now() }),
      );
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [source, privateMode, activeText, targetCode, tone, goal, coach, ai.pending, hasText, speech.listening]);

  const closeHow = useCallback(() => setShowHow(false), []);
  const closeRecent = useCallback(() => setShowRecent(false), []);
  const closeFaceToFace = useCallback(() => setFaceToFaceOpen(false), []);

  const resetDetails = () => {
    setExtraDetails([]);
    setPendingHint(null);
    setHintDraft('');
  };

  const speak = (text: string, languageCode: string, key: string) => {
    if (!synthAvailable || !text) return;
    if (speakingKey === key) {
      window.speechSynthesis.cancel();
      setSpeakingKey(null);
      return;
    }
    window.speechSynthesis.cancel();
    const language = findLanguage(languageCode);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language.speech;
    const voices = window.speechSynthesis.getVoices();
    const exact = voices.find((voice) => voice.lang.toLowerCase() === language.speech.toLowerCase());
    const base = language.speech.split('-')[0].toLowerCase();
    const related = voices.find((voice) => voice.lang.toLowerCase().startsWith(base));
    const chosen = exact ?? related;
    if (chosen) utterance.voice = chosen;
    utterance.rate = 0.96;
    utterance.onend = () => setSpeakingKey((current) => (current === key ? null : current));
    utterance.onerror = () => setSpeakingKey((current) => (current === key ? null : current));
    setSpeakingKey(key);
    window.speechSynthesis.speak(utterance);
  };

  const copy = async (text: string, key: string) => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (!ok) return;
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1700);
  };

  const toggleMic = () => {
    if (speech.listening) {
      speech.stop();
      return;
    }
    if (inputMode !== 'voice') setInputMode('voice');
    resetDetails();
    setImportError(null);
    speech.start();
  };

  const switchToType = () => {
    if (speech.listening) speech.stop();
    speech.clearError();
    if (voiceText.trim()) setTyped(voiceText);
    focusTypeRef.current = true;
    setInputMode('type');
  };

  const switchToVoice = () => {
    speech.reset();
    resetDetails();
    setImportError(null);
    setInputMode('voice');
  };

  const clearInput = () => {
    speech.reset();
    setTyped('');
    resetDetails();
    setImportError(null);
  };

  const useSample = (text: string) => {
    speech.reset();
    setGoal('');
    resetDetails();
    setImportError(null);
    setSource('auto');
    setTyped(text);
    setInputMode('type');
  };

  const loadHistoryItem = (item: HistoryItem) => {
    speech.reset();
    resetDetails();
    setImportError(null);
    setSource(item.source ?? 'auto');
    setTyped(item.text);
    setGoal(item.goal);
    setTone(item.tone);
    setTargetCode(item.target);
    setInputMode('type');
    focusTypeRef.current = true;
    setShowRecent(false);
    window.setTimeout(() => typeAreaRef.current?.focus(), 40);
  };

  const clearHistory = () => {
    setHistoryItems([]);
  };

  const submitHint = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = pendingHint;
    const value = hintDraft.trim();
    if (!label || !value) return;
    setExtraDetails((previous) => [...previous.filter((item) => item.label !== label), { label, value }].slice(-4));
    setPendingHint(null);
    setHintDraft('');
  };

  async function importScreenshot(blob: Blob) {
    if (!blob.type.startsWith('image/')) {
      setImportError('Use a PNG, JPG, or WebP screenshot.');
      return;
    }
    if (blob.size > 6 * 1024 * 1024) {
      setImportError('That screenshot is too large. Use one under 6 MB.');
      return;
    }
    if (!health?.imageReading || privateMode) {
      setImportError('Screenshot reading is unavailable. Paste the text instead.');
      return;
    }
    setScreenshotBusy(true);
    setImportError(null);
    try {
      const response = await fetch('/api/read-image', {
        method: 'POST',
        headers: { 'Content-Type': blob.type },
        body: blob,
      });
      const data = (await response.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (!response.ok) {
        throw new Error(data?.error || 'Could not read that screenshot. Try again, or paste the text instead.');
      }
      const text = (data?.text ?? '').trim();
      if (!text) throw new Error('No readable text was found in that screenshot.');
      setTyped((previous) => (previous.trim() ? `${previous.trim()} ${text}` : text));
      setInputMode('type');
      setExtraDetails([]);
      setPendingHint(null);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not read that screenshot. Try again.');
    } finally {
      setScreenshotBusy(false);
    }
  }

  async function pasteFromClipboard() {
    setImportError(null);
    setInputMode('type');
    try {
      if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((type) => type.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            await importScreenshot(blob);
            return;
          }
        }
      }
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        appendTyped(text.trim());
        return;
      }
      setImportError('The clipboard is empty. Copy text or a screenshot first.');
    } catch {
      setImportError('Could not read the clipboard. Use Ctrl+V to paste text, or drop a screenshot here.');
    }
  }

  async function shareAsk() {
    if (!hasText) return;
    const link = `${window.location.origin}${window.location.pathname}#ask=${encodeShare({
      source,
      text: activeText,
      target: targetCode,
      tone,
      goal,
    })}`;
    const ok = await copyToClipboard(link);
    if (!ok) return;
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 2000);
  }

  const handlePasteImage = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const item = Array.from(event.clipboardData.items).find(
      (entry) => entry.kind === 'file' && entry.type.startsWith('image/'),
    );
    const file = item?.getAsFile();
    if (!file) return;
    event.preventDefault();
    void importScreenshot(file);
  };

  const handleDropImage = (event: DragEvent<HTMLTextAreaElement>) => {
    const file = Array.from(event.dataTransfer.files).find((entry) => entry.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    void importScreenshot(file);
  };

  const handleDragOverImage = (event: DragEvent<HTMLTextAreaElement>) => {
    if (Array.from(event.dataTransfer.items).some((item) => item.type.startsWith('image/'))) {
      event.preventDefault();
    }
  };

  const coachTitle = ai.onDevice ? 'Processed on this device' : ai.isAiActive
    ? 'AI draft. Review names, numbers and constraints before use.'
    : ai.pending
      ? 'Checking available coaching options.'
      : aiEnabled
        ? 'Using the local coach. AI enhancement is not active.'
        : 'Built-in coach: instant, local, and always available.';

  const rawPlayLabel = !synthAvailable
    ? 'Audio is not supported in this browser'
    : speakingKey === rawPlayKey
      ? 'Stop audio'
      : 'Listen to translation';
  const rawCopyLabel = copiedKey === rawCopyKey ? 'Copied' : 'Copy translation';
  const askPlayLabel = !synthAvailable
    ? 'Audio is not supported in this browser'
    : speakingKey === askPlayKey
      ? 'Stop audio'
      : 'Listen to the better ask';
  const askCopyLabel = copiedKey === askCopyKey ? 'Copied' : 'Copy the better ask';
  const askTargetPlayLabel = !synthAvailable
    ? 'Audio is not supported in this browser'
    : speakingKey === askTargetPlayKey
      ? 'Stop audio'
      : 'Listen to the translated better ask';
  const askTargetCopyLabel = copiedKey === askTargetCopyKey ? 'Copied' : 'Copy the translated better ask';

  return (
    <div className="app">
      <div className="shell">
        <header className="site-header">
          <a className="brand" href="/" aria-label="SayBetter home">
            <span className="brand-mark">
              <BrandMark />
            </span>
            <span className="brand-name">
              saybetter<span>.</span>
            </span>
            <span className="brand-note">Multilingual prompt coach</span>
          </a>
          <div className="header-actions">
            <button
              type="button"
              className="header-btn"
              onClick={() => setShowRecent(true)}
              aria-label="Recent asks"
              title="Recent asks"
            >
              <History size={16} aria-hidden="true" />
              <span className="btn-text">Recent</span>
            </button>
            <button
              type="button"
              className="header-btn"
              onClick={() => setShowHow(true)}
              aria-label="How it works"
              title="How it works"
            >
              <HelpCircle size={16} aria-hidden="true" />
              <span className="btn-text">How it works</span>
            </button>
          </div>
        </header>

        <section className="hero" aria-labelledby="page-title">
          <div className="hero-copy">
            <p className="eyebrow">Your multilingual AI prompt coach</p>
            <h1 id="page-title">
              <span className="nowrap">Say it your way.</span> <em>Ask it better.</em>
            </h1>
            <p className="hero-sub">
              Speak or type a rough idea. Get a prompt you can copy into AI. Start in English, Spanish, French, Arabic or Japanese.
            </p>
          </div>
          <aside className="hero-note" aria-hidden="true">
            <span className="hero-note-kicker">The idea</span>
            <p>
              Rough words in.
              <br />
              <em>Right ask out.</em>
            </p>
            <span className="hero-note-langs">Hola · Bonjour · नमस्ते · 日本語 · العربية</span>
          </aside>
        </section>

        <main className="workspace">
          <section className={hasText ? 'stage-card filled' : 'stage-card'} aria-label="Speak or type your request">
            <div className="stage-top">
              <div className="stage-label">
                <span className="kicker-light">You say</span>
                <select className="lang-tag" aria-label="Input language" value={sourceChoice}
                  disabled={speech.listening || recorder.recording || recorder.transcribing}
                  onChange={e => { setSource(e.target.value as Source | 'auto'); resetDetails(); }}>
                  <option value="auto">{inputMode === 'voice' ? 'English (default)' : 'Auto · ' + sourceLanguage.native}</option>
                  {sources.map(code => <option key={code} value={code}>{findLanguage(code).native}</option>)}
                </select>
              </div>
              <span className={`status-chip ${stageStatus}`} role="status" aria-live="polite">
                <span className="status-dot" aria-hidden="true" />
                {stageStatusLabel}
              </span>
            </div>

            <div ref={stageBodyRef} className={`stage-body${inputMode === 'type' ? ' is-typing' : ''}`}>
              {inputMode === 'type' ? (
                <textarea
                  ref={typeAreaRef}
                  className="type-area"
                  value={typed}
                  onChange={(event) => {
                    setTyped(event.target.value);
                    if (importError) setImportError(null);
                  }}
                  onPaste={handlePasteImage}
                  onDrop={handleDropImage}
                  onDragOver={handleDragOverImage}
                  placeholder="Type or paste what you need, in your own words…"
                  dir="auto" lang={source} aria-label="Your message"
                  spellCheck="true"
                />
              ) : activeText ? (
                <p dir="auto" lang={source} className="transcript">
                  {speech.finalText}
                  {speech.finalText && speech.interimText ? ' ' : ''}
                  {speech.interimText && <span className="interim">{speech.interimText}</span>}
                </p>
              ) : (
                <div className="stage-empty">
                  <p className="stage-empty-title">
                    {speech.listening ? 'Go ahead, I’m listening.' : 'Say it your way.'}
                  </p>
                  <p className="stage-empty-sub">
                    {speech.listening
                      ? 'Speak naturally. Rough notes are welcome.'
                      : 'Tap the mic and say what you need. A messy first draft is enough.'}
                  </p>
                </div>
              )}
            </div>

            {speech.error && inputMode === 'voice' && (
              <div className="mic-error" role="alert">
                <span>{speech.error}</span>
                <button type="button" onClick={speech.clearError} aria-label="Dismiss microphone message">
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            )}

            {inputMode === 'type' && (importError || recorder.error) && (
              <div className="mic-error" role="alert">
                <span>{importError || recorder.error}</span>
                <button
                  type="button"
                  onClick={() => {
                    setImportError(null);
                    recorder.clearError();
                  }}
                  aria-label="Dismiss message"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            )}

            {inputMode === 'voice' ? (
              <div className="stage-controls">
                <button
                  type="button"
                  className={`mic-btn${speech.listening ? ' is-live' : ''}`}
                  onClick={toggleMic}
                  aria-label={speech.listening ? 'Stop listening' : 'Start speaking'}
                  aria-pressed={speech.listening}
                >
                  {speech.listening ? (
                    <Square size={22} fill="currentColor" aria-hidden="true" />
                  ) : (
                    <Mic size={27} strokeWidth={2.2} aria-hidden="true" />
                  )}
                </button>
                <div className="wave-wrap">
                  <div className={`waveform${speech.listening ? ' is-live' : ''}`} aria-hidden="true">
                    {WAVE_BARS.map((height, index) => (
                      <span
                        key={index}
                        className="wave-bar"
                        style={{ '--h': height, '--i': index } as CSSProperties}
                      />
                    ))}
                  </div>
                  <p className="mic-hint">
                    {speech.listening
                      ? 'Speak naturally. Tap stop when you are done.'
                      : hasText
                        ? 'Tap the mic for a fresh take. Or tweak this one with Type instead.'
                        : speech.supported
                          ? 'Tap the mic to start. Allow mic access if your browser asks.'
                          : 'Live voice is not available here. Type your message instead.'}
                  </p>
                </div>
                <div className="stage-actions">
                  <button type="button" className="ghost-pill" onClick={switchToType}>
                    <Keyboard size={14} aria-hidden="true" />
                    Type instead
                  </button>
                  {hasText && !speech.listening && (
                    <button type="button" className="ghost-icon" onClick={clearInput} aria-label="Clear message" title="Clear message">
                      <RotateCcw size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="stage-controls is-type-mode">
                <div className="type-mode-note">
                  {screenshotBusy ? (
                    <LoaderCircle size={16} className="spin" aria-hidden="true" />
                  ) : (
                    <Keyboard size={16} aria-hidden="true" />
                  )}
                  <span>{screenshotBusy ? 'Reading screenshot…' : health?.imageReading && !privateMode ? 'Type, paste, or drop a screenshot.' : 'Type or paste your request.'}</span>
                </div>
                <div className="stage-actions">
                  <button
                    type="button"
                    className="ghost-pill"
                    onClick={() => void pasteFromClipboard()}
                    disabled={screenshotBusy}
                    title="Paste text or a screenshot from your clipboard"
                  >
                    <ClipboardPaste size={14} aria-hidden="true" />
                    Paste
                  </button>
                  <button
                    type="button"
                    className="ghost-icon"
                    onClick={() => screenshotInputRef.current?.click()}
                    disabled={screenshotBusy || !health?.imageReading || privateMode}
                    aria-label="Upload a screenshot"
                    title={health?.imageReading && !privateMode ? "Upload a screenshot" : "Screenshot reading unavailable"}
                  >
                    <ImagePlus size={16} aria-hidden="true" />
                  </button>
                  {health?.transcription && !privateMode && (
                    <button
                      type="button"
                      className={`ghost-pill${recorder.recording ? ' is-recording' : ''}`}
                      onClick={recorder.toggle}
                      disabled={recorder.transcribing}
                      aria-pressed={recorder.recording}
                      title="Record a voice message and turn it into text"
                    >
                      {recorder.recording ? (
                        <Square size={12} fill="currentColor" aria-hidden="true" />
                      ) : recorder.transcribing ? (
                        <LoaderCircle size={13} className="spin" aria-hidden="true" />
                      ) : (
                        <Mic size={14} aria-hidden="true" />
                      )}
                      {recorder.recording ? 'Stop' : recorder.transcribing ? 'Transcribing' : 'Record'}
                    </button>
                  )}
                  {speech.supported && (
                    <button type="button" className="ghost-pill" onClick={switchToVoice}>
                      <Mic size={14} aria-hidden="true" />
                      Use voice
                    </button>
                  )}
                  {hasText && (
                    <button type="button" className="ghost-icon" onClick={clearInput} aria-label="Clear message" title="Clear message">
                      <RotateCcw size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <input
                  ref={screenshotInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    event.target.value = '';
                    if (file) void importScreenshot(file);
                  }}
                />
              </div>
            )}

            <div className="stage-footer">
              <span className="samples-label">Try one</span>
              {SAMPLES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  className="sample-chip"
                  title={sample.text}
                  onClick={() => useSample(sample.text)}
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </section>

          <section className="output-column" aria-label="Translations and better ask">
            <div className="intent-settings">
              {health?.aiCoach && !privateMode && <label><input type="checkbox" checked={allowCloud}
                onChange={e => setAllowCloud(e.target.checked)} /> Allow cloud coaching via Baseten</label>}
              {!preview && <label><input type="checkbox" checked={translateOn} disabled={privateMode}
                onChange={e => { setTranslate(e.target.checked); if (source === targetCode) setTargetCode(source === 'en' ? 'es' : 'en'); }} /> Translate too</label>}
              <label><input type="checkbox" checked={privateMode} disabled={preview || recorder.recording || recorder.transcribing || screenshotBusy}
                onChange={e => { setPrivate(e.target.checked); setTranslate(false); setAllowCloud(false); }} /> {preview ? 'Local preview · prompt coach' : 'Local drafts only'}</label>
              <small>{privateMode ? 'No new history or cloud coaching. Browser dictation may still use a speech service.' :
                translateOn ? 'Original and prompt may go to translation providers.' : 'Choose your language before speaking. Auto estimates typed language.'}</small>
            </div>
            <div className="output-toolbar">
              {translateOn && <div className="toolbar-group">
                <span className="toolbar-label">Translate into</span>
                <LanguagePicker value={targetCode} onChange={setTargetCode} />
                {!translating && <small>Choose a different language</small>}
              </div>}
              <div className="toolbar-group">
                <span className="toolbar-label">Tone</span>
                <span className="select-shell">
                  <select
                    value={tone}
                    onChange={(event) => setTone(event.target.value as Tone)}
                    aria-label="Tone of the better ask"
                  >
                    {TONES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} aria-hidden="true" />
                </span>
              </div>
              <div className="toolbar-actions">
                <button
                  type="button"
                  className="tool-pill tool-pill-strong"
                  onClick={() => setFaceToFaceOpen(true)}
                  disabled={!canUseRaw && !canUseAskTranslation}
                  title="Show the translation large for the other person"
                >
                  <Users size={14} aria-hidden="true" />
                  Face to face
                </button>
                <button
                  type="button"
                  className="tool-pill"
                  onClick={() => void shareAsk()}
                  disabled={!hasText || privateMode}
                  title="Copy a link that reopens this ask"
                >
                  {shareCopied ? (
                    <Check size={14} strokeWidth={2.6} aria-hidden="true" />
                  ) : (
                    <Share2 size={14} aria-hidden="true" />
                  )}
                  {shareCopied ? 'Link copied' : 'Share'}
                </button>
              </div>
            </div>

            <article className="ask-card" aria-labelledby="better-ask-title">
              <div className="card-head">
                <div className="card-title-group">
                  <span className="card-kicker" id="better-ask-title">
                    AI-ready prompt
                  </span>
                  {coach && <span className="category-pill">{coach.category}</span>}
                </div>
                <div className="card-actions">
                  <span className={`coach-badge${ai.isAiActive ? ' is-ai' : ''}`} title={coachTitle}>
                    {ai.pending ? (
                      <LoaderCircle size={12} className="spin" aria-hidden="true" />
                    ) : (
                      <Sparkles size={12} aria-hidden="true" />
                    )}
                    {ai.pending ? 'Sharpening' : ai.onDevice ? 'Device AI' : ai.isAiActive ? 'AI-enhanced' : 'Local rules'}
                  </span>
                  <IconButton
                    label={askPlayLabel}
                    onClick={() => speak(coach?.betterAsk ?? '', source, askPlayKey)}
                    disabled={!canUseBetterAsk || !synthAvailable}
                    active={speakingKey === askPlayKey}
                  >
                    {speakingKey === askPlayKey ? (
                      <VolumeX size={15} aria-hidden="true" />
                    ) : (
                      <Volume2 size={15} aria-hidden="true" />
                    )}
                  </IconButton>
                  <IconButton
                    label={askCopyLabel}
                    onClick={() => copy(coach?.betterAsk ?? '', askCopyKey)}
                    disabled={!canUseBetterAsk}
                  >
                    {copiedKey === askCopyKey ? (
                      <Check size={15} strokeWidth={2.6} aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )}
                  </IconButton>
                </div>
              </div>

              {!coach ? (
                <div className="ask-empty">
                  <div className="ask-empty-mark" aria-hidden="true">
                    <Sparkles size={20} />
                  </div>
                  <div>
                    <p className="ask-empty-title">A clearer ask will appear here.</p>
                    <p className="placeholder-text">
                      Try a sample or use your own words. Review your prompt, add context and copy it into your AI assistant.
                    </p>
                    <div className="recipe-row" aria-hidden="true">
                      <span>01 Goal</span>
                      <span>02 Details</span>
                      <span>03 Better ask</span>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {coach.category === 'Check correction' && <p role="status">Please check which instruction you want to keep.</p>}
                  <p className="ask-prompt" dir="auto" lang={source}>{coach.betterAsk}</p>

                  <div className="ask-extras">
                    {(openHints.length > 0 || extraDetails.length > 0) && (
                      <div className="missing-row">
                        <span className="micro-label">
                          {openHints.length > 0 ? 'Add if you can — tap to answer' : 'Details you added'}
                        </span>
                        <div className="chips">
                          {openHints.map((detail) => (
                            <button
                              type="button"
                              key={detail}
                              className={`missing-chip is-button${pendingHint === detail ? ' is-active' : ''}`}
                              onClick={() => {
                                setPendingHint(pendingHint === detail ? null : detail);
                                setHintDraft('');
                              }}
                              aria-expanded={pendingHint === detail}
                            >
                              <Plus size={11} strokeWidth={2.8} aria-hidden="true" />
                              {detail}
                            </button>
                          ))}
                          {extraDetails.map((item) => (
                            <span className="missing-chip is-added" key={item.label}>
                              <Check size={11} strokeWidth={2.8} aria-hidden="true" />
                              <span>
                                <strong>{item.label}:</strong> {item.value}
                              </span>
                              <button
                                type="button"
                                className="chip-remove"
                                onClick={() =>
                                  setExtraDetails((previous) => previous.filter((entry) => entry.label !== item.label))
                                }
                                aria-label={`Remove ${item.label}`}
                              >
                                <X size={11} aria-hidden="true" />
                              </button>
                            </span>
                          ))}
                        </div>
                        {pendingHint && (
                          <form className="hint-form" onSubmit={submitHint}>
                            <input
                              autoFocus
                              value={hintDraft}
                              onChange={(event) => setHintDraft(event.target.value)}
                              placeholder={`Add ${pendingHint.toLowerCase()}…`}
                              aria-label={`Add ${pendingHint}`}
                              maxLength={160}
                            />
                            <button type="submit" className="hint-add" disabled={!hintDraft.trim()}>
                              Add
                            </button>
                            <button
                              type="button"
                              className="hint-cancel"
                              onClick={() => {
                                setPendingHint(null);
                                setHintDraft('');
                              }}
                              aria-label="Cancel"
                            >
                              <X size={13} aria-hidden="true" />
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                    <label className="goal-field">
                      <Target size={15} aria-hidden="true" />
                      <input
                        type="text"
                        value={goal}
                        onChange={(event) => setGoal(event.target.value)}
                        placeholder="What outcome do you want? (optional)"
                        aria-label="Desired outcome"
                        maxLength={200}
                        autoComplete="off"
                      />
                      {goal && (
                        <button
                          type="button"
                          className="goal-clear"
                          onClick={() => setGoal('')}
                          aria-label="Clear desired outcome"
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      )}
                    </label>
                  </div>

                  {translating && <div className="ask-translation">
                    <div className="ask-translation-head">
                      <div className="ask-translation-label">
                        <span className="ask-translation-title">Better ask · {targetLanguage.name}</span>
                        <span className="ask-translation-native" lang={targetLanguage.code}>
                          {targetLanguage.native}
                        </span>
                        {askLoading && (
                          <span className="updating-tag">
                            <LoaderCircle size={11} className="spin" aria-hidden="true" />
                            Translating
                          </span>
                        )}
                      </div>
                      <div className="card-actions">
                        <IconButton
                          label={askTargetPlayLabel}
                          onClick={() => speak(askValue, targetCode, askTargetPlayKey)}
                          disabled={!canUseAskTranslation || !synthAvailable}
                          active={speakingKey === askTargetPlayKey}
                        >
                          {speakingKey === askTargetPlayKey ? (
                            <VolumeX size={14} aria-hidden="true" />
                          ) : (
                            <Volume2 size={14} aria-hidden="true" />
                          )}
                        </IconButton>
                        <IconButton
                          label={askTargetCopyLabel}
                          onClick={() => copy(askValue, askTargetCopyKey)}
                          disabled={!canUseAskTranslation}
                        >
                          {copiedKey === askTargetCopyKey ? (
                            <Check size={14} strokeWidth={2.6} aria-hidden="true" />
                          ) : (
                            <Copy size={13} aria-hidden="true" />
                          )}
                        </IconButton>
                      </div>
                    </div>

                    {askStatus === 'error' && (
                      <div className="error-inline" role="alert">
                        <span>{askTranslation.error}</span>
                        <button type="button" className="retry-btn" onClick={askTranslation.retry}>
                          <RotateCcw size={12} aria-hidden="true" />
                          Retry
                        </button>
                      </div>
                    )}
                    {askStatus !== 'error' && askValue && (
                      <p
                        className={`ask-translated-text${askLoading ? ' is-refreshing' : ''}`}
                        lang={targetLanguage.code}
                        dir={targetLanguage.rtl ? 'rtl' : 'ltr'}
                      >
                        {askValue}
                      </p>
                    )}
                    {askStatus !== 'error' && !askValue && <SkeletonLines compact />}
                  </div>}

                  <details className="why-box">
                    <summary>
                      <Lightbulb size={13} aria-hidden="true" />
                      Why this ask is stronger
                    </summary>
                    <ul>
                      {coach.whyStronger.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </details>

                  {!privateMode && <FeedbackControl
                    key={`${askText}|${ai.isAiActive ? 'ai' : 'builtin'}`}
                    source={ai.isAiActive ? 'ai' : 'builtin'}
                    target={targetCode}
                    category={coach.category}
                  />}
                </>
              )}
            </article>
            {translating && <article className="translation-card" aria-labelledby="live-translation-title">
              <div className="card-head">
                <div className="card-title-group">
                  <span className="card-kicker" id="live-translation-title">
                    Live translation
                  </span>
                  <span className="target-tag" lang={targetLanguage.code}>
                    {targetLanguage.native}
                  </span>
                  {rawLoading && (
                    <span className="updating-tag">
                      <LoaderCircle size={11} className="spin" aria-hidden="true" />
                      Translating
                    </span>
                  )}
                </div>
                <div className="card-actions">
                  <IconButton
                    label={rawPlayLabel}
                    onClick={() => speak(rawValue, targetCode, rawPlayKey)}
                    disabled={!canUseRaw || !synthAvailable}
                    active={speakingKey === rawPlayKey}
                  >
                    {speakingKey === rawPlayKey ? (
                      <VolumeX size={15} aria-hidden="true" />
                    ) : (
                      <Volume2 size={15} aria-hidden="true" />
                    )}
                  </IconButton>
                  <IconButton
                    label={rawCopyLabel}
                    onClick={() => copy(rawValue, rawCopyKey)}
                    disabled={!canUseRaw}
                  >
                    {copiedKey === rawCopyKey ? (
                      <Check size={15} strokeWidth={2.6} aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )}
                  </IconButton>
                </div>
              </div>

              <div className="translation-body">
                {rawStatus === 'idle' && (
                  <div className="empty-block">
                    <p className="placeholder-text">
                      Your words will land here in <strong>{targetLanguage.name}</strong>.
                    </p>
                    <p className="placeholder-sub">Speak or type on the left. Translation starts when you pause.</p>
                  </div>
                )}
                {rawStatus === 'error' && (
                  <div className="error-inline" role="alert">
                    <span>{rawTranslation.error}</span>
                    <button type="button" className="retry-btn" onClick={rawTranslation.retry}>
                      <RotateCcw size={12} aria-hidden="true" />
                      Retry
                    </button>
                  </div>
                )}
                {rawStatus !== 'idle' && rawStatus !== 'error' && rawValue && (
                  <p
                    className={`translated-text${rawLoading ? ' is-refreshing' : ''}`}
                    lang={targetLanguage.code}
                    dir={targetLanguage.rtl ? 'rtl' : 'ltr'}
                  >
                    {rawValue}
                  </p>
                )}
                {rawStatus !== 'idle' && rawStatus !== 'error' && !rawValue && <SkeletonLines />}
              </div>
            </article>}
          </section>
        </main>

        <footer className="site-footer">
          <span>
            <strong>Translations</strong> are optional · <strong>Speech</strong> handled by your browser
          </span>
          <span>{preview ? 'Preview · cloud tools disabled' : 'Recent drafts stay in this browser. Shared links contain your input and goal.'}</span>
        </footer>
      </div>

      <HowItWorks
        open={showHow}
        aiEnabled={aiEnabled}
        transcriptionEnabled={Boolean(health?.transcription)}
        imageReadingEnabled={Boolean(health?.imageReading)}
        onClose={closeHow}
      />
      <RecentModal
        open={showRecent}
        items={historyItems}
        onPick={loadHistoryItem}
        onClear={clearHistory}
        onClose={closeRecent}
      />
      <FaceToFace
        open={faceToFaceOpen}
        language={targetLanguage} source={sourceLanguage}
        rawTranslation={canUseRaw ? rawValue : ''}
        betterAskTranslation={canUseAskTranslation ? askValue : ''}
        onClose={closeFaceToFace}
      />
    </div>
  );
}
