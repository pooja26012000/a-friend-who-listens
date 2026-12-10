# Decision log

One entry per meaningful decision or experiment. Newest at the bottom.

## Template

### YYYY-MM-DD: short title

- **What I tried:**
- **What happened:**
- **What I changed or dropped:**
- **Why:**

---

### 2026-12-09: Stack choice for the MVP

- **What I tried:** Picked a stack for Phase 0 and Phase 1: React with Vite for the frontend, one Cloudflare Worker for the backend (it also serves the built React app as static assets), and Groq for speech to text and the chat reply.
- **What happened:** Set up the repo with only five packages: react, react-dom, vite, @vitejs/plugin-react, and wrangler (as a local dev dependency, no global install). Local dev is `vite build` followed by `wrangler dev`, so local runs behave the same as the deployed Worker.
- **What I changed or dropped:** Dropped `@cloudflare/vite-plugin` (instant hot reload of Worker and app together) to keep dependencies minimal. The cost is rebuilding after frontend changes. Wrote the scaffold by hand instead of using `npm create vite`.
- **Why:** Everything has a usable free tier with no card needed. One Worker means one deploy and one URL with no CORS setup. Groq is fast enough for a reply that feels conversational, and its free plan includes Whisper for transcription. Keys stay server side in Cloudflare secrets, which matters because the repo is public from day one.
