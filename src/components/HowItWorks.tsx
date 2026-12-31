import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

type Props = {
  open: boolean;
  aiEnabled: boolean;
  transcriptionEnabled: boolean;
  imageReadingEnabled: boolean;
  onClose: () => void;
};

const STEPS = [
  {
    number: '01',
    title: 'Speak, type, or paste it your way',
    body: 'Select your spoken language first. Automatic text detection is an estimate you can override. Live captions follow you. You can also type, paste text, or drop in a screenshot when AI reading is on.',
  },
  {
    number: '02',
    title: 'Read it, hear it, or show it',
    body: 'Turn on Translate too and pick a target language. Your words appear in that language as you pause. Use Face to face to show the ask in large text and translate the other person’s reply back into your input language.',
  },
  {
    number: '03',
    title: 'Use the better ask',
    body: 'The coach puts your goal first, adds useful structure, and flags details that are missing. Tap a missing-detail chip to answer it right away. Check “Why this ask is stronger,” then rate the result to help improve it.',
  },
];

export function HowItWorks({ open, aiEnabled, transcriptionEnabled, imageReadingEnabled, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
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
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="how-modal" role="dialog" aria-modal="true" aria-labelledby="how-title">
        <div className="how-head">
          <div>
            <span className="eyebrow">How SayBetter works</span>
            <h2 id="how-title">From rough words to the right ask.</h2>
          </div>
          <button ref={closeRef} type="button" className="icon-btn how-close" onClick={onClose} aria-label="Close how it works">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="how-steps">
          {STEPS.map((step) => (
            <div className="how-step" key={step.number}>
              <span className="how-step-num" aria-hidden="true">
                {step.number}
              </span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="how-notes">
          <h3>Good to know</h3>
          <ul>
            <li>
              Prompt coaching is{' '}
              {aiEnabled
                ? 'AI-enhanced with Baseten, with a built-in fallback'
                : 'powered by local rules'}
              .
            </li>
            <li>
              Live captions use your browser’s speech tool. Chrome and Edge work best.{' '}
              {transcriptionEnabled
                ? '“Record” sends a short clip to Baseten to turn it into text.'
                : 'Typed input always works.'}
            </li>
            <li>
              {imageReadingEnabled
                ? 'Screenshots you paste or upload are sent to Baseten to read the text. They are not saved by SayBetter.'
                : 'Screenshot reading is currently unavailable.'}
            </li>
            <li>When translation is enabled, the original and prompt may go to external translation services. Repeated text is cached, and daily limits may apply.</li>
            <li>Feedback saves only your vote, optional note, target language, category and coach type. It does not save your message.</li>
            <li>Recent asks, tone, and language choices stay in this browser. Review the draft for accuracy and check anything important before you send it.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
