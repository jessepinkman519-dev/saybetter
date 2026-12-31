import { buildBetterAsk, type CoachResult, type Tone } from './coach.ts';

const packs = {
  en: ['Goal', 'Details', 'Give a specific answer. If a missing fact changes the result, ask one question first.', 'Audience', 'Deadline', 'Budget'],
  es: ['Objetivo', 'Detalles', 'Responde de forma concreta. Si falta un dato que cambiaría el resultado, haz una pregunta primero.', 'Destinatario', 'Plazo', 'Presupuesto'],
  fr: ['Objectif', 'Détails', 'Donne une réponse précise. Si une information manquante change le résultat, pose d’abord une question.', 'Public', 'Échéance', 'Budget'],
  ar: ['الهدف', 'التفاصيل', 'أجب بدقة. إذا كانت هناك معلومة ناقصة تؤثر في النتيجة، فاطرح سؤالًا واحدًا أولًا.', 'الجمهور', 'الموعد', 'الميزانية'],
  ja: ['目的', '詳細', '具体的に答えてください。結果を左右する情報が不足している場合は、先に一つ質問してください。', '対象者', '期限', '予算'],
};
export type Source = keyof typeof packs;
export const sources = Object.keys(packs) as Source[];
export function validSource(code: unknown): Source {
  return sources.find(s => s === code) ?? 'en';
}

export function detectSource(input: string): Source | null {
  if (/[ぁ-ヿ]/u.test(input)) return 'ja';
  if (/[\u0600-\u06ff]/u.test(input)) return 'ar';
  if (/^(?:i |please |find |write |translate |help me |book )/i.test(input.trim())) return 'en';
  if (/[¿¡ñ]|\b(necesito|quiero|ayuda|clientes|escribe|busca|dame|para|cómo|puedo|presupuesto|solo|traduce|hola)\b/iu.test(input)) return 'es';
  if (/\b(je|veux|besoin|pour|écris|bonjour|rédige|donne|seulement|sans|aide|trouve|traduis)\b/iu.test(input)) return 'fr';
  if (/\b(i|the|please|find|write|explain|need|return|translate|help|my|make|book)\b/i.test(input)) return 'en';
  return null;
}

// Only replace a clearly repeated task or an explicit day substitution.
// Preserve the source in the editor and flag less certain corrections for review.
function resolve(text: string) {
  return text
    .replace(/^(find|write|draft|list|show|busca|escribe|trouve)\s+(?:[0-9]+|five|two|three|one|four|cinco|dos|deux)\s+[\p{L}-]+[.,;!?]\s*(?:(?:actually|no|wait)[, ]+)?(?:i meant|i mean|quise decir|je voulais dire)\s+\1\s+/iu, '$1 ')
    .replace(/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+(?:wait,?\s+)?make that\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/gi,'$1');
}

const tones = {
  es: ['Tono', 'claro', 'cortés', 'amistoso', 'formal', 'persuasivo'],
  fr: ['Ton', 'clair', 'poli', 'amical', 'formel', 'persuasif'],
  ar: ['الأسلوب', 'واضح', 'مهذب', 'ودود', 'رسمي', 'مقنع'],
  ja: ['文体', '明快', '丁寧', '親しみやすい', 'フォーマル', '説得力のある'],
};

export function intentCoach(raw: string, source: Source, goal = '', details = '', tone: Tone = 'clear'): CoachResult | null {
  const original = raw.trim();
  if (!original) return null;
  const text = resolve(original);
  const [objective, facts, guide, audience, deadline, budget] = packs[source];
  const why = text === original ? [] : ['Applied your correction. Check the updated wording.'];
  const context = [text, goal.trim() && objective + ': ' + goal.trim(), details && facts + ': ' + details].filter(Boolean);
  function result(category: string, note: string, instruction = '', missingDetails: string[] = []): CoachResult {
    const parts = [...context];
    if (instruction) {
      parts.push(instruction);
      if (tone !== 'clear') {
        const words = source === 'en' ? null : tones[source];
        parts.push(words ? words[0] + ': ' + words[['','clear','polite','friendly','formal','persuasive'].indexOf(tone)] : 'Tone: ' + tone);
      }
    }
    return {category, betterAsk: parts.join('\n'), whyStronger: [...why, note], missingDetails, enhanced:false};
  }
  if (/\b(?:return|respond|output|reply|give me|print|show|devuelve|devuélveme|responde|réponds|renvoie)\s+(?:only|just|solo|solamente|uniquement|seulement)\b|\bonly (?:the |a )?(?:json|translation|code|answer)|\bjson only|sin explicaciones|sans explication|فقط|のみ|だけ|\bverbatim\b|\bdo not (?:rewrite|change)\b/i.test(text))
    return result('Exact format','Kept your output restriction without adding instructions.');
  if (/\b(?:i meant|i mean|make that|quise decir|je voulais dire)\b|actually,? (?:no|change)|أقصد|ではなく/i.test(text))
    return result('Check correction','Review the correction in the original before copying.');
  if (source !== 'en') {
    const message = /\b(?:mensaje|correo|message|courriel|mail)\b|رسالة|メール|メッセージ/iu.test(text);
    const lead = /\b(?:clientes|clients|prospects)\b|عملاء|顧客/iu.test(text);
    const mode = message ? 'Message' : lead ? 'Prospecting' : 'Request';
    const instructions = {
      es: ['Redacta un mensaje listo para enviar. No inventes datos.', 'Distingue solicitudes verificadas de posibles clientes. Incluye fuentes y el siguiente paso.'],
      fr: ['Rédige un message prêt à envoyer sans inventer de faits.', 'Distingue les demandes vérifiées des pistes. Indique les sources et la prochaine étape.'],
      ar: ['اكتب رسالة جاهزة للإرسال دون اختلاق معلومات.', 'ميّز بين الطلبات المؤكدة والعملاء المحتملين واذكر المصادر والخطوة التالية.'],
      ja: ['事実を付け加えず、そのまま送れる文面を作成してください。','確認済みの依頼と見込み客を区別し、情報源と次の行動を示してください。'],
    }[source];
    return result(mode, 'Kept your wording and added guidance in the selected language.',
      message ? instructions[0] : lead ? instructions[1] : guide,
      message ? [audience, deadline] : lead ? [deadline] : [audience]);
  }
  if (/^(?:i (?:need|want)|help me (?:create|build)|build|create|design)(?: me)? (?:a |an )?(?:new )?website\b/i.test(text))
    return result('Website','Clarifies what kind of website help you need.', /build|design|create/i.test(text) ? 'Outline the pages, content and next steps.' : 'First clarify whether I want to build a site, hire a designer or find an existing site.',[audience,budget]);
  if (/\b(?:painting jobs|painting work|customers who need painting|find (?:new )?(?:leads|clients|customers))\b/i.test(text))
    return result('Prospecting','Separates confirmed demand from potential contacts.', 'Separate verified requests from possible leads. Include sources, dates and the next contact step. Never invent openings.',[deadline]);
  if (/^translate\b/i.test(text) || text !== original || /\b(?:don't|do not|never|without)\b/i.test(text))
    return result('Request','Kept your wording to protect specific instructions.');
  const draft = buildBetterAsk(text, {goal, details, tone});
  if (!draft || draft.category === 'Everyday') return result('Request','Added a check for important missing facts.',guide);
  return draft;
}
