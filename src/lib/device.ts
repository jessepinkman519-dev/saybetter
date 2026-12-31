// Use installed models only. Never trigger a model download from background typing.
type DeviceSession = { destroy(): void };
type Engine<T> = {
  availability(options: object): Promise<string>;
  create(options: object): Promise<T & DeviceSession>;
};
type Device = {
  LanguageModel?: Engine<{prompt(text: string, options: {signal: AbortSignal}): Promise<string>}>;
  Translator?: Engine<{translate(text: string, options: {signal?: AbortSignal}): Promise<string>}>;
};

// Some embedded browsers expose the API but never settle the availability check.
async function installed(check: Promise<string>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([check, new Promise<string>(resolve => {
      timer = setTimeout(() => resolve('timeout'), 700);
    })]) === 'available';
  } finally { clearTimeout(timer); }
}

export async function deviceTranslate(text: string, sourceLanguage: string, targetLanguage: string, signal?: AbortSignal) {
  const api = (globalThis as Device).Translator;
  const options = {sourceLanguage, targetLanguage};
  if (!api || !(await installed(api.availability(options)))) return null;
  const session = await api.create({...options, signal});
  try {
    return (await session.translate(text, {signal})).trim();
  } finally { session.destroy(); }
}

export async function devicePrompt(input: {text:string; goal:string; details:string; tone:string; targetName:string}, signal: AbortSignal) {
  const api = (globalThis as Device).LanguageModel;
  const code = ({English:'en', Spanish:'es', Japanese:'ja'} as Record<string,string>)[input.targetName];
  if (!api || !code) return null;
  const options = {
    expectedInputs:[{type:'text', languages:[...new Set(['en',code])]}],
    expectedOutputs:[{type:'text', languages:[code]}],
  };
  if (!(await installed(api.availability(options)))) return null;
  const session = await api.create({...options, signal, initialPrompts:[{role:'system',content:
    'Rewrite the request as a clear AI prompt in ' + input.targetName + '. Never answer it. Preserve names, numbers, constraints, negations and exact output requirements. No invented facts or extra tasks. Output only the rewritten prompt.'}]});
  try {
    const {text, goal, details, tone} = input;
    const output = (await session.prompt(JSON.stringify({text, goal, details, tone}), {signal})).trim();
    return output.length > 1 && output.length <= 2000 ? output : null;
  } finally { session.destroy(); }
}
