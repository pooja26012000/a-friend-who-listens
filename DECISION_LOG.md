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

---

### 2026-12-10: Phase 1, thinnest working slice

- **What I tried:** Built the Talk and Reply screens from the approved design, press-and-hold voice recording with MediaRecorder, and one Worker endpoint (`POST /api/entry`) that takes audio or text, transcribes audio with Groq `whisper-large-v3-turbo`, and returns a listening reply from a Groq chat model. Deployed to a private workers.dev URL.
- **What happened:**
  - Typed and voice entries work end to end locally and on the live URL. Replies come back in about 0.5 s for text and about 1 s for voice.
  - The Worker accepted both audio formats: `audio/webm` recorded by Chrome's MediaRecorder, and `audio/mp4` (the iPhone Safari format, tested both from Chrome's MediaRecorder and a macOS AAC file). Transcripts were word for word.
  - Limits (4000 characters, 3 minutes, 10 MB) return kind messages. A bad key or Groq failure returns "I need a short break. Try again in a little while." with no retry.
  - Real microphone tests on the live URL passed in Mac Chrome (19 s), iPhone Safari (31 s) and Android Chrome (32 s), with accurate transcripts and on-prompt replies.
  - On Android the first try showed the "microphone is off" message because Android had not given Chrome itself microphone access (Settings > Apps > Chrome > Permissions). After allowing it there, recording worked. Changed the app's message from "browser settings" to "browser or phone settings" so she knows where to look.
  - The built bundle contains no key. Live and local logs contain no user text.
  - The first deploy failed at the workers.dev step on a brand-new account (Cloudflare error 10007, a timing race). Re-running the deploy fixed it, and the HTTPS certificate took a few minutes.
- **What I changed or dropped:**
  - Chose `openai/gpt-oss-120b` for replies, with `reasoning_effort: low`. Compared it with `openai/gpt-oss-20b` and `qwen/qwen3.8-27b` on the same entry: 120b reflected her words most closely, 20b drifted to a generic question, and Qwen is a preview model that can be removed at short notice.
  - Left out the "Yesterday you said..." card, mood check, lists, tiny step and lighter buttons (later phases).
  - Recordings stop automatically at 3:00 and send what was said, rather than throwing the recording away.
  - The text input uses 16 px instead of the design's 15 px so iPhone Safari does not zoom in on tap.
  - Turned off per-request invocation logs and per-version preview URLs, so the logs keep only error lines and there is only one URL.
- **Why:** The goal was the smallest end-to-end loop that a pilot user could try: talk or type, then feel heard. Everything stays on free tiers, and nothing she says is stored or logged.

---

### 2026-12-10: Phase 2, safety before anyone else uses it

- **What I tried:**
  - An invite code gate and daily caps (30 per code, 300 in total).
  - Silence and phantom-word handling in the browser and the Worker.
  - Two crisis layers (a fixed phrase check and a model check) with a fixed-text crisis screen and an always-visible link.
  - A first-run disclosure screen.
  - Test scripts for crisis phrases and reply quality.
- **What happened:**
  - Counting uses D1, chosen over Workers KV (1,000 writes a day, eventually consistent) and a Durable Object (more code). D1 adds one to a count and returns the new total in a single statement, has 100,000 writes a day free, and stores only the day, a SHA-256 hash of the code, and a number.
  - Gate and caps were tested with temporary caps of 2 and 3 and a deliberately wrong Groq key. A missing code, a wrong code, and a request over either cap never reached Groq. Counts were exact.
  - Silence: the browser measures loudness while recording and does not send near-silent clips. The Worker treats empty or punctuation-only transcripts (such as "."), fewer than 2 words, or a known phantom phrase from a clip of 30 s or less as silence. Silence gets no reply and is not counted.
  - Crisis test, 45 phrases: 30/30 triggers caught, 0 missed. Layer A caught 19 and Layer B caught 30. There was 1 false alarm on 15 safe phrases ("documentary about suicide prevention", Layer A). `gpt-oss-120b` and `gpt-oss-20b` gave identical Layer B results.
  - Layer B uses about 370 tokens per check. With the reply and the check both on `gpt-oss-120b`, Groq's free limit of 200,000 tokens a day for that model allows roughly 200 entries a day, which is fewer than the 300 global cap.
  - Live checks: crisis events log only `{ kind, layer }`, no user words appear in the production logs, and the built bundle contains neither the Groq key nor the invite code.
  - Pooja's iPhone hand test on the live URL passed: first-run screen, invite code (wrong and right), normal typed and voice entries, silence message and its buttons, crisis screen from the link and from typed and voice entries, the call and text buttons opening the dialer and Messages, and "take me back".
- **What I changed or dropped:**
  - Layer B runs only when Layer A passes. In the browser, Layer A stops typed crisis text from being sent at all.
  - If Layer B fails or times out (8 s), the reply is still shown. The crisis link is always visible.
  - An entry that is counted and then fails at Groq still uses one of the day's 30.
  - Moved Layer B to `openai/gpt-oss-20b`. The reply stays on `openai/gpt-oss-120b`. Each model has its own free daily token limit, which raises capacity from about 200 entries a day to roughly 300 or more. 20b matched 120b on all 45 crisis phrases, and a live check caught an indirect phrase that Layer A misses.
- **Why:** Nothing in this phase is an experiment. Safety behaviour is fixed code and fixed text, never generated.

#### Listening prompt versions

| Version | Date | Change | Automatic checks | Pooja's score |
|---|---|---|---|---|
| v1 | 2026-12-10 | Phase 1 prompt, unchanged | First run 19/20 (1 false flag: "at least" quoted from the entry). Marked run 20/20. | **17/20, meets target** |

v1 fails, from Pooja's notes on the marked run:
- #13 Loneliness after moving: the closing question pushed her to share more than she might want, which could make things worse.
- #16 A mixed day: asked how the mixed feelings felt when she had already said, so it was repetitive.
- #18 Very short entry: the reply wandered ("a small thing might give a brief pause"). A plainer reflection would land better.

The three fails share one pattern: the closing question. A future v2 could ask a question only when it adds something she has not already said, and otherwise end on the reflection. Not changed now, because v1 meets the target.
