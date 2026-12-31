import { useCallback, useEffect, useRef, useState } from 'react';

function getRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

function joinText(first: string, second: string): string {
  const a = first.trim();
  const b = second.trim();
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

// Chrome can stop sending results while a session stays open. Start a fresh session after this long without activity.
const STALL_TIMEOUT_MS = 8000;
const STALL_CHECK_MS = 1000;
const RESTART_DELAY_MS = 280;
const STOP_FALLBACK_MS = 1500;

const FATAL_ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow the mic in your browser, or type your message instead.',
  'service-not-allowed': 'Microphone access is blocked. Allow the mic in your browser, or type your message instead.',
  'audio-capture': 'No microphone was found. Check your device, or type your message instead.',
  network: 'Speech recognition needs an internet connection. Check it, or type your message instead.',
  'language-not-supported': 'Speech recognition for this language is not available in this browser. Type your message instead.',
};

export type SpeechController = {
  supported: boolean;
  listening: boolean;
  finalText: string;
  interimText: string;
  error: string | null;
  start: () => void;
  stop: () => void;
  reset: () => void;
  clearError: () => void;
};

export function useSpeechRecognition(locale = 'en-US'): SpeechController {
  const [supported] = useState(() => Boolean(getRecognitionConstructor()));
  const [listening, setListening] = useState(false);
  const [finalText, setFinalText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldListenRef = useRef(false);
  const finalRef = useRef('');
  const interimRef = useRef('');
  const lastActivityRef = useRef(0);
  const restartTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const watchdogTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (watchdogTimerRef.current !== null) {
      window.clearInterval(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  }, []);

  const commitInterim = useCallback(() => {
    const pending = interimRef.current.trim();
    if (!pending) return;
    const next = joinText(finalRef.current, pending);
    finalRef.current = next;
    interimRef.current = '';
    setFinalText(next);
    setInterimText('');
  }, []);

  const detachRecognition = useCallback((recognition: SpeechRecognitionLike | null) => {
    if (!recognition) return;
    recognition.onstart = null;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try {
      recognition.abort();
    } catch {
      // The browser may already have ended this session.
    }
  }, []);

  const createAndStart = useCallback(() => {
    const Constructor = getRecognitionConstructor();
    if (!Constructor) {
      shouldListenRef.current = false;
      setListening(false);
      setError('Live voice is not available in this browser. Type your message instead.');
      return;
    }

    const recognition = new Constructor();
    recognition.lang = locale;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;
    lastActivityRef.current = Date.now();

    recognition.onstart = () => {
      if (recognitionRef.current !== recognition) return;
      lastActivityRef.current = Date.now();
      setError(null);
      setListening(true);
    };

    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;
      lastActivityRef.current = Date.now();

      let addedFinal = '';
      const interimParts: string[] = [];

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) addedFinal += transcript;
        else if (transcript.trim()) interimParts.push(transcript.trim());
      }

      if (addedFinal.trim()) {
        const next = joinText(finalRef.current, addedFinal.trim());
        finalRef.current = next;
        setFinalText(next);
      }

      const nextInterim = interimParts.join(' ').trim();
      interimRef.current = nextInterim;
      setInterimText(nextInterim);
    };

    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      // Ignore errors caused by our own teardown after Stop.
      if (!shouldListenRef.current) return;
      const message = FATAL_ERROR_MESSAGES[event.error];
      if (!message) return;
      shouldListenRef.current = false;
      clearTimers();
      setListening(false);
      setError(message);
    };

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      commitInterim();

      if (!shouldListenRef.current) {
        setListening(false);
        return;
      }

      lastActivityRef.current = Date.now();
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (shouldListenRef.current) createAndStart();
      }, RESTART_DELAY_MS);
    };

    try {
      recognition.start();
    } catch {
      shouldListenRef.current = false;
      setListening(false);
      setError('Could not start the microphone. Wait a moment and try again, or type your message instead.');
    }
  }, [clearTimers, commitInterim, locale]);

  const start = useCallback(() => {
    clearTimers();
    setError(null);
    const previous = recognitionRef.current;
    recognitionRef.current = null;
    detachRecognition(previous);

    finalRef.current = '';
    interimRef.current = '';
    setFinalText('');
    setInterimText('');
    shouldListenRef.current = true;
    setListening(true);
    createAndStart();

    if (!shouldListenRef.current) return;
    watchdogTimerRef.current = window.setInterval(() => {
      if (!shouldListenRef.current || Date.now() - lastActivityRef.current < STALL_TIMEOUT_MS) return;

      // Chrome stopped sending results. Keep the words so far and start a fresh session.
      const recognition = recognitionRef.current;
      commitInterim();
      if (recognition) {
        recognitionRef.current = null;
        detachRecognition(recognition);
      }
      createAndStart();
    }, STALL_CHECK_MS);
  }, [clearTimers, commitInterim, createAndStart, detachRecognition]);

  const stop = useCallback(() => {
    shouldListenRef.current = false;
    clearTimers();
    setListening(false);
    const recognition = recognitionRef.current;
    if (!recognition) {
      commitInterim();
      return;
    }
    try {
      recognition.stop();
    } catch {
      commitInterim();
      return;
    }
    fallbackTimerRef.current = window.setTimeout(() => {
      fallbackTimerRef.current = null;
      if (recognitionRef.current === recognition) {
        commitInterim();
        detachRecognition(recognition);
        recognitionRef.current = null;
      }
    }, STOP_FALLBACK_MS);
  }, [clearTimers, commitInterim, detachRecognition]);

  const reset = useCallback(() => {
    clearTimers();
    shouldListenRef.current = false;
    const previous = recognitionRef.current;
    recognitionRef.current = null;
    detachRecognition(previous);
    finalRef.current = '';
    interimRef.current = '';
    setFinalText('');
    setInterimText('');
    setListening(false);
    setError(null);
  }, [clearTimers, detachRecognition]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      clearTimers();
      shouldListenRef.current = false;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      detachRecognition(recognition);
    };
  }, [clearTimers, detachRecognition]);

  return {
    supported,
    listening,
    finalText,
    interimText,
    error,
    start,
    stop,
    reset,
    clearError,
  };
}
