import { useEffect, useState } from 'react';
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
import { useRecorder, RECORDER_MESSAGES } from './useRecorder.js';
import { sendEntry, reportCrisisShown, LIMITS, MESSAGES } from './api.js';
import { store, isInstalled, askToPersist } from './storage.js';
import { addEntry, updateEntry, getAllEntries, deleteEntry, deleteAllEntries } from './db.js';
import { talkReceipt, doneLine, shouldNudge } from './receipts.js';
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
  const [view, setView] = useState(firstView); // disclosure | invite | install | talk | loading | reply | crisis | settings | share | help | kept
  const [returnTo, setReturnTo] = useState({ crisis: 'talk', disclosure: 'talk', share: 'talk' });
  const [code, setCode] = useState(store.getCode);
  const [inviteMessage, setInviteMessage] = useState('');
  const [stepsOn, setStepsOn] = useState(store.stepsOn);
  const [fullNotes, setFullNotes] = useState(store.showFullNotes);
  const [showNudge, setShowNudge] = useState(false);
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
      const data = await sendEntry(payload, code, { steps: stepsOn });
      if (meta.source === 'text') setText('');

      if (data.status === 'crisis') {
        // Already logged by the Worker. Not saved. No generated text is shown.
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
      await saveAndShow(data, meta);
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
    store.clearAllExceptCode();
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
    const back = returnTo.crisis === 'reply' && entry ? 'reply' : ['settings', 'kept'].includes(returnTo.crisis) ? returnTo.crisis : 'talk';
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

  if (view === 'settings') {
    return (
      <SettingsScreen
        stepsOn={stepsOn}
        onToggleSteps={(on) => {
          store.setStepsOn(on);
          setStepsOn(on);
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
        doneMessage={doneMessage}
        showHomeCard={showHomeCard}
        onHomeCardClose={() => setShowHomeCard(false)}
        onStepDone={stepDone}
        onStepNotToday={() => changeEntry({ stepStatus: 'not_today' })}
        onLighter={(value) => changeEntry({ lighter: value })}
        onOpenCrisis={() => openCrisis('link', 'reply')}
        onBack={() => {
          setEntry(null);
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
      receipt={talkReceipt(entries)}
    />
  );
}
