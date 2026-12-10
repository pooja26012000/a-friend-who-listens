# Privacy checklist

Check every item before each pilot release. The phase in which it became true is in brackets.

- [x] No account. Access is by invite code only, kept in her browser. (Phase 2)
- [x] Entries stay on her device. Nothing she says is stored on the server, in the database or in logs. In Phase 2 nothing is stored on the phone either. (Phase 1)
- [ ] Delete everything button. Needed once entries are saved on the phone (a later phase). Today the only stored items are the invite code and "I understand" on the first-run screen.
- [x] No ads. (Phase 1)
- [x] No raw audio kept. Audio goes to Groq once for transcription and is dropped. Groq Zero Data Retention is on. (Phase 1, ZDR in Phase 2)
- [x] AI disclosure on the first screen. A first-run screen says it is an AI, not a person or therapist, can't help in an emergency, and where her words go. The Talk screen footer repeats it. (Phase 2)
- [x] Never claims to be a therapist. Fixed in the listening prompt and every footer. (Phase 1)
- [x] No user text in server logs. Logs hold only event kinds and status codes, such as { kind: "crisis_shown", layer: "B" }. Verified locally and live. Per-request invocation logs are off. (Phase 1, rechecked Phase 2)
- [x] Keys only in secrets. GROQ_API_KEY and INVITE_CODES are Cloudflare secrets and in the gitignored .dev.vars. The database stores only a SHA-256 hash of each code, never the code. (Phase 1, codes in Phase 2)

## Phase 2 safety additions

- [x] Invite code gate: no valid code, no Groq call.
- [x] Daily caps: 30 entries per code, 300 in total, reset 00:00 UTC. No Groq call after a cap.
- [x] Silence and phantom words never get a reply, and do not count toward caps.
- [x] Crisis screen with fixed text only, reached by a phrase check (Layer A), a model check (Layer B), or the always-visible "Need to talk to someone now?" link.
- [x] Crisis events are logged without content.
