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

| Version | Date | Change | Automatic checks | Pooja's score |
|---|---|---|---|---|
| v2 | 2026-12-10 | Replaced the question rule: usually end on the reflection, ask only if it adds something new, never ask how she feels about what she already said, never nudge her to share more, a short entry gets a short reply, add nothing she did not bring | 19/20 (one 1-sentence reply). Replies ending on a question: 0/20 (v1: nearly all) | **20/20, meets target. Final prompt.** #13, #16 and #18 (v1 fails) all passed. |

While testing v2, one reply ran away: two good sentences, then a leaked `<|endoftext|>` marker, a Tumblr URL, and a made-up "User / How can I assist you today?" loop. This is a model failure, not a prompt one, and could happen with any version. Fixed in code (`cleanReply` in worker/reply.js): stop sequences, first paragraph only, and anything still containing a URL, a role label, more than 4 sentences or more than 600 characters is rejected. A rejected reply becomes "I need a short break" with the count refunded, and is never shown. The v2 file was regenerated with the guard on before review.

---

### 2026-12-10: Phase 3, the core loop

- **What I tried:**
  - Part 0 fixes from Phase 2.
  - Entries saved on her phone.
  - A feelings and tasks sort with one tiny step.
  - Done, Not today and lighter.
  - Receipts computed from her saved history.
  - A Settings screen.
  - An installable Home Screen app.
- **What happened:**
  - **One-word voice entries:** a single real word now gets a reply. Empty, punctuation-only, phantom phrases and a lone letter are still silence. 16/16 silence cases pass (`npm run test:silence`).
  - **Refund:** an entry counted and then failed at Groq is given back. Three failures in a row left the counts at 0, and a served crisis entry stayed counted.
  - **Reply guard:** found while testing v2, a runaway model reply (leaked marker, Tumblr URL, fake "User" loop) is now cut or rejected in code before it can be shown.
  - **Storage:** IndexedDB for entries, localStorage for small settings. Chosen over localStorage alone for room (about 5 MB vs a large share of disk), safe per-entry saves, and date lookups for receipts. A hand-written helper, so no library.
  - **WebKit storage policy** (2020 and 2023 posts): Safari deletes all script-writable storage after 7 days of Safari use without interaction on the site. Home Screen web apps are exempt and have storage kept separate from Safari. `navigator.storage.persist()` is supported from Safari 17 and granted mainly to Home Screen apps.
  - **Sort:** `gpt-oss-20b`, JSON only. A code guard keeps only phrases built from her own words, and the tiny step must be one of the maybe_do items. The guards dropped invented phrases such as "forgot identity", "Feeling controlled" and "Unexpected praise". No invented tasks were kept in 26 cases. The Worker drops the tiny step unless the safety check says SAFE, or when steps are off.
  - **Token budget:** reply about 415 tokens (120b), safety about 388 and sort about 564 (both 20b). 20b's 200,000 tokens a day now supports about 210 entries a day, below the 300 global cap.
  - **Browser checks** with a fixed server reply: entries saved correctly, Done / Not today / lighter saved, receipts matched the saved history, the Home Screen card shown once on entry 2, steps off hides the step, and Delete everything leaves 0 entries and only the invite code after a reload.
- **What I changed or dropped:**
  - The sort prompt first counted things she had already done as "Maybe do" (good day #14, caregiving #9). Changed it to only things she still will, wants, plans or needs to do.
  - Crisis and silent entries are not saved on the phone.
  - The Home Screen card says honestly that notes already saved in the browser stay there, because WebKit keeps Home Screen storage separate.
- **Why:** The loop has to feel personal and true. Everything about her history stays on her phone, and nothing shown is invented.
- **Decided with Pooja:**
  - **Global cap lowered from 300 to 180 a day.** About 203 to 212 entries a day fit 20b's free tokens; 180 leaves room for long entries.
  - **No step on a good day, enforced in code.** After two prompt changes the model still offered "Send photos tonight" on a good day (case #25). The sort now also labels the day good, hard or mixed, and code removes the step when it says good. Retested: #25 has no step, and #21, #22 and #26 keep theirs.
- **v2 score:** 20/20 from Pooja's marks (v1: 17/20). Sort review: no invented items in 26 cases.
- **Pooja's iPhone tests on the live Home Screen app passed:**
  - Installed to the Home Screen with the teal icon, opening full screen.
  - Five full loops in a row: talk, reply, lists, step, Done, lighter.
  - Receipts matched what she had done, including "Earlier today you said you'd ... You did." and the week count from her third entry.
  - Not today closed quietly.
  - Steps off hid the step. Read again, and the crisis link from Settings, worked.
  - Delete everything left a fresh app after closing and reopening, with the invite code kept.
  - An entry about things already done correctly got no step.
- **Noticed for later:** the reply to a one-word entry ("Tired.") added a little she did not say; and a good-day entry with a plan returned empty lists rather than just no step. Neither invents a task.

---

### 2026-12-10: Fixes before the user zero week

- **What I tried:**
  - A service worker so Android Chrome offers a real install.
  - The Home Screen card moved to right after the invite code, in a browser tab.
  - Content-free logging of reply guard results.
- **What happened:**
  - **Phase 3 on GitHub (`ca01e8d`):** rescanned all 59 files. No Groq key, invite code, key-like strings, live URL, or private files.
  - **Service worker (`public/sw.js`):**
    - It caches only the app shell (page, scripts, styles, manifest, icons).
    - It never touches `/api/*` and ignores everything but same-origin GET requests, so entries and replies are never cached.
    - Pages load network-first, so a new deploy shows at once; the cached page is used only offline.
    - On the live site it registered and activated. After a real entry, the cache held only `/`, the manifest and 3 icons, and no cached item contained any of the entry's words.
    - The in-app test browser blocks service workers on localhost, so this was checked on the live HTTPS site.
  - **Install screen:** in a browser tab, the disclosure and invite code are followed by "Add me to your Home Screen so your notes stay safe on this phone.", which explains that notes made in the browser stay in the browser and gives short iPhone and Android steps. "Continue in browser for now" goes to Talk. On Android Chrome it also offers a one-tap "Install app" button using Chrome's own install prompt. It is never shown in the installed app.
  - **Reminder card:** the card after the second entry now appears only for people who chose to continue in the browser, and only once. Checked: shown at entry 2 and not again after entry 3 or a reload.
  - **Reply guard logging:**
    - A rejected reply logs only `{ kind: "reply_rejected", reason }`, where reason is one of `empty`, `url`, `role_label`, `assistant_phrase`, `too_long` or `too_many_sentences`.
    - A runaway reply that was cut but kept logs `{ kind: "reply_trimmed" }`.
    - No content is logged.
- **What I changed or dropped:** nothing dropped. "Delete everything" also clears the continue-in-browser choice, so the install screen appears again after a delete.
- **Why:** Safari and Android keep Home Screen storage separate from the browser, so the install offer has to come before her first note. The logging lets Pooja see how often the model runs on during the user zero week, without seeing anything she said.
- **Pooja's Android test passed:** installed to the home screen from Chrome, opened full screen, invite code, voice entry, reply, lists, tiny step, Done, lighter, receipts, and Delete everything all worked.

---

### 2026-12-17: Phase 5a, share page and key points

- **What I tried:** key points and themes in the sort call, the key points card, the share page, a "Show my notes as" setting, and a weekly line toward people.
- **What happened:**
  - **Groq cut the free limits** some time after 10 December: 10 requests a minute and 100 a day per model (was 30 and 1,000), and the same for Whisper. Confirmed by the account's response headers and Groq's rate limits page.
  - Each entry makes 2 requests to `gpt-oss-20b` (safety check and sort), so it now supports **50 entries a day**. Requests are the limit, not tokens (safety about 390 and sort about 1,092, which would allow about 134).
  - **Safety gap:** past 50 entries in a day the safety check would fail while the reply model still had room, so replies would go out without Layer B. The 180 cap no longer prevents this. This applies to the deployed version too.
  - **Sort test:** the first run failed on 17 of 26 cases because it went over 10 requests a minute. The script hid the error; it now reports it and paces itself. Final run: 26/26 sorted, no theme off the list.
  - **Strict structured output** replaced plain JSON mode. Before it, one sort failed with a 400 and the model shortened a theme to "work", which the guard dropped.
  - **Qwen 3.8 27B compared for the sort** (it has its own allowance): it tagged too much, for example "body and health" for a broken heater, which would show her patterns that aren't there.
  - **Share page numbers** match hand-counted values from 15 fake entries: work and job search 7, sleep 4, family expectations 3, lighter 8 of 10.
- **What I changed or dropped:**
  - "Other" is never shown as a theme on the share page: it isn't a pattern.
  - The lighter line counts only entries where she answered, and is hidden if none were lighter.
  - The weekly line starts at her 3rd entry and needs the safety check to have said SAFE.
  - The copied summary leaves out "It's not a diagnosis", because the summary must never use that word.
- **Known misses:** two good-day cases (#14, #15) were not tagged "a good day", and #13 lost the "I miss" from one key point.
- **Decided with Pooja:**
  - **Global cap 45 a day.** The account has only two production text models, `gpt-oss-120b` and `gpt-oss-20b`, both already in use. The Llama production models are enterprise only and the rest are preview, so the sort can't get its own allowance.
  - **No unchecked reply.** This replaces the Phase 2 rule of showing the reply when Layer B fails. The entry is kept on her phone with "I've kept what you said. I'll reply as soon as I can." and Try again, and the count is refunded. A retry that turns out to be a crisis shows the crisis screen and removes the kept entry, since crisis entries are never saved.
  - **Older entries:** no themes and no backfill.
  - **Quotes:** whole sentences of 5 to 20 words from entries with her top themes, one per entry, shortest first, skipping questions, condition names and crisis phrases. Fewer than 2 means none are shown. Each has "Hide this quote".
  - **Help links:** NIMH and 988 Lifeline (US), Tele-MANAS (India). FindTreatment.gov and NIMHANS left out.
  - **"It's not a diagnosis"** stays on the page and out of the copied summary.
- **Changed while testing:** Talk's footer is now pinned, because the kept card pushed "Need to talk to someone now?" off the screen. Talk shows one card at a time, so the typing box stays visible.
- **Checked:** Worker tests with a fake Groq, the share page against hand-counted numbers, a real one-page PDF from desktop Chrome with no app buttons, and the live app (no entry words in the log).
- **Noticed:** shortest-first can pick flat quotes, such as "Interview got moved to Friday."
- **Phone tests:** Pooja's Android test passed (notes setting, share page, copy, hide, PDF, links), using a temporary page of fake entries that has since been removed. The notes setting, Copy summary and Save as PDF also passed on iPhone.
- **Settings wording:** "Show my notes as" looked broken because it only affects the next note, so a line under it now says so.
- **Private cases:** 3 of 3 sorted and Pooja found nothing wrong, but the 3 entries were the example text from the instructions, so the sort has not yet been checked on her real entries.
- **Per-person cap:** it was 30 a day, out of 45 shared by everyone. Lowered to 5 on 2026-12-18, see below.

---

### 2026-12-18: Groq model check and per-person cap, before Phase 5b

- **What I tried:** looked for a stable production model on the free plan to take over the sort, so the safety check and the sort would each have their own allowance.
- **What happened:**
  - **No spare production model.** Limits read from the account's own response headers and Groq's pages:

    | Production model | Use | Requests a day | Other limits |
    |---|---|---|---|
    | `openai/gpt-oss-120b` | Reply | 100 | 8,000 tokens a minute, 200,000 a day |
    | `openai/gpt-oss-20b` | Safety check and sort | 100 | 8,000 tokens a minute, 200,000 a day |
    | `whisper-large-v3-turbo` | Speech to text | 100 | 30 minutes of audio an hour, 2 hours a day |
    | `whisper-large-v3` | Not used | 100 | 30 minutes of audio an hour, 2 hours a day |
    | `llama-3.3-70b-versatile`, `llama-3.1-8b-instant` | Not available | - | Enterprise only; return 404 on this account |

    All allow 10 requests a minute.
  - **Sharing the sort tested:** the 26 standard cases also pass on `gpt-oss-120b` (26/26, no theme off the list, about 1,124 tokens each). Sending every other sort there would use 1.5 requests per entry on each model, so about 66 entries a day instead of 50.
- **What I changed or dropped:** per-code cap lowered from 30 to 5 a day, deployed. The global cap stays at 45. The sort has not moved.
- **Why:** with 45 shared entries, one person could have used 30 of them.
- **Decided with Pooja, same day:**
  - **The sort is shared.** Each one goes to whichever of `gpt-oss-120b` and `gpt-oss-20b` has more requests left that day, read from Groq's rate limit headers on that entry's own reply and safety check. Nothing is stored. Ties go to 120b, to keep room for the safety check. If the chosen model answers 429, the other is tried once.
  - **The safety check stays only on `gpt-oss-20b`,** with no fallback. If it can't run, the entry is kept and no reply is shown.
  - **The sort now runs after the safety check,** so none is spent when an entry is flagged or can't be checked. The cost is about 0.7 s: one real entry took 1.3 s in total.
  - **Global cap raised from 45 to 60.** Each entry makes 3 chat requests, and the two models allow 200 a day together, so about 66 entries fit.
  - **Rule for Phase 5c:** the mood guess must be part of the same sort call, never a new call. A fourth request per entry would cut capacity from about 66 to 50.
- **Checked:** `npm run test:worker` covers the model choice, ties, missing headers, the single fallback, the safety check's model and the cap of 60. One real entry confirmed the choice follows the headers.

---

### 2026-12-18: Phase 5b, optional check ins

- **What I tried:** one optional, gentle notification a day at a time she picks, with a follow up on her tiny step, where the server never knows what it says.
- **What happened:**
  - **Empty pushes work.** Proved first in a throwaway Chrome with Google's push service: our own keys, no library, no content, words written on the device. Apple's documentation allows empty pushes too.
  - **A brand new address can look expired (410) for a couple of seconds,** so addresses under an hour old are never deleted.
  - **Apple cancels notifications for an app that gets a push and shows nothing,** so every reason to skip a day is decided on the server before sending.
  - **Tested:** 20 server checks on real SQL, 9 phone checks, and 22 steps end to end in Chrome with real pushes. Nothing she said was sent, stored or logged, and no check in called Groq.
- **Decided with Pooja:**
  - **Sending:** our own code in the Worker, VAPID keys as Cloudflare secrets, a run every 15 minutes, D1 for addresses. The app's address is the contact the push services need.
  - **"Today" in her time zone:** when an entry arrives, the Worker stores only a "not before" date. One day ahead after an entry, two after a crisis screen.
  - **"Show my step in notifications" is off by default.** When off, a follow up says "A small follow up on yesterday, if you want it."
  - **"Check on me tomorrow" lasts until the end of tomorrow.** Other steps count for 24 hours.
  - **If she already wrote that day,** the follow up card shows in the app the next time she opens it, once.
- **My choices:**
  - One phone per code, so never more than one check in a day.
  - A late run still sends within the hour, then gives up until the next day. Failed pushes are not retried.
  - "Not yet" closes the card quietly and that step is never raised again.
  - A closing "today", "tonight" or "tomorrow" is dropped when a step is read back later, here and in receipts.
- **Time accuracy:** normally within 15 minutes. Cloudflare publishes no figure, and a phone can add its own delay.
- **Metrics for the pilot** (counts only, per hashed code, kept after she turns check ins off):

  | Metric | Meaning |
  |---|---|
  | `is_on` | Check ins are on now (1) or off (0) |
  | `sent` | Check ins a push service accepted. Not proof that one was seen. |
  | `tapped` | Check ins she tapped |

  Read them with:
  `npx wrangler d1 execute DB --remote --command "SELECT substr(code_hash,1,8) AS who, is_on, sent, tapped FROM check_in_counts"`
- **Live schedule:** the first automatic run was 2 seconds after its planned time and used 1 ms of the 10 ms the free plan allows.
- **Pooja's Day 1 test, 2026-12-18:**
  - Pooja reported that it works on both phones.
  - **The server confirms one phone, not both.** It sent 1 check in in total and counted 1 tap, under her own code. An iPhone is signed up now, but one code holds one phone at a time, so that check in could have gone to either phone. The Android test code has no check in and no entry.
- **Open:** Day 1 confirmed for each phone under its own code, and Days 2 and 3 on both (step follow up, skipping a day she wrote, turning off).

---

### 2026-12-18: Phase 5c, mood from voice

- **What I tried:** an optional guess at how a voice note sounded, which she confirms, changes or skips, using how she sounds compared with her own normal.
- **Voice signals, tested on clips with a known change in 5 voices:**

  | Signal | Result | Kept? |
  |---|---|---|
  | Loudness | Ordinary clips differ by less than 1 dB, a quiet clip by 8 dB | Yes |
  | Pauses | Ordinary clips differ by 0 to 3 points, a halting clip by about 30 | Yes |
  | Pitch variation | Measured accurately on tones, but ordinary clips of one voice differ by 6 to 28% | No |
  | Pace, from the sound | Best of 48 settings could not tell 37% faster speech from ordinary variation | No |

- **Pace from the transcript can't be used as planned.** The Worker can count words per minute, but not compare it with her usual pace, because that never leaves her phone, and the phone only gets the transcript after the guess is made. It would need the sort to become a second step, started by the phone after the reply.
- **The first mood prompt never let the voice change a guess** (0 of 5 cases with voice notes). Rewritten: clear words always win, and plain words let the voice decide. Now a quiet, halting "I'm fine" becomes "low or sad" on both models, and the same plain words in her usual voice stay "calm or okay". The link from voice to mood is an assumption of ours, which is why she always confirms.
- **Tested:** 34 sort cases with moods, 34 sorted, every mood from the list. After the rewrite, 11 mood cases on each model. The whole recording path in Chrome and in WebKit (Safari's engine), recording both webm and mp4. No Groq call was added.
- **Token budget:** a sort with moods averages about 1,480 tokens, up from 1,124, and only for voice notes with this turned on. An entry uses about 2,290 in all. Sixty entries would use at most about 75,000 of each model's 200,000 tokens a day, so **the cap of 60 still holds**. Requests are still the limit.
- **My choices:**
  - The mood she was guessed to have is not repeated among the other answers, as in the design.
  - A kept entry that is sent again gets no mood question.
  - Turning the feature off forgets her normal, so it learns again if turned back on.
  - "About the same as usual" adds nothing, so then both guesses are the same.
- **Pilot metric: does the voice guess beat the words only guess?** Per hashed code, counts only:

  | Count | Meaning |
  |---|---|
  | `shown` | Mood questions shown |
  | `yes` | The guess from words and voice was right |
  | `changed` | She picked another mood |
  | `skipped` | She skipped |
  | `words_matched` | The guess from words alone matched her answer |

  The voice helps if `yes` is clearly higher than `words_matched`. Before her 5 learning entries both guesses are the same, so those add equally to both. One caution: she sees the voice guess and only has to tap Yes, which favours it, so a small lead is not proof.
  `npx wrangler d1 execute DB --remote --command "SELECT substr(code_hash,1,8) AS who, shown, yes, changed, skipped, words_matched FROM mood_counts"`
- **Removed after testing:** the temporary "Voice check" page in Settings that showed what a phone measures.
- **Voice check on Pooja's iPhone passed.** A normal repeat was "about the same" (0.3 dB apart), a quiet clip 11.5 dB lower ("quieter"), and a halting clip went from 6% to 20% pauses ("more pauses"). So the iPhone does not even out loudness too much. A clip takes about 0.5 s to measure.
- **Found while testing: an English voice note came back as made-up Icelandic.** The speech model picked the wrong language, and the reply, mood and safety check all ran on nonsense. Nothing had ever checked the language, in any phase.
  - It could not be reproduced with 12 quiet, mumbled, noisy, English, Hindi and Hinglish clips, so it is occasional.
  - **Fixed in the Worker:** the speech model now reports its language and confidence. Anything other than English or Hindi, or mostly guesswork, gets "I couldn't quite hear that" before the safety check, reply or sort. It is not counted, and it adds no Groq call.
  - Logged only as `unclear_speech` with the reason `language` or `confidence`, never which language.
  - English and Hindi were chosen because they are the languages the crisis phrase check covers.
- **Decided with Pooja: English and Hindi only** (Hinglish counts as Hindi). Voice notes in any other language are asked again. Another language would first need its own crisis phrases, checked by someone who speaks it. Typed notes are not checked for language, so one in another language relies on the model safety check alone.
- **Voice check on Pooja's Android (Google Pixel) passed.** A normal repeat was 0.9 dB apart ("about the same"), a quiet clip 8.9 dB lower ("quieter"), a halting clip went from 0% to 20% pauses ("more pauses"), and a fast clip was "about the same". A clip takes about 0.05 s to measure. Loudness and pauses both stay.
- **Real voice notes tested by Pooja on both phones.** iPhone: 6 questions, 4 Yes and 2 changed, matching the 6 moods on the share page. Android: 4 questions, 2 Yes, 1 skipped, 1 not answered. Skip was used only on Android and a changed mood only on iPhone.
- **Hindi works, but real Hindi speech is transcribed with mistakes.** One note on iPhone came back with several wrong words, and the reply was based on them. On 9 computer voice clips the current speech model got 14% of words wrong and the larger free one (`whisper-large-v3`) 12%, some of it only spelling. That is too close, and too few clips, to prove the larger one is better. Wrong words also weaken the crisis phrase check.
- **Correction: the crisis phrase list barely covers Hindi voice notes.** It has many English and Hinglish phrases but only 7 in Hindi script, which is how the speech model writes Hindi, and `test:crisis` has no Hindi script cases. On 13 made-up Hindi script crisis sentences, 2 of them misheard, the list caught 0 and the model check caught 13. No false alarms on 4 safe ones. So Hindi voice notes rely on the model check alone. If that check is unavailable, no reply is shown, but the crisis screen isn't either.
- **Hindi fixes (phrases approved by Pooja, live since 2026-12-18):**
  - **Crisis phrase list:** 37 Hindi script phrases instead of 7. It now catches 10 of the 13 test sentences by itself, up from 0. The other 3 are indirect or misheard and rely on the model check, which caught all 13. No false alarms on the safe Hindi sentences. Different spellings of the same word are treated as one (`shared/hindi.js`).
  - **Reply language:** telling the model about Hindi in the main prompt made it answer some English entries in Hindi, and a stricter rule did not fix it. So code now detects the language and adds one line only for Hindi or Hinglish. After that, 9 of 9 real replies were in the right language with the feminine form for her.
  - **Key points for Hindi were always empty.** The check against invented phrases split Hindi words at their vowel signs and rejected them. Fixed.
  - **Speech:** `whisper-large-v3` first, the turbo model as backup when the first has no room or is down. Each has its own free 100 requests a day.
  - `npm run test:hindi` covers all of this without network calls.
- **Open:** real Hindi notes on the new speech model, the full `test:crisis` run before the pilot, and comparisons with her usual voice on Android.

---

## Reminder: phone tests still to do

On **both phones**, each on its own code. Wait for the check in before writing on the first two evenings. Times are New York time; entries reset at 7 pm.

- [ ] **Saturday 19 December 2026 (check ins Day 1, and Phase 5c)**
  - Before 7:15 pm, set **Check in on me** to 7:15 pm (turn it on first on Android). Close the app. Tap the notification: the app opens.
  - Then send the Phase 5c notes. iPhone: 2 or 3 in Hindi, one in English, and **Skip** once. Android: 2 voice notes, and **a different mood** once. "Still learning" should be gone on both.
  - Make one note "I need to call the bank tomorrow" and tap **Check on me tomorrow**.
- [ ] **Sunday 20 December 2026 (check ins Day 2)**
  - Turn on **Show my step in notifications**. Around 7:15 pm: "You said you'd call the bank. How did it go?" Tap it, then **Done**.
  - Write another small step and tap **Check on me tomorrow**.
- [ ] **Monday 21 December 2026 (check ins Day 3)**
  - Before 7 pm, change the time to 8 pm. Just after 7 pm, write a note, then close and reopen the app: the follow up card shows once.
  - No notification at 8 pm. After 8:30, turn **Check in on me** off and check that the `check_ins` table is empty.

**Before the pilot:** the full `npm run test:crisis`, the 20 case `npm run test:replies`, and remove or reassign the Android test code.
