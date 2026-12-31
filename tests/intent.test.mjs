import test from 'node:test';
import assert from 'node:assert/strict';
import { intentCoach, detectSource } from '../src/lib/intent.ts';
import { deviceTranslate, devicePrompt } from '../src/lib/device.ts';

for (const [text, language, expected] of [
  ['Find painting jobs near Medford with no advertising budget.', 'en', 'verified requests'],
  ['Necesito dos clientes en Medford. No puedo pagar anuncios.', 'es', 'Distingue'],
  ['Je veux un message pour mon client', 'fr', 'Rédige'],
  ['اكتب لي رسالة قصيرة للعميل بدون ذكر السعر.', 'ar', 'اكتب رسالة'],
  ['明日の会議を断る丁寧なメールを書いてください。', 'ja', 'そのまま'],
]) test('input and guidance in ' + language, () => {
  assert.equal(detectSource(text),language);
  const result = intentCoach(text,language);
  assert.ok(result.betterAsk.includes(text));
  assert.ok(result.betterAsk.includes(expected));
});
for (const text of ["Translate 'Good morning' into Spanish. Return only the translation.", 'Return only JSON.', 'Devuelve solo el texto.', 'Réponds uniquement en JSON.', 'JSONのみ', 'النص فقط']) {
  test('preserve format: '+text,()=>assert.equal(intentCoach(text,detectSource(text) ?? 'en').betterAsk,text));
}
test('correction changes the audience',()=>{
  const p = intentCoach('Find five painters. Actually, I meant find five customers who need painting, not painters.', 'en');
  assert.match(p.betterAsk,/^Find five customers/);
  assert.doesNotMatch(p.betterAsk,/Find five painters/);
});
test('date correction',()=>assert.equal(intentCoach('Book Tuesday, wait, make that Thursday at 3.', 'en').betterAsk,'Book Thursday at 3.'));
test('flag uncertainty',()=>assert.equal(intentCoach('Draft my letter, I meant a text', 'en').category,'Check correction'));
test('website is ambiguous',()=>assert.match(intentCoach('I need a website','en').betterAsk,/clarify/));
test('retain negative constraints',()=>assert.match(intentCoach("Don't send anything. Draft an email.",'en').betterAsk,/Don't send/));
test('goal and confirmed detail',()=>assert.match(intentCoach('Necesito clientes','es','Medford','Plazo: mañana').betterAsk,/Medford.*mañana/s));
test('empty',()=>assert.equal(intentCoach('  ','en'),null));
test('no automatic device downloads', async t=>{
  for (const key of ['Translator','LanguageModel']) {
    globalThis[key]={availability: async()=> 'downloadable',create:()=>assert.fail('unexpected download')};
    t.after(()=>{delete globalThis[key]});
  }
  assert.equal(await deviceTranslate('x','en','es'),null);
  assert.equal(await devicePrompt({targetName:'English'},new AbortController().signal),null);
});
test('installed model adapter releases sessions',async t=>{
  let closed=0;
  for (const key of ['Translator','LanguageModel']) {
    globalThis[key]={availability:async()=> 'available',create:async()=>({prompt:async()=> 'Prompt',translate:async()=> 'Hola',destroy:()=>closed++})};
    t.after(()=>{delete globalThis[key]});
  }
  assert.equal(await deviceTranslate('hello','en','es'),'Hola');
  assert.equal(await devicePrompt({targetName:'English',text:'hello'},new AbortController().signal),'Prompt');
  assert.equal(closed,2);
});
