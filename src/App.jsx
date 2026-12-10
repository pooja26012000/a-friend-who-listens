import { useEffect, useState } from 'react';
import TalkScreen from './components/TalkScreen.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import ReplyScreen from './components/ReplyScreen.jsx';
import { useRecorder, RECORDER_MESSAGES } from './useRecorder.js';
import { sendEntry, LIMITS, MESSAGES } from './api.js';

// Phase 1: nothing is saved. The entry lives in memory until she goes back.
export default function App() {
  const [view, setView] = useState('talk'); // talk | loading | reply
  const [entry, setEntry] = useState(null);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [offerTyping, setOfferTyping] = useState(false);
  const [loadingNote, setLoadingNote] = useState('');

  const showNotice = (message, opts = {}) => {
    setNotice(message);
    setOfferTyping(Boolean(opts.offerTyping));
  };

  const submit = async (payload, meta, note = '') => {
    showNotice('');
    setLoadingNote(note);
    setView('loading');
    try {
      const data = await sendEntry(payload);
      setEntry({ ...data, ...meta });
      if (meta.source === 'text') setText('');
      setView('reply');
    } catch (err) {
      showNotice(err.message || MESSAGES.busy);
      setView('talk');
    }
  };

  const recorder = useRecorder({
    onNotice: showNotice,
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
    submit({ text: trimmed }, { source: 'text' });
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  if (view === 'loading') return <LoadingScreen note={loadingNote} />;

  if (view === 'reply' && entry) {
    return (
      <ReplyScreen
        entry={entry}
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
      showTypeHint={offerTyping}
    />
  );
}
