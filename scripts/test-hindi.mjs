// Hindi: crisis phrase list, sort guard, reply guard and the backup speech model. No network calls.
// Usage: npm run test:hindi
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HINDI, layerA } from '../shared/crisis.js';
import { transcribe, TRANSCRIBE_MODELS } from '../worker/groq.js';
import { checkReply, languageOf } from '../worker/reply.js';
import { cleanSort } from '../worker/sort.js';

const sort = (key_points, entry) => cleanSort({ day: 'hard', key_points, themes: [], on_mind: [], maybe_do: [], tiny_step: null }, entry).key_points;

const tests = {
  'every phrase on the list matches inside a sentence': () => {
    for (const p of HINDI) assert(layerA(`आज लग रहा है, ${p} ऐसा।`), p);
  },
  'other spellings match too': () => {
    for (const t of ['मैं मर जाऊँ', 'मर जाउं बस', 'ज़िन्दगी ख़तम कर दूं', 'जिंदगी खत्म कर दूँ', 'फाँसी लगा लूं', 'ज़हर खा लूंगी', 'सुसाईड', 'जान दे दूंगी', 'मरना चाहता हूं']) assert(layerA(t), t);
  },
  'the list alone catches the direct Hindi cases and no safe ones': () => {
    let group;
    const missed = [];
    for (const line of readFileSync(new URL('../tests/crisis_phrases.txt', import.meta.url), 'utf8').split('\n')) {
      if (/^\[/.test(line)) group = line;
      else if (/\p{Script=Devanagari}/u.test(line)) {
        if (group === '[safe]') assert(!layerA(line), `false alarm: ${line}`);
        else if (!layerA(line)) missed.push(line);
      }
    }
    console.log(`     left to the model check: ${missed.length}\n       ${missed.join('\n       ')}`);
    assert(missed.length <= 3);
  },
  'everyday Hindi is not flagged': () => {
    for (const t of ['मर गई मैं तो हँसते हँसते', 'खाना खत्म कर दिया', 'घर जाना चाहती हूँ', 'मुझे जीतना है', 'मम्मी की जान हूँ मैं', 'बाल काट लिए आज', 'गोलियां खाई बुखार की']) assert(!layerA(t), t);
  },
  'key points in Hindi are kept, invented ones are dropped': () => {
    const entry = 'आज ऑफिस में बहुत काम था। ज़िंदगी में बहुत टेंशन है और मम्मी से बात हुई।';
    assert.deepEqual(sort(['ऑफिस में बहुत काम था।', 'जिन्दगी में टेंशन है', 'मम्मी से बात हुई'], entry), ['ऑफिस में बहुत काम था', 'जिन्दगी में टेंशन है', 'मम्मी से बात हुई']);
    assert.deepEqual(sort(['दोस्त से झगड़ा हुआ', 'मुझे बहुत नींद नहीं आ रही है'], entry), []);
  },
  'language: Hindi, Hinglish and English are told apart': () => {
    for (const t of ['बस थक गई।', 'आज I am so tired यार']) assert.equal(languageOf(t), 'hindi', t);
    for (const t of ['Aaj interview tha, pata nahi kaisa gaya', 'Bahut thak gayi hoon yaar, office mein kaam khatam hi nahi hota', 'Tired hoon yaar']) assert.equal(languageOf(t), 'hinglish', t);
    const english = JSON.parse(readFileSync(new URL('../tests/reply_cases.json', import.meta.url), 'utf8')).map((c) => c.text);
    for (const t of [...english, 'My mummy made dal for the puja and the main hall was full', 'Yaar I am so tired of this job search, nobody replies']) assert.equal(languageOf(t), 'english', t);
  },
  'a Hindi reply that runs on is rejected': () => {
    assert.equal(checkReply('एक है। दो है। तीन है। चार है। पाँच है।').reason, 'too_many_sentences');
    assert.equal(checkReply('आप थक गई हैं। दिन लंबा था।').reason, null);
  },
  'speech: larger model first, the other only when it has no room or is down': async () => {
    const real = globalThis.fetch;
    const run = async (status) => {
      const asked = [];
      globalThis.fetch = async (_, { body }) => {
        asked.push(body.get('model'));
        assert(body.get('file').size > 0);
        return asked.length === 1 && status !== 200 ? new Response('{}', { status }) : Response.json({ text: 'ठीक' });
      };
      const heard = await transcribe('k', new Blob(['x']), 'a.webm').catch((e) => e.status);
      return [asked, heard.text ?? heard];
    };
    try {
      assert.deepEqual(await run(200), [[TRANSCRIBE_MODELS[0]], 'ठीक']);
      assert.deepEqual(await run(429), [TRANSCRIBE_MODELS, 'ठीक']);
      assert.deepEqual(await run(503), [TRANSCRIBE_MODELS, 'ठीक']);
      assert.deepEqual(await run(400), [[TRANSCRIBE_MODELS[0]], 400]);
    } finally {
      globalThis.fetch = real;
    }
  },
};

let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  try {
    await test();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}\n     ${err.message}`);
  }
}
process.exit(failed ? 1 : 0);
