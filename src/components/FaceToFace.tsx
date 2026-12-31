import { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, Mic, Square, Volume2, VolumeX, X } from 'lucide-react';
import type { Language } from '../data/languages';
import { translateText } from '../lib/translate';

type Props = {
  open: boolean;
  source: Language;
  language: Language;
  rawTranslation: string;
  betterAskTranslation: string;
  onClose: () => void;
};

function getRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

const REPLY_MIC_ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Type the reply instead.',
  'service-not-allowed': 'Microphone access is blocked. Type the reply instead.',
  'audio-capture': 'No microphone was found. Type the reply instead.',
  network: 'Speech recognition needs an internet connection. Type the reply instead.',
  'language-not-supported': 'Speech recognition for this language is not available here. Type the reply instead.',
};

export function FaceToFace({ open, source, language, rawTranslation, betterAskTranslation, onClose }: Props) {
  const [mode, setMode] = useState<'better' | 'raw'>('better');
  const [reply, setReply] = useState('');
  const [replyResult, setReplyResult] = useState<{ text: string; value: string } | null>(null);
  const [translating, setTranslating] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [playingKey, setPlayingKey] = useState<string | null>(null);

  const closeRef = useRef<HTMLButtonElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const translateControllerRef = useRef<AbortController | null>(null);

  const hasBetter = Boolean(betterAskTranslation);
  const hasRaw = Boolean(rawTranslation);
  const activeMode: 'better' | 'raw' = hasBetter && mode === 'better' ? 'better' : hasRaw ? 'raw' : 'better';
  const activeText = activeMode === 'better' ? betterAskTranslation : rawTranslation;
  const synthAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const replySpeechSupported = Boolean(getRecognitionConstructor());

  const stopReplyMic = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      try {
        recognition.abort();
      } catch {
        // The browser may have already ended this session.
      }
    }
    setListening(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    setMode('better');
    setReply('');
    setReplyResult(null);
    setReplyError(null);
    setPlayingKey(null);
    setTranslating(false);

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => closeRef.current?.focus(), 40);

    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(timer);
      translateControllerRef.current?.abort();
      stopReplyMic();
      if (synthAvailable) window.speechSynthesis.cancel();
    };
  }, [open, onClose, stopReplyMic, synthAvailable]);

  function speak(text: string, languageCode: string, key: string) {
    if (!synthAvailable || !text) return;
    if (playingKey === key) {
      window.speechSynthesis.cancel();
      setPlayingKey(null);
      return;
    }
    window.speechSynthesis.cancel();
    const lang = languageCode === source.code ? source.speech : language.speech;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    const voices = window.speechSynthesis.getVoices();
    const base = lang.split('-')[0].toLowerCase();
    const chosen =
      voices.find((voice) => voice.lang.toLowerCase() === lang.toLowerCase()) ??
      voices.find((voice) => voice.lang.toLowerCase().startsWith(base));
    if (chosen) utterance.voice = chosen;
    utterance.rate = 0.94;
    utterance.onend = () => setPlayingKey((current) => (current === key ? null : current));
    utterance.onerror = () => setPlayingKey((current) => (current === key ? null : current));
    setPlayingKey(key);
    window.speechSynthesis.speak(utterance);
  }

  function toggleReplyMic() {
    if (listening) {
      stopReplyMic();
      return;
    }
    const Constructor = getRecognitionConstructor();
    if (!Constructor) {
      setReplyError('Voice reply is not available in this browser. Type the reply instead.');
      return;
    }
    stopReplyMic();
    setReplyError(null);

    const recognition = new Constructor();
    recognition.lang = language.speech;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;
      let finalText = '';
      let interim = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const part = result[0]?.transcript ?? '';
        if (result.isFinal) finalText += part;
        else interim += part;
      }
      const spoken = `${finalText} ${interim}`.trim();
      if (spoken) setReply(spoken);
    };
    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      const message = REPLY_MIC_ERRORS[event.error];
      if (message) {
        recognitionRef.current = null;
        setListening(false);
        setReplyError(message);
      }
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
        setListening(false);
      }
    };

    try {
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setReplyError('Could not start the microphone. Type the reply instead.');
    }
  }

  async function translateReply() {
    const text = reply.trim();
    if (!text || translating) return;
    stopReplyMic();
    translateControllerRef.current?.abort();
    const controller = new AbortController();
    translateControllerRef.current = controller;
    setTranslating(true);
    setReplyError(null);
    try {
      const value = await translateText(text, source.code, controller.signal, language.code);
      if (controller.signal.aborted) return;
      setReplyResult({ text, value });
    } catch (error) {
      if (controller.signal.aborted) return;
      setReplyError(error instanceof Error ? error.message : 'Translation failed. Try again.');
    } finally {
      if (!controller.signal.aborted) setTranslating(false);
    }
  }

  if (!open) return null;

  const showResult = Boolean(replyResult && replyResult.text === reply.trim());

  return (
    <div
      className="modal-backdrop face-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="face-modal" role="dialog" aria-modal="true" aria-label={`Face to face in ${language.name}`}>
        <div className="face-head">
          <div>
            <span className="eyebrow">Face to face</span>
            <div className="face-lang">
              {language.native} · {language.name}
            </div>
          </div>
          <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close face to face">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <section className="face-say" aria-label="What you want to say">
          {hasBetter && hasRaw && (
            <div className="face-tabs" role="group" aria-label="Choose which text to show">
              <button
                type="button"
                className={`face-tab${activeMode === 'better' ? ' is-active' : ''}`}
                aria-pressed={activeMode === 'better'}
                onClick={() => setMode('better')}
              >
                Better ask
              </button>
              <button
                type="button"
                className={`face-tab${activeMode === 'raw' ? ' is-active' : ''}`}
                aria-pressed={activeMode === 'raw'}
                onClick={() => setMode('raw')}
              >
                My words
              </button>
            </div>
          )}
          <p className="face-text" lang={language.code} dir={language.rtl ? 'rtl' : 'ltr'}>
            {activeText || '…'}
          </p>
          <div className="face-actions">
            <button
              type="button"
              className="face-play"
              onClick={() => speak(activeText, language.code, 'main')}
              disabled={!activeText || !synthAvailable}
            >
              {playingKey === 'main' ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
              {playingKey === 'main' ? 'Stop' : 'Play aloud'}
            </button>
            <p className="face-hint">Show this to the other person, or let them listen.</p>
          </div>
        </section>

        <section className="face-reply" aria-label="Their reply">
          <div className="face-reply-head">
            <span className="face-reply-title">Their reply · {language.name}</span>
          </div>
          <div className="face-reply-input">
            <textarea
              value={reply}
              onChange={(event) => {
                if (recognitionRef.current) stopReplyMic();
                setReply(event.target.value);
                setReplyError(null);
              }}
              placeholder={`Type or speak their reply in ${language.name}…`}
              aria-label={`Their reply in ${language.name}`}
              lang={language.code}
              dir={language.rtl ? 'rtl' : 'ltr'}
              rows={2}
            />
            {replySpeechSupported && (
              <button
                type="button"
                className={`face-mic${listening ? ' is-live' : ''}`}
                onClick={toggleReplyMic}
                aria-label={listening ? 'Stop listening to the reply' : `Speak the reply in ${language.name}`}
                aria-pressed={listening}
              >
                {listening ? (
                  <Square size={15} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Mic size={18} aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          {replyError && (
            <p className="face-error" role="alert">
              {replyError}
            </p>
          )}

          <div className="face-reply-foot">
            <button
              type="button"
              className="face-translate"
              onClick={() => void translateReply()}
              disabled={!reply.trim() || translating}
            >
              {translating && <LoaderCircle size={14} className="spin" aria-hidden="true" />}
              {translating ? 'Translating…' : 'Translate reply'}
            </button>
          </div>

          {showResult && replyResult && (
            <div className="face-result">
              <span className="micro-label">In {source.name}</span>
              <p className="face-result-text">{replyResult.value}</p>
              <div className="face-result-actions">
                <button
                  type="button"
                  className="face-play-small"
                  onClick={() => speak(replyResult.value, source.code, 'reply')}
                  disabled={!synthAvailable}
                >
                  {playingKey === 'reply' ? (
                    <VolumeX size={13} aria-hidden="true" />
                  ) : (
                    <Volume2 size={13} aria-hidden="true" />
                  )}
                  {playingKey === 'reply' ? 'Stop' : 'Play in ' + source.name}
                </button>
              </div>
            </div>
          )}
        </section>

        <p className="face-note">Audio plays with your device voice. Nothing on this screen is saved.</p>
      </div>
    </div>
  );
}
