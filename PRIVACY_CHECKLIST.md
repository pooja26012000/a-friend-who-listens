# Privacy checklist

Check every item before each pilot release. The phase in which it became true is in brackets.

- [x] No account. Access is by invite code only, kept in her browser. (Phase 2)
- [x] Entries stay on her device. From Phase 3, each entry (date and time, voice or text, transcript, reply, the two lists, the tiny step, Done or Not today, and her lighter answer) is saved only in her browser's IndexedDB. Nothing she says is stored on the server, in the database or in logs. Crisis and silent entries are not saved anywhere. (Phase 1, saving on the phone from Phase 3)
- [x] Delete everything button. Settings > Delete everything, with a confirm step ("This deletes all your notes on this phone. It can't be undone."). It clears every saved entry and every setting except the invite code. Verified by reopening the app: 0 entries, only the invite code left. (Phase 3)
- [x] No ads. (Phase 1)
- [x] No raw audio kept. Audio goes to Groq once for transcription and is dropped. Groq Zero Data Retention is on. (Phase 1, ZDR in Phase 2)
- [x] AI disclosure on the first screen. A first-run screen says it is an AI, not a person or therapist, can't help in an emergency, and where her words go. The Talk screen footer repeats it. (Phase 2)
- [x] Never claims to be a therapist. Fixed in the listening prompt and every footer. (Phase 1)
- [x] No user text in server logs. Logs hold only event kinds and status codes, such as { kind: "crisis_shown", layer: "B" }. Verified locally and live. Per-request invocation logs are off. (Phase 1, rechecked Phase 2)
- [x] Keys only in secrets. GROQ_API_KEY and INVITE_CODES are Cloudflare secrets and in the gitignored .dev.vars. The database stores only a SHA-256 hash of each code, never the code. (Phase 1, codes in Phase 2)

## Phase 2 safety additions

- [x] Invite code gate: no valid code, no Groq call.
- [x] Daily caps: 5 entries per code (was 30) and 60 in total (was 300, then 180, then 45), reset 00:00 UTC. No Groq call after a cap. A counted entry that then fails at Groq is refunded.
- [x] Silence and phantom words never get a reply, and do not count toward caps.
- [x] Crisis screen with fixed text only, reached by a phrase check (Layer A), a model check (Layer B), or the always-visible "Need to talk to someone now?" link.
- [x] Crisis events are logged without content.

## Phase 3 additions

- [x] Receipts are computed in code from her saved history only. Never AI, never invented, never a zero or a "you haven't".
- [x] No count or list of undone steps anywhere. "Not today" closes the card with no message.
- [x] The sort keeps only phrases built from her own words (checked in code), and the tiny step must be one of them.
- [x] The app can be added to the Home Screen, which WebKit exempts from Safari's 7-day storage deletion. It asks the browser to keep its storage (navigator.storage.persist).

## Phase 5a additions

- [x] The share page is computed on her phone from saved entries. Nothing is sent to build it.
- [x] Nothing leaves the phone unless she taps Copy summary or Save as PDF.
- [x] Themes come only from a fixed list, and key points only from her own words (both checked in code).
- [x] The copied summary contains no condition names (checked by `npm run test:lookback`). Sentences that name a condition are never quoted.
- [x] She can hide any quote. It leaves the page, the PDF and the copied summary for good.
- [x] Help links go to official sources only (988 Lifeline, NIMH, Tele-MANAS) and send nothing about her.
- [x] Two new settings on the phone: how notes are shown, and when the weekly line last appeared. Delete everything clears both.
- [x] No unchecked reply is ever shown. If the safety check can't run, the Worker drops the reply, refunds the count and sends her words back to her phone, which keeps them with a Try again button (checked by `npm run test:worker`). Kept entries stay out of receipts and the share page until they have a reply.

## Phase 5b additions

- [x] Check ins store only a notification address, time and time zone. Never what she says. It also keeps a "not before" date and simple counts, with no reason and no words.
- [x] Off by default, and tied to a hash of her invite code, never the code. Turning them off, or Delete everything, deletes the address, time, time zone and date. Only the counts stay.
- [x] The push is empty. The words are written on her phone, from entries that never leave it.
- [x] Her step is kept out of notifications unless she turns that on, with a note that the lock screen can be read by others.
- [x] After a crisis screen, no check in for the rest of that day and all of the next. The server holds only the date, and clears it once it passes.
- [x] Check ins never use Groq.

All checked by `npm run test:checkins` and `npm run test:followups`.

## Phase 5c additions

- [x] Mood from voice is optional and off by default. Only comparisons with her own normal are sent, never her recording or baseline. Only moods she confirms are saved, and only on her phone.
- [x] "Never her recording" means never for the mood. Every voice entry is still sent once to be transcribed and then dropped, whether this is on or off.
- [x] The comparisons are five fixed phrases, such as "quieter than usual". The Worker ignores anything else, so no number can get through.
- [x] Guesses are never saved, on the phone or the server.
- [x] The server counts only what happened (shown, yes, changed, skipped, words only matched), never which mood.
- [x] Turning it off forgets her normal. Delete everything also removes her confirmed moods.

All checked by `npm run test:mood` and `npm run test:lookback`.
