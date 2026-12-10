# A friend who listens

A private AI friend for women with a full mind: she talks or types what is on her mind and gets back a short reply that listens without fixing. It is an AI, not a person and not a therapist.

## Hypothesis

If a woman can talk or type for a minute and get a listening reply, at least 5 of 15 pilot women will come back on two separate days in week one.

## Privacy promise

- No account. No ads.
- Her entries stay on her own device. The server does not store what she says.
- Raw audio is never kept. It is sent once for transcription and then discarded.
- The server never logs what she says or types. Only errors are logged, without her words.
- The app says it is an AI on the first screen and never claims to be a therapist.
- API keys live only in Cloudflare secrets and a local `.dev.vars` file that is never committed.

See [PRIVACY_CHECKLIST.md](PRIVACY_CHECKLIST.md).

## Stack

- **Frontend:** React + Vite (plain CSS, no UI library)
- **Backend:** one Cloudflare Worker that serves the built app as static assets and handles `/api/*`
- **AI:** Groq for speech to text (Whisper large v3 turbo) and the chat reply
- **Cost:** free tiers only. If a free limit is hit, the app shows a friendly error. It never triggers billing.

## Run it locally

Requires Node 18 or newer. Wrangler is a project dev dependency, so no global install is needed.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create your local secrets file (it is gitignored) and put your Groq key in it:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
3. Build the app and start the Worker locally:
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
npm run deploy
```

The deployed URL is private to the product owner until the Phase 2 safety work is done. Do not share it.

## Project layout

```
design/            Approved static design screens (reference only)
src/               React app
worker/            Cloudflare Worker (API)
wrangler.jsonc     Worker + static assets config
```
