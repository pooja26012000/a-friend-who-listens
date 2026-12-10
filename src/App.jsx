import { useEffect, useState } from 'react';
import DisclosureScreen from './components/DisclosureScreen.jsx';
import InviteScreen from './components/InviteScreen.jsx';
import TalkScreen from './components/TalkScreen.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import ReplyScreen from './components/ReplyScreen.jsx';
import CrisisScreen from './components/CrisisScreen.jsx';
import SettingsScreen from './components/SettingsScreen.jsx';
import InstallScreen from './components/InstallScreen.jsx';
import { useRecorder, RECORDER_MESSAGES } from './useRecorder.js';
import { sendEntry, reportCrisisShown, LIMITS, MESSAGES } from './api.js';
import { store, isInstalled, askToPersist } from './storage.js';
import { addEntry, updateEntry, getAllEntries, deleteAllEntries } from './db.js';
import { talkReceipt, doneLine } from './receipts.js';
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
  const [view, setView] = useState(firstView); // disclosure | invite | install | talk | loading | reply | crisis | settings
  const [returnTo, setReturnTo] = useState({ crisis: 'talk', disclosure: 'talk' });
  const [code, setCode] = useState(store.getCode);
  const [inviteMessage, setInviteMessage] = useState('');
  const [stepsOn, setStepsOn] = useState(store.stepsOn);
  const [entries, setEntries] = useState([]); // saved history, oldest first
  const [entry, setEntry] = useState(null); // the entry on the Reply screen
  const [doneMessage, setDoneMessage] = useState(null);
  const [showHomeCard, setShowHomeCard] = useState(false);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState(null); // { message, actions }
  const [loadingNote, setLoadingNote] = useState('');

  const refreshEntries = () =>
    getAllEntries()
      .then((all) => {
        setEntries(all);
        return all;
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

  // Save the reply on this phone, then show it.
  const saveAndShow = async (data, meta) => {
    const sort = data.sort || null;
    const record = {
      createdAt: new Date().toISOString(),
      source: meta.source,
      seconds: meta.seconds ?? null,
      transcript: data.transcript,
      reply: data.reply,
      onMind: sort?.on_mind || [],
      maybeDo: sort?.maybe_do || [],
      tinyStep: stepsOn ? sort?.tiny_step || null : null,
      stepStatus: null,
      stepDoneAt: null,
      lighter: null,
    };
    let id = null;
    try {
      id = await addEntry(record);
    } catch {
      // Storage failed (for example private mode): still show the reply.
    }
    const all = await refreshEntries();
    setEntry({ ...record, id });
    setDoneMessage(null);
    if (id !== null) askToPersist();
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
        setEntry(null);
        openCrisis(null, 'talk');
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

  const deleteEverything = async () => {
    try {
      await deleteAllEntries();
    } catch {
      // If the database is already gone there is nothing to delete.
    }
    store.clearAllExceptCode();
    setEntries([]);
    setEntry(null);
    setStepsOn(true);
    setReturnTo({ crisis: 'talk', disclosure: 'talk' });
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
    const back = returnTo.crisis === 'reply' && entry ? 'reply' : returnTo.crisis === 'settings' ? 'settings' : 'talk';
    return <CrisisScreen onBack={() => setView(back)} />;
  }

  if (view === 'settings') {
    return (
      <SettingsScreen
        stepsOn={stepsOn}
        onToggleSteps={(on) => {
          store.setStepsOn(on);
          setStepsOn(on);
        }}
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
      receipt={talkReceipt(entries)}
    />
  );
}
