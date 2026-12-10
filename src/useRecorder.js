// Press-and-hold voice recording with MediaRecorder.
//
// iPhone Safari records audio/mp4. Chrome, Firefox and Android record audio/webm.
// We ask the browser which it supports and send the file with that exact type.

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS, MESSAGES } from './api.js';

const CANDIDATE_TYPES = [
  'audio/webm;codecs=opus', // Chrome, Edge, Firefox, Android
  'audio/webm',
  'audio/mp4', // iPhone and Mac Safari
  'audio/ogg;codecs=opus',
];

export function pickMimeType() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  return CANDIDATE_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

export const RECORDER_MESSAGES = {
  denied: "That's okay. Your microphone is off for this page, so you can type instead. You can turn it on in your browser or phone settings.",
  unsupported: "This browser can't record here, but you can type instead.",
  noMic: "I couldn't reach your microphone just now. You can try again, or type instead.",
  ready: 'Thanks. Now press and hold the button while you talk, and let go when you are done.',
  tooShort: 'Keep holding the button while you talk, then let go to send.',
  limit: "That's 3 minutes, the most I can take in one go. Sending what you said.",
};

// onComplete(blob, seconds) is called after a successful recording.
// onNotice(message, { offerTyping }) is called with a friendly message.
export function useRecorder({ onComplete, onNotice }) {
  const [state, setState] = useState('idle'); // idle | starting | recording
  const [seconds, setSeconds] = useState(0);

  const pressed = useRef(false);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const startedAt = useRef(0);
  const hitLimit = useRef(false);
  const callbacks = useRef({ onComplete, onNotice });
  callbacks.current = { onComplete, onNotice };

  const releaseMic = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const stop = useCallback(() => {
    pressed.current = false;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
  }, []);

  const start = useCallback(async () => {
    if (state !== 'idle' || pressed.current) return;
    pressed.current = true;
    const notice = callbacks.current.onNotice;
    notice('');

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      pressed.current = false;
      notice(RECORDER_MESSAGES.unsupported, { offerTyping: true });
      return;
    }

    setState('starting');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch (err) {
      pressed.current = false;
      setState('idle');
      const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
      notice(denied ? RECORDER_MESSAGES.denied : RECORDER_MESSAGES.noMic, { offerTyping: true });
      return;
    }

    // She let go while the permission prompt was showing: don't record yet.
    if (!pressed.current) {
      stream.getTracks().forEach((t) => t.stop());
      setState('idle');
      notice(RECORDER_MESSAGES.ready);
      return;
    }

    streamRef.current = stream;
    const mimeType = pickMimeType();
    let rec;
    try {
      rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      releaseMic();
      pressed.current = false;
      setState('idle');
      notice(RECORDER_MESSAGES.unsupported, { offerTyping: true });
      return;
    }
    recorderRef.current = rec;
    const chunks = [];
    hitLimit.current = false;

    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    rec.onstop = () => {
      clearInterval(timerRef.current);
      releaseMic(); // turn the mic off as soon as she stops
      recorderRef.current = null;
      const elapsed = (performance.now() - startedAt.current) / 1000;
      setState('idle');
      setSeconds(0);

      const type = (rec.mimeType || mimeType || 'audio/webm').split(';')[0];
      const blob = new Blob(chunks, { type });

      if (elapsed < 1 || blob.size === 0) {
        callbacks.current.onNotice(RECORDER_MESSAGES.tooShort);
        return;
      }
      if (blob.size > LIMITS.maxAudioBytes) {
        callbacks.current.onNotice(MESSAGES.tooBigAudio);
        return;
      }
      callbacks.current.onComplete(blob, Math.min(elapsed, LIMITS.maxAudioSeconds), hitLimit.current);
    };

    // A timeslice makes Safari hand over data regularly instead of only at the end.
    rec.start(1000);
    startedAt.current = performance.now();
    setSeconds(0);
    setState('recording');

    timerRef.current = setInterval(() => {
      const elapsed = (performance.now() - startedAt.current) / 1000;
      setSeconds(elapsed);
      if (elapsed >= LIMITS.maxAudioSeconds) {
        hitLimit.current = true;
        stop();
      }
    }, 250);
  }, [state, stop]);

  // If the screen goes away mid-recording, stop everything.
  useEffect(
    () => () => {
      clearInterval(timerRef.current);
      const rec = recorderRef.current;
      if (rec) {
        rec.onstop = null;
        if (rec.state !== 'inactive') rec.stop();
      }
      releaseMic();
    },
    []
  );

  return { state, seconds, start, stop };
}
