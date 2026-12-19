import { useEffect, useRef, useState } from 'react';
import DisclosureScreen from './components/DisclosureScreen.jsx';
import InviteScreen from './components/InviteScreen.jsx';
import TalkScreen from './components/TalkScreen.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import ReplyScreen from './components/ReplyScreen.jsx';
import CrisisScreen from './components/CrisisScreen.jsx';
import SettingsScreen from './components/SettingsScreen.jsx';
import InstallScreen from './components/InstallScreen.jsx';
import ShareScreen from './components/ShareScreen.jsx';
import HelpScreen from './components/HelpScreen.jsx';
import KeptScreen from './components/KeptScreen.jsx';
import FollowUpScreen from './components/FollowUpScreen.jsx';
import { useRecorder, RECORDER_MESSAGES } from './useRecorder.js';
import { sendEntry, reportCheckInTapped, reportCrisisShown, reportMood, LIMITS, MESSAGES } from './api.js';
import { store, isInstalled, askToPersist } from './storage.js';
import { addEntry, updateEntry, getAllEntries, deleteEntry, deleteAllEntries } from './db.js';
import { talkReceipt, doneLine, shouldNudge } from './receipts.js';
import { DEFAULT_MINUTE, localDay, missedFollowUp, startFrom } from './checkins.js';
import { finishTurningOff, refreshCheckIns, turnOffCheckIns, turnOnCheckIns } from './push.js';
import { kv } from './kv.js';
import { compare, learn, measureRecording, stillLearning } from './voice.js';
import { layerA } from '../shared/crisis.js';

// In a browser tab, offer the Home Screen before her first entry (Safari keeps Home Screen
// storage separate, so notes made in the browser would not move to the app).
function needsInstallScreen() {
  return !isInstalled() && !store.continuedInBrowser();
}

function firstView() {
  if (!store.hasAcceptedDisclosure()) return 'disclosure';
  if (!store.getCode()) return 'invite';
  if (needsInstallScreen()) return 'install';
  return 'talk';
}

// Entries are saved only on this phone (IndexedDB). The server keeps nothing.
export default function App() {
  const [view, setView] = useState(firstView); // disclosure | invite | install | talk | loading | reply | crisis | settings | share | help | kept | followup
  const [returnTo, setReturnTo] = useState({ crisis: 'talk', disclosure: 'talk', share: 'talk' });
  const [code, setCode] = useState(store.getCode);
  const [inviteMessage, setInviteMessage] = useState('');
  const [stepsOn, setStepsOn] = useState(store.stepsOn);
  const [fullNotes, setFullNotes] = useState(store.showFullNotes);
  const [showNudge, setShowNudge] = useState(false);
  const [checkInMinute, setCheckInMinute] = useState(() => store.checkIn()?.minute ?? null); // null: off
  const [showStep, setShowStep] = useState(false); // her step may appear in notifications
  const [moodOn, setMoodOn] = useState(store.moodOn); // "Notice how I sound"
  // The guesses for the entry on screen, in memory only: { words, guess, learning }. Never saved.
  const [moodGuess, setMoodGuess] = useState(null);
  const [followUp, setFollowUp] = useState(null); // { entry, message } from a check in
  const [entries, setEntries] = useState([]); // saved history, oldest first
  const [waiting, setWaiting] = useState([]); // kept without a reply, oldest first
  const [kept, setKept] = useState(null); // { record, message } on the Kept screen
  const [entry, setEntry] = useState(null); // the entry on the Reply screen
  const [doneMessage, setDoneMessage] = useState(null);
  const [showHomeCard, setShowHomeCard] = useState(false);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState(null); // { message, actions }
  const [loadingNote, setLoadingNote] = useState('');

  const refreshEntries = () =>
    getAllEntries()
      .then((all) => {
        // Kept entries have no reply yet, so they stay out of receipts, counts and the share page.
        const replied = all.filter((e) => !e.pending);
        setEntries(replied);
        setWaiting(all.filter((e) => e.pending));
        return replied;
      })
      .catch(() => entries);

  useEffect(() => {
    refreshEntries();
    if (isInstalled()) askToPersist();
  }, []);

  // ---------- Check ins ----------

  // Two dates kept on this phone: when the last check in arrived, and how long to stay quiet.
  const checkInDates = async () => {
    const [lastCheckIn, quietUntil] = await Promise.all([kv.get('lastCheckIn'), kv.get('quietUntil')]).catch(() => []);
    if (quietUntil && quietUntil <= localDay()) await kv.remove('quietUntil').catch(() => {});
    return { lastCheckIn, quietUntil };
  };

  // An entry showed the crisis screen: no check in for the rest of today and all of tomorrow.
  const stayQuiet = () => kv.set('quietUntil', localDay(new Date(), 2)).catch(() => {});

  const turnOn = async (minute) => {
    const all = [...entries, ...waiting];
    const result = await turnOnCheckIns(store.getCode(), minute, async () => startFrom(all, await checkInDates()));
    if (result === 'ok') setCheckInMinute(minute);
    return result;
  };

  const turnOff = async () => {
    setCheckInMinute(null);
    setFollowUp(null);
    await turnOffCheckIns(store.getCode());
  };

  const changeTime = async (minute) => {
    store.setCheckIn({ ...store.checkIn(), minute });
    setCheckInMinute(minute);
    if ((await refreshCheckIns(store.getCode()).catch(() => true)) === false) setCheckInMinute(null);
  };

  const changeShowStep = (on) => {
    setShowStep(on);
    kv.set('showStep', on).catch(() => {});
  };

  const checkOnStepTomorrow = async () => {
    const result = checkInMinute === null ? await turnOn(DEFAULT_MINUTE) : 'ok';
    if (result === 'ok') await changeEntry({ followUpOn: localDay(new Date(), 1) });
    return result;
  };

  // She tapped a check in. A step follow up opens on that step, anything else on Talk.
  const openCheckIn = async (entryId) => {
    if (firstView() !== 'talk') return;
    reportCheckInTapped(store.getCode());
    const all = await refreshEntries();
    const step = all.find((e) => e.id === entryId && e.tinyStep && !e.stepStatus);
    setFollowUp(step ? { entry: step, message: null } : null);
    setView(step ? 'followup' : 'talk');
  };

  const answerFollowUp = async (changes) => {
    await updateEntry(followUp.entry.id, changes).catch(() => {});
    const all = await refreshEntries();
    if (changes.stepStatus === 'done') setFollowUp({ ...followUp, message: doneLine(all) || 'Done.' });
    else {
      setFollowUp(null);
      setView('talk');
    }
  };
  const followUpDone = () => answerFollowUp({ stepStatus: 'done', stepDoneAt: new Date().toISOString() });
  const followUpNotYet = () => answerFollowUp({ stepStatus: 'not_yet' });

  // Every time the app is opened or comes back to the front.
  const appOpened = async () => {
    const tap = window.location.hash.match(/^#check-in(?:-(\d+))?$/);
    if (tap) {
      window.history.replaceState(null, '', '/');
      await openCheckIn(tap[1] ? Number(tap[1]) : null);
    }
    const currentCode = store.getCode();
    await finishTurningOff(currentCode);
    if (!store.checkIn()) return;
    if ((await refreshCheckIns(currentCode).catch(() => true)) === false) setCheckInMinute(null);
    if (tap) return;
    // She wrote today, so the check in was skipped: show its step follow up here, once.
    const all = await getAllEntries().catch(() => []);
    const missed = store.stepsOn() ? missedFollowUp(all, await checkInDates()) : null;
    if (missed) await updateEntry(missed.id, { followUpShown: true }).catch(() => {});
    // Tapping a notification also brings the app to the front: leave the step it opened alone.
    if (latest.current.view !== 'followup') setFollowUp(missed && { entry: missed, message: null });
  };

  const latest = useRef({});
  latest.current = { appOpened, openCheckIn, view };

  useEffect(() => {
    latest.current.appOpened();
    kv.get('showStep').then((on) => setShowStep(on === true)).catch(() => {});
    const onVisible = () => document.visibilityState === 'visible' && latest.current.appOpened();
    const onMessage = (e) => e.data?.type === 'check-in' && latest.current.openCheckIn(e.data.entryId);
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  const showNotice = (message, actions = []) => setNotice(message ? { message, actions } : null);
  const showSilence = () => showNotice(MESSAGES.silence, ['retry', 'type']);

  // Show the crisis screen. `layer` is only for the content-free event log.
  const openCrisis = (layer, from) => {
    if (layer) reportCrisisShown(layer, code);
    setReturnTo((r) => ({ ...r, crisis: from }));
    setView('crisis');
  };

  // The safety check couldn't run, so there is no reply. Save her words here and offer Try again.
  const keep = async (transcript, meta) => {
    let record = meta.kept;
    if (!record) {
      record = {
        createdAt: new Date().toISOString(),
        source: meta.source,
        seconds: meta.seconds ?? null,
        transcript,
        reply: null,
        pending: true,
      };
      try {
        record = { ...record, id: await addEntry(record) };
        askToPersist();
      } catch {
        // Storage failed: it stays on this screen until she leaves.
      }
      await refreshEntries();
    }
    setKept({ record, message: '' });
    setView('kept');
  };

  const tryAgain = (record) =>
    submit({ text: record.transcript, resend: true }, { source: record.source, seconds: record.seconds, kept: record });

  // After a voice entry got its reply: add it to her normal, and return the guesses to ask about.
  const noticeVoice = async (sort, { sound }) => {
    if (!sound) return null;
    const learning = stillLearning(sound.normal);
    if (sound.measured) await kv.set('voiceNormal', learn(sound.normal, sound.measured)).catch(() => {});
    if (!sort?.mood_from_words_and_voice) return null;
    return { words: sort.mood_from_words, guess: sort.mood_from_words_and_voice, learning };
  };

  // Save the reply on this phone, then show it.
  const saveAndShow = async (data, meta) => {
    const sort = data.sort || null;
    const record = {
      createdAt: meta.kept?.createdAt || new Date().toISOString(), // a kept entry keeps its own time
      source: meta.source,
      seconds: meta.seconds ?? null,
      pending: false,
      transcript: data.transcript,
      reply: data.reply,
      keyPoints: sort?.key_points || [],
      themes: sort ? sort.themes || [] : null, // null: the sort could not run
      onMind: sort?.on_mind || [],
      maybeDo: sort?.maybe_do || [],
      tinyStep: stepsOn ? sort?.tiny_step || null : null,
      stepStatus: null,
      stepDoneAt: null,
      lighter: null,
    };
    let id = meta.kept?.id ?? null;
    try {
      if (id !== null) await updateEntry(id, record);
      else id = await addEntry(record);
    } catch {
      // Storage failed (for example private mode): still show the reply.
    }
    const all = await refreshEntries();
    setMoodGuess(await noticeVoice(sort, meta));
    setEntry({ ...record, id });
    setDoneMessage(null);
    if (id !== null) askToPersist();
    const nudge = shouldNudge({ entryCount: all.length, nudgedAt: store.nudgedAt() });
    if (nudge) store.setNudgedAt(new Date().toISOString());
    setShowNudge(nudge);
    // The reminder card only for people who chose "Continue in browser for now", once.
    if (id !== null && all.length >= 2 && !isInstalled() && store.continuedInBrowser() && !store.homeCardDone()) {
      store.setHomeCardDone(); // one time only
      setShowHomeCard(true);
    } else {
      setShowHomeCard(false);
    }
    setView('reply');
  };

  const submit = async (payload, meta, note = '') => {
    showNotice('');
    setLoadingNote(note);
    setView('loading');
    try {
      // How she sounded is measured here, on the phone. Only comparisons with her normal are sent.
      let sound = null;
      if (moodOn && payload.audio) {
        const [measured, normal] = await Promise.all([measureRecording(payload.audio), kv.get('voiceNormal').catch(() => null)]);
        sound = { measured, normal };
      }
      const data = await sendEntry(payload, code, { steps: stepsOn, mood: sound !== null, voice: sound && compare(sound.normal, sound.measured) });
      if (meta.source === 'text') setText('');

      if (data.status === 'crisis') {
        // Already logged by the Worker. Not saved. No generated text is shown.
        stayQuiet();
        if (meta.kept?.id != null) {
          await deleteEntry(meta.kept.id).catch(() => {});
          await refreshEntries();
        }
        setEntry(null);
        openCrisis(null, 'talk');
        return;
      }
      if (data.status === 'unchecked') {
        await keep(data.transcript, meta);
        return;
      }
      if (data.status === 'silence') {
        showSilence();
        setView('talk');
        return;
      }
      await saveAndShow(data, { ...meta, sound });
    } catch (err) {
      if (err.kind === 'invalid_code') {
        store.clearCode();
        setCode(null);
        setInviteMessage(err.message);
        setView('invite');
        return;
      }
      if (meta.kept) {
        setKept({ record: meta.kept, message: err.message || MESSAGES.busy });
        setView('kept');
        return;
      }
      showNotice(err.message || MESSAGES.busy);
      setView('talk');
    }
  };

  const recorder = useRecorder({
    onNotice: showNotice,
    onSilent: showSilence,
    onComplete: (audio, seconds, hitLimit) => {
      submit({ audio, seconds }, { source: 'voice', seconds }, hitLimit ? RECORDER_MESSAGES.limit : '');
    },
  });

  const submitText = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      showNotice('');
      return;
    }
    if (trimmed.length > LIMITS.maxTextChars) {
      showNotice(MESSAGES.tooLongText);
      return;
    }
    // Layer A in the browser: clear crisis language never leaves the phone.
    if (layerA(trimmed)) {
      setText('');
      stayQuiet();
      openCrisis('A_browser', 'talk');
      return;
    }
    submit({ text: trimmed }, { source: 'text' });
  };

  const changeEntry = async (changes) => {
    setEntry((e) => ({ ...e, ...changes }));
    if (entry?.id != null) {
      try {
        await updateEntry(entry.id, changes);
      } catch {
        // Keep going: the screen already shows her choice.
      }
    }
    return refreshEntries();
  };

  const stepDone = async () => {
    const all = await changeEntry({ stepStatus: 'done', stepDoneAt: new Date().toISOString() });
    setDoneMessage(doneLine(all)); // null until there is enough history
  };

  // Only her answer is saved, and only here. The server is told what happened, never which mood.
  const answerMood = async (mood) => {
    reportMood(code, mood === moodGuess.guess ? 'yes' : 'changed', mood === moodGuess.words);
    await changeEntry({ mood });
  };

  // Once per entry, even if she opens another screen and comes back.
  const countMoodShown = () => {
    if (moodGuess.counted) return;
    setMoodGuess({ ...moodGuess, counted: true });
    reportMood(code, 'shown');
  };

  const skipMood = () => {
    reportMood(code, 'skipped');
    setMoodGuess(null);
  };

  // Turning it off also forgets how she usually sounds. Moods she confirmed stay with their entries.
  const changeMoodOn = async (on) => {
    store.setMoodOn(on);
    setMoodOn(on);
    if (!on) {
      setMoodGuess(null);
      await kv.remove('voiceNormal').catch(() => {});
    }
  };

  const hideQuote = async ({ entryId, text: quote }) => {
    const saved = entries.find((e) => e.id === entryId);
    await updateEntry(entryId, { hiddenQuotes: [...(saved?.hiddenQuotes || []), quote] }).catch(() => {});
    await refreshEntries();
  };

  const deleteEverything = async () => {
    try {
      await deleteAllEntries();
    } catch {
      // If the database is already gone there is nothing to delete.
    }
    if (store.checkIn()) await turnOffCheckIns(store.getCode());
    await kv.clear().catch(() => {});
    store.clearAllExceptCode();
    setCheckInMinute(null);
    setShowStep(false);
    setFollowUp(null);
    setMoodOn(false);
    setMoodGuess(null);
    setEntries([]);
    setWaiting([]);
    setKept(null);
    setEntry(null);
    setStepsOn(true);
    setFullNotes(false);
    setShowNudge(false);
    setReturnTo({ crisis: 'talk', disclosure: 'talk', share: 'talk' });
    setView('disclosure');
  };

  if (view === 'disclosure') {
    return (
      <DisclosureScreen
        onAccept={() => {
          store.acceptDisclosure();
          if (!store.getCode()) setView('invite');
          else if (returnTo.disclosure === 'settings') setView('settings');
          else setView(needsInstallScreen() ? 'install' : 'talk');
        }}
      />
    );
  }

  if (view === 'invite') {
    return (
      <InviteScreen
        initialMessage={inviteMessage}
        onValid={(valid) => {
          store.setCode(valid);
          setCode(valid);
          setInviteMessage('');
          setView(needsInstallScreen() ? 'install' : 'talk');
        }}
      />
    );
  }

  if (view === 'install') {
    return (
      <InstallScreen
        onContinueInBrowser={() => {
          store.setContinueInBrowser();
          setView('talk');
        }}
      />
    );
  }

  if (view === 'crisis') {
    const back = returnTo.crisis === 'reply' && entry ? 'reply' : ['settings', 'kept', 'followup'].includes(returnTo.crisis) ? returnTo.crisis : 'talk';
    return <CrisisScreen onBack={() => setView(back)} />;
  }

  const openShare = (from) => {
    setReturnTo((r) => ({ ...r, share: from }));
    setView('share');
  };

  if (view === 'share') {
    return (
      <ShareScreen
        entries={entries}
        onHideQuote={hideQuote}
        onFindSomeone={() => setView('help')}
        onBack={() => setView(returnTo.share)}
      />
    );
  }

  if (view === 'help') return <HelpScreen onBack={() => setView('share')} />;

  if (view === 'kept' && kept) {
    return (
      <KeptScreen
        record={kept.record}
        message={kept.message}
        onTryAgain={() => tryAgain(kept.record)}
        onOpenCrisis={() => openCrisis('link', 'kept')}
        onBack={() => setView('talk')}
      />
    );
  }


  if (view === 'followup' && followUp) {
    return (
      <FollowUpScreen
        followUp={followUp}
        onDone={followUpDone}
        onNotYet={followUpNotYet}
        onOpenCrisis={() => openCrisis('link', 'followup')}
        onBack={() => {
          setFollowUp(null);
          setView('talk');
        }}
      />
    );
  }

  if (view === 'settings') {
    return (
      <SettingsScreen
        stepsOn={stepsOn}
        onToggleSteps={(on) => {
          store.setStepsOn(on);
          setStepsOn(on);
          kv.set('stepsOff', !on).catch(() => {});
        }}
        mood={{ on: moodOn, onChange: changeMoodOn }}
        checkIns={{
          minute: checkInMinute,
          showStep,
          onTurnOn: turnOn,
          onTurnOff: turnOff,
          onChangeTime: changeTime,
          onChangeShowStep: changeShowStep,
        }}
        fullNotes={fullNotes}
        onChangeNotes={(full) => {
          store.setShowFullNotes(full);
          setFullNotes(full);
        }}
        onLookBack={() => openShare('settings')}
        onReadAgain={() => {
          setReturnTo((r) => ({ ...r, disclosure: 'settings' }));
          setView('disclosure');
        }}
        onDeleteEverything={deleteEverything}
        onOpenCrisis={() => openCrisis('link', 'settings')}
        onBack={() => setView('talk')}
      />
    );
  }

  if (view === 'loading') return <LoadingScreen note={loadingNote} />;

  if (view === 'reply' && entry) {
    return (
      <ReplyScreen
        entry={entry}
        stepsOn={stepsOn}
        fullNotes={fullNotes}
        showNudge={showNudge}
        checkIn={{ minute: checkInMinute, showStep, onAsk: checkOnStepTomorrow }}
        mood={
          moodGuess && {
            guess: moodGuess.guess,
            learning: moodGuess.learning,
            answer: entry.mood,
            onShown: countMoodShown,
            onAnswer: answerMood,
            onSkip: skipMood,
          }
        }
        doneMessage={doneMessage}
        showHomeCard={showHomeCard}
        onHomeCardClose={() => setShowHomeCard(false)}
        onStepDone={stepDone}
        onStepNotToday={() => changeEntry({ stepStatus: 'not_today' })}
        onLighter={(value) => changeEntry({ lighter: value })}
        onOpenCrisis={() => openCrisis('link', 'reply')}
        onBack={() => {
          setEntry(null);
          setMoodGuess(null);
          setShowHomeCard(false);
          setView('talk');
        }}
      />
    );
  }

  return (
    <TalkScreen
      recorder={recorder}
      text={text}
      onTextChange={setText}
      onSubmitText={submitText}
      notice={notice}
      onClearNotice={() => showNotice('')}
      onOpenCrisis={() => openCrisis('link', 'talk')}
      onOpenSettings={() => setView('settings')}
      onLookBack={() => openShare('talk')}
      waiting={waiting.length > 0}
      onTryAgain={() => tryAgain(waiting[0])}
      followUp={followUp}
      onFollowUpDone={followUpDone}
      onFollowUpNotYet={followUpNotYet}
      receipt={talkReceipt(entries)}
    />
  );
}
