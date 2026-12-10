import { useEffect, useState } from 'react';
import DisclosureScreen from './components/DisclosureScreen.jsx';
import InviteScreen from './components/InviteScreen.jsx';
import TalkScreen from './components/TalkScreen.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import ReplyScreen from './components/ReplyScreen.jsx';
import CrisisScreen from './components/CrisisScreen.jsx';
import { useRecorder, RECORDER_MESSAGES } from './useRecorder.js';
import { sendEntry, reportCrisisShown, LIMITS, MESSAGES } from './api.js';
import { store } from './storage.js';
import { layerA } from '../shared/crisis.js';

function firstView() {
  if (!store.hasAcceptedDisclosure()) return 'disclosure';
  if (!store.getCode()) return 'invite';
  return 'talk';
}

// Nothing she says is saved. The entry lives in memory until she goes back.
export default function App() {
  const [view, setView] = useState(firstView); // disclosure | invite | talk | loading | reply | crisis
  const [crisisReturn, setCrisisReturn] = useState('talk');
  const [code, setCode] = useState(store.getCode);
  const [inviteMessage, setInviteMessage] = useState('');
  const [entry, setEntry] = useState(null);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState(null); // { message, actions }
  const [loadingNote, setLoadingNote] = useState('');

  const showNotice = (message, actions = []) => setNotice(message ? { message, actions } : null);
  const showSilence = () => showNotice(MESSAGES.silence, ['retry', 'type']);

  // Show the crisis screen. `layer` is only for the content-free event log.
  const openCrisis = (layer, returnTo) => {
    if (layer) reportCrisisShown(layer, code);
    setCrisisReturn(returnTo);
    setView('crisis');
  };

  const submit = async (payload, meta, note = '') => {
    showNotice('');
    setLoadingNote(note);
    setView('loading');
    try {
      const data = await sendEntry(payload, code);
      if (meta.source === 'text') setText('');

      if (data.status === 'crisis') {
        // Already logged by the Worker. No generated text is shown.
        setEntry(null);
        openCrisis(null, 'talk');
        return;
      }
      if (data.status === 'silence') {
        showSilence();
        setView('talk');
        return;
      }
      setEntry({ transcript: data.transcript, reply: data.reply, ...meta });
      setView('reply');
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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  if (view === 'disclosure') {
    return (
      <DisclosureScreen
        onAccept={() => {
          store.acceptDisclosure();
          setView(store.getCode() ? 'talk' : 'invite');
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
          setView('talk');
        }}
      />
    );
  }

  if (view === 'crisis') {
    return <CrisisScreen onBack={() => setView(crisisReturn === 'reply' && entry ? 'reply' : 'talk')} />;
  }

  if (view === 'loading') return <LoadingScreen note={loadingNote} />;

  if (view === 'reply' && entry) {
    return (
      <ReplyScreen
        entry={entry}
        onOpenCrisis={() => openCrisis('link', 'reply')}
        onBack={() => {
          setEntry(null);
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
    />
  );
}
