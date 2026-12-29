export type Tone = 'clear' | 'polite' | 'friendly' | 'formal' | 'persuasive';

export type CoachResult = {
  category: string;
  betterAsk: string;
  missingDetails: string[];
  whyStronger: string[];
  enhanced: boolean;
};

export const TONES: { value: Tone; label: string }[] = [
  { value: 'clear', label: 'Clear' },
  { value: 'polite', label: 'Polite' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'formal', label: 'Formal' },
  { value: 'persuasive', label: 'Persuasive' },
];

type Hint = { label: string; re: RegExp };
type CategoryId = 'travel' | 'food' | 'work' | 'support' | 'tech' | 'business' | 'shopping' | 'learning' | 'health' | 'general';

type BuildContext = {
  req: string;
  goal: string;
  tone: Tone;
  question: boolean;
  finish: (text: string) => string;
  has: (re: RegExp) => boolean;
};

type CategoryDef = {
  id: CategoryId;
  label: string;
  keywords: RegExp[];
  missing: Hint[];
  build: (ctx: BuildContext) => string;
};

const DATE_RE =
  /\b(?:today|tomorrow|tonight|next|this|weekend|week|month|year|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}\/\d{1,2})\b/i;
const MONEY_RE =
  /\b(?:under|below|max|maximum|budget|cheap|cheapest|affordable|save|deal|usd|dollars?|euros?|pounds?|rupees?)\b|[$€£₹]|\d+(?:\.\d+)?\s*(?:k|dollars?|euros?|pounds?|rupees?|usd|eur|gbp)/i;
const DEADLINE_RE =
  /\b(?:by|today|tomorrow|tonight|this week|next week|weekend|deadline|asap|as soon as possible|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|within \d+ (?:days?|hours?))\b/i;

function cap(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function stripEnd(text: string): string {
  return text.trim().replace(/[.!?]+$/g, '').trim();
}

function lowerFirst(text: string): string {
  if (!text) return text;
  if (/^I\b/.test(text)) return text;
  if (/^[A-Z][a-z]/.test(text)) return text[0].toLowerCase() + text.slice(1);
  return text;
}

function closingFor(tone: Tone): string {
  switch (tone) {
    case 'polite':
      return ' Please keep it concise, and ask before assuming anything important.';
    case 'friendly':
      return ' Keep it warm, practical, and easy to read — thanks!';
    case 'formal':
      return ' Please use a formal, professional tone and keep the response concise.';
    case 'persuasive':
      return ' Make the strongest case for a yes, with clear reasons and one concrete next step.';
    default:
      return ' Keep the answer concise and easy to scan.';
  }
}

function normalizeGoal(raw: string): string {
  let g = cleanSpeech(raw);
  g = g.replace(/^(?:i|we)\s+(?:really\s+)?(?:want|need|would like|'d like)\s+to\s+/i, '');
  g = g.replace(/^(?:i|we)\s+(?:really\s+)?(?:want|need|would like|'d like)\s+/i, '');
  g = stripEnd(g);
  return lowerFirst(g);
}

export function cleanSpeech(raw: string): string {
  let s = raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n+\s*/g, ' ')
    .trim();
  if (!s) return '';

  const fixes: [RegExp, string][] = [
    [/\bgonna\b/gi, 'going to'],
    [/\bwanna\b/gi, 'want to'],
    [/\bgotta\b/gi, 'need to'],
    [/\bkinda\b/gi, 'kind of'],
    [/\blemme\b/gi, 'let me'],
    [/\bimma\b/gi, "I'm going to"],
    [/\bpls\b|\bplz\b/gi, 'please'],
    [/\bthx\b/gi, 'thanks'],
    [/\bidk\b/gi, "I don't know"],
    [/\bim\b/gi, "I'm"],
    [/\bive\b/gi, "I've"],
    [/\bdont\b/gi, "don't"],
    [/\bcant\b/gi, "can't"],
    [/\bwont\b/gi, "won't"],
    [/\bwhats\b/gi, "what's"],
    [/\bhows\b/gi, "how's"],
    [/\bthats\b/gi, "that's"],
    [/\blets\b/gi, "let's"],
    [/\bu\b/gi, 'you'],
  ];
  for (const [pattern, replacement] of fixes) s = s.replace(pattern, replacement);

  s = s.replace(/\b(?:um+|uh+|erm+|uhm+|hmm+|you know|basically|actually)\b[,]?/gi, ' ');
  s = s.replace(/(^|[\s,;])(?:so yeah|and stuff|or whatever)(?=[\s,;.!?]|$)/gi, '$1');
  s = s.replace(/\s+/g, ' ').replace(/\s+([,.;!?])/g, '$1').replace(/,\s*,+/g, ',').replace(/^[\s,;]+/, '').trim();

  let changed = true;
  while (changed) {
    changed = false;
    const next = s.replace(/^(?:so|and|well|okay|ok|like|hey|hi|hello|now)[,\s]+/i, '').trim();
    if (next !== s) {
      s = next;
      changed = true;
    }
  }

  s = s.replace(/\bi\b/g, 'I');
  s = s.replace(/\bi'(m|ve|d|ll)\b/gi, (_match, tail: string) => `I'${tail.toLowerCase()}`);
  s = s.replace(/\s+([,.;!?])/g, '$1');
  s = s.replace(/(^|[.!?]\s+)([a-z])/g, (_match, prefix: string, letter: string) => prefix + letter.toUpperCase());
  s = s.replace(/[.!?]+$/g, '').trim();
  s = s.replace(/^[,;\s]+/, '').replace(/\s{2,}/g, ' ').trim();
  return cap(s);
}

const CATEGORIES: Record<CategoryId, CategoryDef> = {
  travel: {
    id: 'travel',
    label: 'Travel',
    keywords: [
      /\bflights?\b/i,
      /\bfly(?:ing)?\b/i,
      /\bairfare\b|\bairlines?\b|\bairports?\b/i,
      /\bhotels?\b|\bhostels?\b|\bairbnb\b|\bresort\b/i,
      /\btrips?\b|\bvacation\b|\bholiday\b|\bgetaway\b/i,
      /\bitinerar(?:y|ies)\b|\bvisa\b|\blayovers?\b|\bdestinations?\b/i,
      /\btrains?\b|\brental car\b|\bcar rental\b|\btravel(?:ing|ling)?\b/i,
    ],
    missing: [
      { label: 'Dates', re: DATE_RE },
      { label: 'Departure city', re: /\b(?:from|departing|leaving|flying out of|out of)\s+\w+/i },
      { label: 'Budget', re: MONEY_RE },
      { label: 'Travelers', re: /\b(?:solo|alone|couple|family|kids?|children|friends?|people|travelers?|travellers?|adults?|group of \d+|\d+\s+(?:people|adults|kids|children|friends))\b/i },
    ],
    build: ({ req, goal, finish, tone }) =>
      [
        finish(req),
        goal ? `Desired outcome: ${goal}.` : '',
        'Compare three realistic options with total cost, timing, and key trade-offs.',
        `If anything important is missing, ask me before you start.${closingFor(tone)}`,
      ]
        .filter(Boolean)
        .join(' '),
  },
  food: {
    id: 'food',
    label: 'Food & dining',
    keywords: [
      /\brestaurants?\b|\brestaurant\b|\bcafes?\b|\bcafés?\b|\bcoffee shop\b/i,
      /\bmenu\b|\beat(?:ing)?\b|\bfood\b|\bdinner\b|\blunch\b|\bbreakfast\b|\bbrunch\b/i,
      /\btable for\b|\breservation\b|\breserve a table\b|\bbook a table\b/i,
      /\bpizza\b|\bsushi\b|\btakeout\b|\btakeaway\b|\bdelivery\b|\bdine in\b/i,
    ],
    missing: [
      { label: 'Date & time', re: DATE_RE },
      { label: 'Party size', re: /\b(?:table for|party of|for \d+|for two|for three|for four|for five|for six|solo|couple|family|kids?)\b/i },
      { label: 'Area', re: /\b(?:near|nearby|around|downtown|city cent(?:er|re)|neighbou?rhood|area|walking distance|postcode|zip code|minutes? away)\b/i },
      { label: 'Dietary needs', re: /\b(?:vegan|vegetarian|veggie|halal|kosher|gluten|dairy|nut|allerg(?:y|ies)|diet(?:ary)?|no pork|no meat|jain)\b/i },
    ],
    build: ({ req, goal, finish, tone }) => {
      const booking = /^(?:book|reserve)\b/i.test(req);
      return [
        finish(req),
        goal ? `Desired outcome: ${goal}.` : '',
        booking
          ? 'Ask for any missing details before you confirm. Then draft the shortest message or call script I can use, and suggest two backup times.'
          : 'Suggest three good options with price, distance, and one standout dish. Tell me what to book and when, then draft a short reservation message.',
        closingFor(tone).trim(),
      ]
        .filter(Boolean)
        .join(' ');
    },
  },
  work: {
    id: 'work',
    label: 'Message',
    keywords: [
      /\be-?mails?\b|\bmessages?\b|\bletters?\b|\bslack\b|\bmemo\b|\bnote to\b/i,
      /\bboss\b|\bmanager\b|\blandlord\b|\blandlady\b|\btenant\b|\bcolleagues?\b|\bcoworkers?\b|\bco-workers?\b/i,
      /\bmeetings?\b|\bpresentations?\b|\breports?\b|\bresume\b|\bcv\b|\bcover letter\b|\bproposal\b/i,
      /\bagenda\b|\bfollow[- ]up\b|\brecruiter\b|\binterview\b|\bresignation\b|\bapolog(?:y|ize|ise)\b|\bcomplaint?\b|\bcomplain\b/i,
      /\bhr\b|\bprofessor\b|\bteacher\b|\bday off\b|\btime off\b|\bsick leave\b|\bfriday off\b/i,
    ],
    missing: [
      { label: 'Recipient', re: /\b(?:boss|manager|landlord|landlady|tenant|client|team|colleague|coworker|co-worker|professor|teacher|hr|recruiter|neighbou?r|friend|supervisor|director)\b/i },
      { label: 'Deadline', re: DEADLINE_RE },
      { label: 'Key points', re: /\b(?:because|since|so that|so I can|about|regarding|reason|explain|mention|include|attach)\b/i },
      { label: 'Desired tone', re: /\b(?:polite|politely|firm|firmly|friendly|warm|formal|professionally|professional|casual|kind|assertive|respectful|serious|apologetic)\b/i },
    ],
    build: ({ req, goal, finish, tone }) =>
      [
        finish(req),
        goal ? `Desired outcome: ${goal}.` : '',
        'Keep the ask clear in the first two sentences, include only the details that matter, and give me one ready-to-send version. Note anything I should personalize.',
        closingFor(tone).trim(),
      ]
        .filter(Boolean)
        .join(' '),
  },
  support: {
    id: 'support',
    label: 'Support & billing',
    keywords: [
      /\brefunds?\b|\bcancel(?:lation)?\b|\bsubscriptions?\b|\bunsubscribe\b|\bdowngrade\b|\bupgrade\b/i,
      /\bcharged\b|\bovercharged\b|\bbilling\b|\binvoices?\b|\bpayment\b|\baccount\b|\bwarranty\b/i,
      /\bnot working\b|\bdoesn'?t work\b|\bbroken\b|\bdefective\b|\breturn\b|\breplace(?:ment)?\b/i,
      /\bcustomer service\b|\bcustomer support\b|\bscam\b|\bfraud\b|\bmissing order\b|\bdelivery\b|\bpackage\b/i,
    ],
    missing: [
      { label: 'What you want', re: /\b(?:refund|cancel|fix|replace|return|credit|discount|compensat\w*|escalat\w*|repair|unlock|reset|close|remove|stop|money back)\b/i },
      { label: 'Order or account details', re: /\b(?:order|account|invoice|subscription|plan|email|username|member|booking|reference|receipt|charge|charged|billed|payment|transaction)\b/i },
      { label: 'Deadline', re: DEADLINE_RE },
      { label: 'What you tried', re: /\b(?:tried|already|called|contacted|chatted|emailed|reset|reinstalled|restarted|updated|sent|asked|visited)\b/i },
    ],
    build: ({ req, goal, finish, tone }) =>
      [
        finish(req),
        goal ? `Desired outcome: ${goal}.` : '',
        'Write a calm, firm message I can send. Include the exact account or order details to add, the outcome to ask for, and a simple escalation plan if they say no. Do not invent policy or claim things I have not told you.',
        closingFor(tone).trim(),
      ]
        .filter(Boolean)
        .join(' '),
  },
  tech: {
    id: 'tech',
    label: 'Tech help',
    keywords: [
      /\bwi-?fi\b|\binternet\b|\brouter\b|\bprinter\b/i,
      /\blaptops?\b|\bdesktops?\b|\bcomputers?\b|\bpc\b|\bmacbook\b|\bwindows\b|\bmac\b/i,
      /\biphone\b|\bandroid\b|\bphone\b|\btablet\b|\bipad\b/i,
      /\bapps?\b|\bwebsites?\b|\bbrowsers?\b|\bchrome\b|\bsafari\b|\bsoftware\b/i,
      /\bcode\b|\bcoding\b|\bpython\b|\bjavascript\b|\bbug\b|\berror\b|\binstall\b|\bupdate\b/i,
      /\bcrash(?:ed|ing|es)?\b|\bslow\b|\bfrozen\b|\bfreez(?:e|es|ing)\b|\bbattery\b|\bcharger\b|\bscreen\b/i,
    ],
    missing: [
      { label: 'Device or app', re: /\b(?:phone|iphone|android|laptop|pc|mac|macbook|windows|chrome|safari|firefox|edge|app|website|router|wifi|wi-fi|printer|tablet|ipad|tv|console|outlook|gmail|excel|word|zoom|slack)\b/i },
      { label: 'Exact error', re: /\b(?:error|says|message|code|shows|popup|alert|warning|can't|cannot|won't|doesn't|fails?)\b/i },
      { label: 'When it started', re: /\b(?:yesterday|today|this morning|last night|since|after|started|used to|recently|lately)\b/i },
      { label: 'What you tried', re: /\b(?:tried|already|restarted|rebooted|reset|reinstalled|updated|unplugged|checked)\b/i },
    ],
    build: ({ req, goal, finish, tone }) =>
      [
        finish(req),
        goal ? `Desired outcome: ${goal}.` : '',
        'Walk me through troubleshooting from the simplest step to the most advanced. Ask for my device, app, exact error message, and what I already tried before suggesting a fix. After each step, tell me what result means it worked.',
        closingFor(tone).trim(),
      ]
        .filter(Boolean)
        .join(' '),
  },
  business: {
    id: 'business',
    label: 'Deal-making',
    keywords: [
      /\bnegotiat(?:e|ing|ion)\b|\bbargain\b|\bdiscount\b|\blower (?:the )?price\b|\bcheaper price\b/i,
      /\bdeal\b|\bquote\b|\bvendor\b|\bsupplier\b|\bfreelancer\b|\bcontract\b/i,
      /\bsell(?:ing)?\b|\bbuyer\b|\boffer\b|\bcommission\b|\bsalary\b|\braise\b|\bpromotion\b/i,
      /\brate\b|\bpricing\b|\bprice\b|\bclient\b|\bcustomer\b/i,
    ],
    missing: [
      { label: 'Target price', re: MONEY_RE },
      { label: 'Walk-away point', re: /\b(?:at most|at least|maximum|minimum|willing|walk away|no less|no more|not below|not above|target)\b/i },
      { label: 'Deadline', re: DEADLINE_RE },
      { label: 'What you can offer', re: /\b(?:offer|include|throw in|bundle|trade|exchange|pay|deposit|flexible|warranty|guarantee)\b/i },
    ],
    build: ({ req, goal, finish, tone }) =>
      [
        finish(req),
        goal ? `Desired outcome: ${goal}.` : '',
        'Give me a short plan with a target number, a walk-away point, and three talking points. Then write a polite, confident message I can send to open the conversation.',
        closingFor(tone).trim(),
      ]
        .filter(Boolean)
        .join(' '),
  },
  shopping: {
    id: 'shopping',
    label: 'Shopping',
    keywords: [
      /\bbuy(?:ing)?\b|\bpurchase\b|\bcheapest\b|\bcompare prices\b|\bshop(?:ping)?\b|\bstore\b/i,
      /\bheadphones?\b|\bearbuds?\b|\bshoes?\b|\bjacket\b|\bgift\b|\bpresent\b/i,
      /\bproduct\b|\bspecs\b|\breviews?\b|\bsize\b|\bmodel\b|\bunder \$?\d+/i,
    ],
    missing: [
      { label: 'Budget', re: MONEY_RE },
      { label: 'Must-have features', re: /\b(?:must[- ]have|needs?|requires?|important|features?|specs?|size|storage|ram|memory|battery|camera|waterproof|wireless|noise[- ]cancell?ing|capacity|screen)\b/i },
      { label: 'Use case', re: /\b(?:for (?:school|college|university|work|office|gaming|travel|photo|video|editing|commuting|home|kids|gift|running|everyday|coding)|use case|use it for)\b/i },
      { label: 'Deadline', re: /\b(?:by|today|tomorrow|this week|next week|asap|soon|before|need it)\b/i },
    ],
    build: ({ req, goal, finish, tone }) =>
      [
        finish(req),
        goal ? `Desired outcome: ${goal}.` : '',
        'Compare three strong options with price, key features, and trade-offs, then rank them for my use case. Flag hidden costs or extras I may need. Ask about must-have features if they would change your pick.',
        closingFor(tone).trim(),
      ]
        .filter(Boolean)
        .join(' '),
  },
  learning: {
    id: 'learning',
    label: 'Learning',
    keywords: [
      /\bexplain\b|\bteach\b|\blearn(?:ing)?\b|\bunderstand\b|\bstudy(?:ing)?\b/i,
      /\bmeaning of\b|\bdefine\b|\bdefinition\b|\bdifference between\b|\bhow (?:does|do|did) .+ work\b/i,
      /\bsummar(?:y|ize|ise)\b|\bhomework\b|\bassignment\b|\bexam\b|\bquiz\b|\bvocabulary\b|\bgrammar\b/i,
      /\bmath\b|\bscience\b|\bphysics\b|\bchemistry\b|\bbiology\b|\bcompound interest\b|\bconcept\b/i,
      /\bwhat is\b|\bwhat are\b|\bwhy (?:is|do|does|are)\b/i,
    ],
    missing: [
      { label: 'Your current level', re: /\b(?:beginner|new to|newbie|basics|advanced|intermediate|expert|never|from scratch|starting)\b/i },
      { label: 'Desired depth', re: /\b(?:brief|briefly|simple|simply|quick|quickly|deep|detailed|in depth|thorough|short|one sentence|basics)\b/i },
      { label: 'Example style', re: /\b(?:example|examples|analogy|story|real[- ]life|use case|visual|diagram|step by step)\b/i },
      { label: 'Practice or check', re: /\b(?:quiz|practice|practise|exercise|test|questions?|check|homework|assignment|exam)\b/i },
    ],
    build: ({ req, goal, finish, has, tone }) => {
      const languageLearning =
        /^(?:teach me|learn|help me (?:learn|speak|practice|practise)|practice|practise)\b/i.test(req) ||
        /\b(?:spanish|french|german|japanese|korean|mandarin|italian|portuguese|hindi|language|vocabulary|grammar|pronunciation|conversation)\b/i.test(req);
      const body = languageLearning
        ? 'Build a simple 10-minute lesson with five useful phrases, pronunciation hints, and one short practice exercise. Check my answers and correct mistakes gently.'
        : `Explain it in plain English with one concrete, real-life example and a simple analogy.${has(/\b(?:compare|difference|versus|vs\.?)\b/i) ? ' Use a small comparison table for the key differences.' : ''} Finish with a 3-sentence recap and one quick question to check that I understood.`;
      return [finish(req), goal ? `Desired outcome: ${goal}.` : '', body, closingFor(tone).trim()].filter(Boolean).join(' ');
    },
  },
  health: {
    id: 'health',
    label: 'Appointment',
    keywords: [
      /\bdoctors?\b|\bdentists?\b|\bdental\b|\bclinics?\b|\bhospitals?\b/i,
      /\bappointments?\b|\bcheck[- ]?up\b|\bconsultation\b|\bprescription\b|\bpharmacy\b/i,
      /\bsymptoms?\b|\bpain\b|\bsick\b|\bfever\b|\bcough\b|\bmedicine\b|\binjur(?:y|ies)\b/i,
      /\btherapy\b|\btherapist\b|\binsurance\b|\burgent care\b/i,
    ],
    missing: [
      { label: 'Date or time', re: DATE_RE },
      { label: 'Location', re: /\b(?:near|nearby|area|location|postcode|zip code|dr\.?\s)\b/i },
      { label: 'Insurance or budget', re: /\b(?:insurance|insured|medicare|medicaid|nhs|self[- ]pay|budget|afford|cost|price)\b|[$€£₹]/i },
      { label: 'Urgency', re: /\b(?:urgent|urgently|asap|as soon as possible|emergency|right away|today|tomorrow|soon|this week)\b/i },
    ],
    build: ({ req, goal, finish, tone }) =>
      [
        finish(req),
        goal ? `Desired outcome: ${goal}.` : '',
        'List the details I need to confirm, draft a short call script or booking message, and suggest two backup times. Tell me what information to have ready. Do not give medical advice; remind me to contact a professional for medical concerns.',
        closingFor(tone).trim(),
      ]
        .filter(Boolean)
        .join(' '),
  },
  general: {
    id: 'general',
    label: 'Everyday',
    keywords: [],
    missing: [
      { label: 'Audience', re: /\b(?:for (?:my|a|an|the|our)?\s*(?:team|boss|manager|client|customer|friend|kids?|children|family|students?|beginners?|experts?|landlord|colleagues?|audience)|audience|reader)\b/i },
      { label: 'Format', re: /\b(?:list|table|email|message|letter|script|plan|steps?|checklist|summary|outline|bullets?|paragraph|essay|poem|story|caption|speech)\b/i },
      { label: 'Length', re: /\b(?:short|brief|briefly|quick|one sentence|two sentences|detailed|long|pages?|words?|concise)\b/i },
      { label: 'Deadline', re: DEADLINE_RE },
    ],
    build: ({ req, goal, finish, tone }) => {
      const creative = /\b(?:poem|story|essay|speech|song|joke|caption|script|name|title|slogan|tagline|toast|wedding|party|gift)\b/i.test(req);
      const body = creative
        ? 'Make it original and specific to the details I gave. Give me one strong version, then two quicker alternatives I can choose from. Ask for any missing details that would change the style or length.'
        : 'Give me a practical, specific answer. Start with the best next step, then the key options or steps with short trade-offs. If missing details would change your answer, ask me up to three questions first.';
      return [finish(req), goal ? `Desired outcome: ${goal}.` : '', body, closingFor(tone).trim()].filter(Boolean).join(' ');
    },
  },
};

const CATEGORY_ORDER: CategoryId[] = ['travel', 'food', 'work', 'support', 'tech', 'business', 'shopping', 'learning', 'health', 'general'];

type RequestForm = { text: string; desire: 'to' | 'obj' | 'none'; question: boolean };

function toRequest(clean: string): RequestForm {
  const question = /^(?:what|when|where|who|whom|whose|which|why|how|do|does|did|can|could|would|should|is|are|am|will|have|has)\b/i.test(clean);
  let s = stripEnd(clean);
  s = s.replace(/^(?:(?:okay|ok|so|well|hey|hi|hello|please)[,\s]+)+/i, '');
  s = s.replace(/^(?:please\s+)?(?:can|could|would|will)\s+you\s+(?:please\s+)?/i, '');
  s = s.replace(/^(?:(?:i|we)\s+)?need\s+help\s+(?:to|with)\s+/i, '');

  let desire: RequestForm['desire'] = 'none';
  const helpMatch = s.match(/^help me\s+(?:to\s+|with\s+)?(.+)/i);
  if (helpMatch) {
    s = helpMatch[1];
    desire = 'to';
  }

  if (desire === 'none') {
    const toMatch = s.match(/^(?:i|we)\s+(?:really\s+|just\s+)?(?:want|need|would like|'d like|am hoping|'m hoping|am trying|'m trying)\s+to\s+(.+)/i);
    const objMatch = s.match(/^(?:i|we)\s+(?:really\s+|just\s+)?(?:want|need|would like|'d like|am looking for|'m looking for)\s+(.+)/i);
    if (toMatch) {
      s = toMatch[1];
      desire = 'to';
    } else if (objMatch) {
      s = objMatch[1];
      desire = 'obj';
    }
  }

  s = s.replace(
    /^to\s+(?=(?:write|draft|compose|reply|respond|email|message|send|find|book|reserve|plan|order|explain|understand|learn|fix|cancel|get|ask|tell|convince|remind|complain|request|follow up|check in|decline|quit|resign|buy|purchase|compare|negotiate|sell|schedule|call|contact|solve|troubleshoot|help)\b)/i,
    '',
  );

  return { text: s.trim(), desire, question };
}

function shapeRequest(categoryId: CategoryId, form: RequestForm): string {
  let s = form.text;
  const { desire, question } = form;

  switch (categoryId) {
    case 'travel': {
      if (desire !== 'none') {
        if (/^(?:go|travel|fly|move)\s+to\s+/i.test(s)) s = s.replace(/^(?:go|travel|fly|move)\s+to\s+/i, 'plan a trip to ');
        else if (/^stay\s+(?:in|at)\s+/i.test(s)) s = s.replace(/^stay\s+/i, 'plan a stay ');
        else if (/^(?:visit|see|explore)\s+/i.test(s)) s = `plan a trip to ${s.replace(/^(?:visit|see|explore)\s+/i, '')}`;
        else if (desire === 'obj') {
          if (/^(?:a|an|the|some|any)\b/i.test(s)) {
            s = (/\b(?:trip|vacation|holiday|itinerary|getaway|weekend away)\b/i.test(s) ? 'plan ' : 'find ') + s;
          } else {
            s = `find ${s}`;
          }
        }
      }
      if (/^go\s+to\s+/i.test(s)) s = s.replace(/^go\s+to\s+/i, 'plan a trip to ');
      if (!/^(?:find|book|plan|reserve|rent|visit|fly|travel|stay|compare|search|suggest|recommend|give|show|list|create|make|where|what|when|how|which|should|can|could|is|are)\b/i.test(s)) {
        s = `plan ${s}`;
      }
      break;
    }
    case 'food': {
      if (/^eat\b/i.test(s)) s = `find a place to ${s}`;
      if (desire === 'obj') {
        if (/\b(?:table|reservation|seat|spot|booth)\b/i.test(s)) s = `book ${s}`;
        else s = `find ${s}`;
      } else if (desire === 'to') {
        if (/^(?:book|reserve|find|order|suggest|recommend|pick|choose|plan)\b/i.test(s)) {
          // already actionable
        } else if (/^(?:get|grab)\b/i.test(s)) {
          s = s.replace(/^(?:get|grab)\b/i, 'find');
        } else if (/^go\s+to\s+/i.test(s)) {
          s = `find a place for ${s.replace(/^go\s+to\s+/i, '')}`;
        } else {
          s = `find a place to ${s}`;
        }
      }
      if (!/^(?:find|book|reserve|order|suggest|recommend|compare|search|show|give|list|plan|choose|pick|where|what|which|is|are|can|could|should)\b/i.test(s)) {
        s = `find ${s}`;
      }
      break;
    }
    case 'work': {
      const writing = /^(?:write|draft|compose|reply|respond|email|e-mail|message|text|send|type|put together)\b/i;
      const asks = /^(?:ask|tell|convince|persuade|remind|apologize|apologise|complain|request|follow up|check in|decline|say no|quit|resign|warn|invite|thank|update|inform|explain|report)\b/i;
      if (desire === 'obj') {
        if (/\b(?:email|e-mail|message|letter|note|text|reply|response|memo|slack)\b/i.test(s)) s = `write ${s}`;
        else s = `write a message about ${s}`;
      } else if (asks.test(s) && !writing.test(s)) {
        s = `write a short message to ${s}`;
      } else if (!writing.test(s)) {
        s = `write a message about this: ${lowerFirst(s)}`;
      }
      break;
    }
    case 'support': {
      const action = /^(?:get|fix|cancel|refund|replace|dispute|return|remove|stop|ask|request|contact|call|write|email|message|arrange|schedule|set up|sort out|resolve|complain|report|escalate|unlock|reset|close|delete)\b/i;
      const statement = /^(?:my|our|the|this|it|they|he|she)\b/i.test(s) || /\b(?:isn't|is not|aren't|are not|won't|will not|doesn't|does not|didn't|did not|keeps?|stopped|charged|cancelled|canceled|broken|failed|locked)\b/i.test(s);
      if (desire === 'obj') {
        s = `get ${s}`;
      } else if (!action.test(s) && statement) {
        s = `resolve this issue: ${lowerFirst(s)}`;
      }
      if (!action.test(s)) {
        s = /^(?:a|an|the|my|our|some)\b/i.test(s) ? `get ${s}` : `get help with ${s}`;
      }
      break;
    }
    case 'tech': {
      const startsFine = /^(?:fix|troubleshoot|solve|repair|resolve|reset|restart|reinstall|update|install|set up|connect|unlock|speed up|clean up|remove|recover|restore|transfer|back up|backup|debug|check|change|delete|find|get|why|how|what|my|our|the|this|it|both|all)\b/i.test(s) || question;
      if (desire === 'obj') {
        s = /^(?:a|an|the|some)\b/i.test(s) ? `recommend ${s}` : `help me with ${s}`;
      } else if (desire === 'to') {
        if (!startsFine) s = `fix this problem: ${s}`;
      } else if (!startsFine) {
        s = `fix this problem: ${lowerFirst(s)}`;
      }
      break;
    }
    case 'business': {
      if (desire === 'obj') {
        s = `get ${s}`;
      } else if (desire === 'to') {
        if (!/^(?:ask|tell|convince|persuade|get|make|pay|lower|reduce|sell|buy|trade|swap|offer|charge|earn|save|win|negotiate|compare|draft|write|plan|find|how|what|should|can|could|is|are)\b/i.test(s)) {
          s = `negotiate ${s}`;
        }
      }
      if (!/^(?:negotiate|get|sell|buy|lower|reduce|offer|compare|ask|draft|write|plan|find|how|what|should|can|could|is|are|make|earn|save|win)\b/i.test(s)) {
        s = `negotiate ${s}`;
      }
      break;
    }
    case 'shopping': {
      if (desire === 'obj') {
        s = `find ${s}`;
      } else if (desire === 'to') {
        if (/^(?:buy|purchase)\b/i.test(s)) s = s.replace(/^(?:buy|purchase)\b/i, 'find the best option to buy');
        else if (!/^(?:find|compare|choose|pick|order|search|get)\b/i.test(s)) s = `find ${s}`;
      }
      if (!/^(?:find|compare|search|suggest|recommend|show|give|list|pick|choose|where|what|which|should|can|could|is|are|help)\b/i.test(s)) {
        s = `find ${s}`;
      }
      break;
    }
    case 'learning': {
      const explanation = /^(?:(?:a|an|the)\s+)?(?:(?:simple|clear|quick|brief|detailed|easy)\s+)?explanation\b/i.test(s);
      if (explanation) {
        s = `explain ${s.replace(/^(?:(?:a|an|the)\s+)?(?:(?:simple|clear|quick|brief|detailed|easy)\s+)?explanation\s*(?:of|for|about)?\s*/i, '')}`;
      } else if (desire === 'obj') {
        s = `explain ${s.replace(/^(?:a|an|the|some)\s+/i, '')}`;
      } else if (desire === 'to') {
        if (/^understanding\b/i.test(s)) s = `help me understand ${s.replace(/^understanding\s+/i, '')}`;
        else if (/^learning\b/i.test(s)) s = `help me learn ${s.replace(/^learning\s+/i, '')}`;
        else if (/^know\s+(how|why|what|when|where|if)\b/i.test(s)) s = s.replace(/^know\s+/i, 'explain ');
        else if (/^(?:understand|figure out)\b/i.test(s)) s = `help me ${s}`;
        else if (!/^(?:learn|study|teach|practice|practise|master|improve|get better|explain|how|what|why|when|where|which|compare|summarize|summarise|define|read|watch|review)\b/i.test(s)) {
          s = `explain ${s}`;
        }
      }
      break;
    }
    case 'health': {
      if (desire === 'obj') {
        s = /\b(?:appointment|checkup|check-up|visit|consultation)\b/i.test(s) ? `book ${s}` : `find ${s}`;
      } else if (desire === 'to') {
        if (/^(?:see|visit)\b/i.test(s)) s = `book an appointment to ${s}`;
        else if (/^(?:get|make)\b/i.test(s)) s = s.replace(/^(?:get|make)\b/i, 'book');
        else if (!/^(?:book|schedule|find|call|reschedule|cancel|ask|check|talk|speak)\b/i.test(s)) s = `talk to a professional about ${s}`;
      }
      if (!/^(?:book|schedule|find|call|reschedule|cancel|ask|check|see|what|when|where|which|should|can|could|how|is|are|help|list|draft)\b/i.test(s)) {
        s = `book ${s}`;
      }
      break;
    }
    default: {
      if (desire === 'obj') {
        if (/^(?:a|an|the|some)?\s*(?:name|title|idea|suggestion|recommendation|example|plan|list|summary)\b/i.test(s)) s = `suggest ${s}`;
        else if (/^(?:a|an|the|some)\s+(?:poem|story|essay|letter|email|message|caption|speech|joke|song|recipe|workout|routine|budget|schedule)\b/i.test(s)) s = `write ${s}`;
        else s = `help me with ${s}`;
      } else if (desire === 'to') {
        if (/^choose\b/i.test(s)) s = s.replace(/^choose\b/i, 'suggest');
        else if (!/^(?:make|create|build|start|plan|organize|organise|prepare|design|learn|improve|change|pick|find|write|draft|fix|get|set up|help|how|what|why|when|where|which|should|can|could)\b/i.test(s)) {
          s = `help me ${s}`;
        }
      }
      break;
    }
  }

  return stripEnd(s);
}

function detectCategory(text: string): CategoryDef {
  let best: CategoryDef = CATEGORIES.general;
  let bestScore = 0;
  for (const id of CATEGORY_ORDER) {
    const def = CATEGORIES[id];
    if (def.id === 'general') continue;
    let score = 0;
    for (const keyword of def.keywords) {
      if (keyword.test(text)) score += 1;
    }
    if (score > bestScore) {
      best = def;
      bestScore = score;
    }
  }
  return bestScore === 0 ? CATEGORIES.general : best;
}

export function buildBetterAsk(
  raw: string,
  options: { goal?: string; tone?: Tone; details?: string } = {},
): CoachResult | null {
  const cleaned = cleanSpeech(raw);
  if (!cleaned) return null;

  const tone = options.tone ?? 'clear';
  const goal = normalizeGoal(options.goal ?? '');
  const details = stripEnd(options.details ?? '');
  const category = detectCategory(cleaned);
  const form = toRequest(cleaned);
  const request = shapeRequest(category.id, form);

  // Confirmed details belong with the desired outcome. Missing-detail checks see them too.
  const goalWithDetails = [goal, details ? `include these details: ${details}` : ''].filter(Boolean).join('; ');
  const contextText = `${cleaned} ${goal} ${details}`;
  const has = (re: RegExp) => re.test(contextText);
  const finish = (text: string) => `${cap(stripEnd(text))}${form.question ? '?' : '.'}`;

  const betterAsk = category.build({ req: request, goal: goalWithDetails, tone, question: form.question, finish, has });

  let missing = category.missing.filter((hint) => !hint.re.test(contextText)).map((hint) => hint.label);
  if (missing.length === 0) missing = ['Any deal-breakers', 'Your top priority'];
  missing = missing.slice(0, 4);

  const whyStronger: string[] = [];
  if (/\b(?:um+|uh+|erm+|uhm+|hmm+|you know|basically|actually)\b/i.test(raw)) {
    whyStronger.push('Removes filler words');
  }
  whyStronger.push('Puts the goal up front');
  whyStronger.push(details || goal ? 'Adds your outcome and details' : 'Adds structure and a clear ask');
  whyStronger.push(tone === 'clear' ? 'Checks for missing details' : `Uses a ${tone} tone and checks for gaps`);
  if (details) whyStronger.push('Uses the details you confirmed');

  return {
    category: category.label,
    betterAsk,
    missingDetails: missing,
    whyStronger: whyStronger.slice(0, 4),
    enhanced: false,
  };
}
