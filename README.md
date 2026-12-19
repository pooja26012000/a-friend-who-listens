# A friend who listens

A private AI friend for women with a full mind: she talks or types what is on her mind and gets back a short reply that listens without fixing. It is an AI, not a person and not a therapist.

## Hypothesis

If a woman can talk or type for a minute and get a listening reply, at least 5 of 15 pilot women will come back on two separate days in week one.

## Privacy promise

- No account. Access is by invite code only. No ads.
- Her entries are saved only on her own phone (IndexedDB in her browser or Home Screen app). The server does not store what she says. Settings > Delete everything removes them.
- Raw audio is never kept. It is sent once for transcription and then discarded.
- The server never logs what she says or types. Only errors are logged, without her words.
- The app says it is an AI on the first screen and never claims to be a therapist.
- If she says something that suggests she may be in danger, the app shows fixed crisis-line information instead of an AI reply.
- If the safety check can't run, no reply is shown. Her entry is kept on her phone with a Try again button.
- Optional check ins are off by default. The server sends an empty notification at the time she picks, and her phone writes the words.
- Optional mood from voice is off by default. Her phone measures how she sounds and sends only comparisons with her own normal. Only moods she confirms are saved, on her phone.
- API keys live only in Cloudflare secrets and a local `.dev.vars` file that is never committed.

See [PRIVACY_CHECKLIST.md](PRIVACY_CHECKLIST.md).

## Stack

- **Frontend:** React + Vite (plain CSS, no UI library)
- **Backend:** one Cloudflare Worker that serves the built app as static assets and handles `/api/*`
- **AI:** Groq for speech to text (Whisper large v3, with the turbo model as backup) and the chat reply
- **Cost:** free tiers only. If a free limit is hit, the app shows a friendly error. It never triggers billing.

## Run it locally

Requires Node 18 or newer. Wrangler is a project dev dependency, so no global install is needed.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create your local secrets file (it is gitignored) and put your Groq key and at least one invite code in it:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
3. Create the local counts table (once):
   ```bash
   npx wrangler d1 migrations apply DB --local
   ```
4. Build the app and start the Worker locally:
   ```bash
   npm run dev
   ```
   Open http://localhost:8787. After changing frontend code, stop it and run `npm run dev` again.

## Deploy

```bash
npx wrangler login
```
```bash
npx wrangler secret put GROQ_API_KEY
```
```bash
npx wrangler secret put INVITE_CODES
```
```bash
node scripts/make-push-keys.mjs https://the-app-address
```
Then save `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` from `.dev.vars` the same way, with `npx wrangler secret put`. Never change them once people have turned on check ins: new keys cancel every phone.
```bash
npx wrangler d1 migrations apply DB --remote
```
```bash
npm run deploy
```

To add pilot codes later, run `npx wrangler secret put INVITE_CODES` again with every code, comma separated (the new value replaces the old one).

## Safety tests

```bash
npm run test:crisis
```
Runs every phrase in `tests/crisis_phrases.txt` through both crisis layers. Any missed trigger fails.

```bash
npm run test:replies -- --label v1
```
Runs the 20 cases in `tests/reply_cases.json` (and your own in `tests/private/my_cases.txt`, if present) through the real reply prompt and writes `tests/private/reply_results.md` for review. `tests/private/` is never committed. It refuses to overwrite an existing label unless you add `--force`.

```bash
npm run test:sort
```
Runs the reply cases, and `tests/sort_extra_cases.json` through the sort and writes `tests/private/sort_results.md`. It makes one Groq request per case, from the same free daily allowance as the live app (100 requests a day per model on 2026-12-17), so don't run it just before you need the app. Add `-- --mine` to run only your own cases in `tests/private/my_cases.txt` and write `my_sort_results.md`, `-- --mood` to also ask for the mood guesses, or `-- --mood --ids m1,m3` for just some cases.

```bash
npm run test:worker
```
Runs the real Worker against a fake Groq: no unchecked reply is ever sent, refunds, the global cap, and no words in logs. No network calls.

```bash
npm run test:checkins
npm run test:followups
```
Check in rules on the server (real Worker and SQL, fake push service) and the wording on the phone. No network calls.

```bash
npm run test:hindi
```
Hindi: the crisis phrase list, key points, reply language and the backup speech model. No network calls. `npm run test:crisis -- --hindi` runs only the Hindi script crisis phrases through both layers.

```bash
npm run test:mood
```
Mood from voice: measuring, comparing, when a mood may be asked for, and the counts. No network calls.

```bash
npm run test:lookback
```
Checks every number on the share page against `tests/lookback_entries.json`. No network calls.

```bash
npm run test:silence
```
Checks the silence and phantom-word rules in `tests/silence_cases.json`. No network calls.

The deployed URL is private to the product owner until the Phase 2 safety work is done. Do not share it.

## Project layout

```
design/            Approved static design screens (reference only)
src/               React app (src/db.js: entries on her phone; src/receipts.js: receipts from saved history; src/lookback.js: the share page;
                   src/checkins.js: what a check in says; src/sw.js: service worker, built by vite.sw.config.js)
public/            Web app manifest and icons for the Home Screen
shared/            crisis.js: Layer A crisis phrase check. themes.js and moods.js: the fixed lists. Used by the app and the Worker
worker/            Cloudflare Worker (API)
worker/prompts/    Editable prompts: listening.txt, crisis_check.txt, sort.txt, sort_mood.txt
migrations/        D1 tables for daily counts, check ins and mood counts
scripts/           Crisis and reply test scripts
tests/             Crisis phrases and reply test cases (tests/private is gitignored)
wrangler.jsonc     Worker, static assets and D1 config
```
