import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_RECORDING_SECONDS = 60;
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

function microphoneError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone access is blocked. Allow the mic in your browser, or type your message instead.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found. Check your device, or type your message instead.';
  }
  return 'Could not start recording. Check your microphone, or type your message instead.';
}

export type VoiceRecorderController = {
  supported: boolean;
  recording: boolean;
  transcribing: boolean;
  error: string | null;
  toggle: () => void;
  clearError: () => void;
};

// Records a short clip and sends it to the server's speech-to-text backup.
export function useVoiceRecorder(onText: (text: string) => void, locale = 'en'): VoiceRecorderController {
  const [supported] = useState(
    () => typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia),
  );
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordingRef = useRef(false);
  const transcribingRef = useRef(false);
  const aliveRef = useRef(true);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const upload = useCallback(async (blob: Blob) => {
    if (!aliveRef.current) return;
    setTranscribing(true);
    transcribingRef.current = true;
    try {
      const response = await fetch('/api/transcribe?language=' + encodeURIComponent(locale), {
        method: 'POST',
        headers: { 'Content-Type': blob.type || 'audio/webm' },
        body: blob,
      });
      const data = (await response.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (!response.ok) {
        throw new Error(data?.error || 'Could not turn the recording into text. Try again, or type your message instead.');
      }
      const text = data?.text?.trim() ?? '';
      if (!text) throw new Error('No speech was found in that recording. Try again and speak clearly.');
      if (aliveRef.current) onTextRef.current(text);
    } catch (uploadError) {
      if (aliveRef.current) {
        setError(uploadError instanceof Error ? uploadError.message : 'Could not turn the recording into text. Try again.');
      }
    } finally {
      transcribingRef.current = false;
      if (aliveRef.current) setTranscribing(false);
    }
  }, [locale]);

  const stop = useCallback(() => {
    clearTimer();
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        recorderRef.current = null;
        stopStream();
        recordingRef.current = false;
        if (aliveRef.current) setRecording(false);
      }
    }
  }, [clearTimer, stopStream]);

  const start = useCallback(async () => {
    if (!supported) {
      setError('Recording is not available in this browser. Type your message instead.');
      return;
    }
    setError(null);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (micError) {
      if (aliveRef.current) setError(microphoneError(micError));
      return;
    }
    if (!aliveRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    const mimeType = MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported?.(type));
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      setError('Could not start recording. Try again, or type your message instead.');
      return;
    }

    streamRef.current = stream;
    recorderRef.current = recorder;
    chunksRef.current = [];

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onerror = () => {
      if (aliveRef.current) setError('The recording stopped with an error. Try again, or type your message instead.');
    };
    recorder.onstop = () => {
      clearTimer();
      recorderRef.current = null;
      stopStream();
      recordingRef.current = false;
      const chunks = chunksRef.current;
      chunksRef.current = [];
      if (aliveRef.current) setRecording(false);
      if (chunks.length === 0) {
        if (aliveRef.current) setError('That recording was empty. Try again and speak for a few seconds.');
        return;
      }
      void upload(new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }));
    };

    try {
      recorder.start();
    } catch {
      recorderRef.current = null;
      stopStream();
      setError('Could not start recording. Try again, or type your message instead.');
      return;
    }

    recordingRef.current = true;
    setRecording(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      stop();
    }, MAX_RECORDING_SECONDS * 1000);
  }, [clearTimer, stop, stopStream, supported, upload]);

  const toggle = useCallback(() => {
    if (recordingRef.current) {
      stop();
      return;
    }
    if (transcribingRef.current) return;
    void start();
  }, [start, stop]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      clearTimer();
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onerror = null;
        recorder.onstop = null;
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // The recorder may already have stopped.
          }
        }
      }
      stopStream();
    };
  }, [clearTimer, stopStream]);

  return { supported, recording, transcribing, error, toggle, clearError };
}
