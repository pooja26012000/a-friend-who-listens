// Press-and-hold voice recording with MediaRecorder.
//
// iPhone Safari records audio/mp4. Chrome, Firefox and Android record audio/webm.
// We ask the browser which it supports and send the file with that exact type.
//
// While recording we also measure loudness. If the clip is almost silent it is not sent.

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS, MESSAGES } from './api.js';

const CANDIDATE_TYPES = [
  'audio/webm;codecs=opus', // Chrome, Edge, Firefox, Android
  'audio/webm',
  'audio/mp4', // iPhone and Mac Safari
  'audio/ogg;codecs=opus',
];

// Loudness check. RMS is the average loudness of a 100 ms slice, from 0 (silence) to 1.
// Speech is usually 0.03 to 0.3. A quiet room with noise suppression is under 0.01.
const SAMPLE_MS = 100;
const SPEECH_RMS = 0.015; // a slice louder than this counts as sound
const MIN_SOUND_SLICES = 3; // need at least 0.3 s of sound in the whole clip
const MIN_MEASURED_SLICES = 5; // only judge if we actually measured at least 0.5 s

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

function startLoudnessMeter(ctx, stream) {
  const meter = { measured: 0, loud: 0, timer: null, stop() {} };
  if (!ctx) return meter;
  try {
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    meter.timer = setInterval(() => {
      if (ctx.state !== 'running') return; // e.g. Safari before resume: don't guess
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      meter.measured += 1;
      if (rms > SPEECH_RMS) meter.loud += 1;
    }, SAMPLE_MS);
    meter.stop = () => {
      clearInterval(meter.timer);
      try {
        source.disconnect();
      } catch {
        // already disconnected
      }
    };
  } catch {
    // Loudness is a helper only. If it fails, the Worker still checks the transcript.
  }
  return meter;
}

// onComplete(blob, seconds, hitLimit) after a successful recording.
// onSilent() when the clip was almost silent (not sent).
// onNotice(message, actions) with a friendly message; actions can include 'retry' and 'type'.
export function useRecorder({ onComplete, onSilent, onNotice }) {
  const [state, setState] = useState('idle'); // idle | starting | recording
  const [seconds, setSeconds] = useState(0);

  const pressed = useRef(false);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const ctxRef = useRef(null);
  const meterRef = useRef(null);
  const timerRef = useRef(null);
  const startedAt = useRef(0);
  const hitLimit = useRef(false);
  const callbacks = useRef({ onComplete, onSilent, onNotice });
  callbacks.current = { onComplete, onSilent, onNotice };

  const releaseMic = () => {
    meterRef.current?.stop();
    meterRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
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
      notice(RECORDER_MESSAGES.unsupported, ['type']);
      return;
    }

    // Create the audio context now, while her finger is down: iPhone only allows it during a tap.
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    try {
      ctx = AC ? new AC() : null;
      ctx?.resume?.().catch(() => {});
    } catch {
      ctx = null;
    }

    setState('starting');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch (err) {
      ctx?.close().catch(() => {});
      pressed.current = false;
      setState('idle');
      const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
      notice(denied ? RECORDER_MESSAGES.denied : RECORDER_MESSAGES.noMic, ['type']);
      return;
    }

    // She let go while the permission prompt was showing: don't record yet.
    if (!pressed.current) {
      stream.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      setState('idle');
      notice(RECORDER_MESSAGES.ready);
      return;
    }

    streamRef.current = stream;
    ctxRef.current = ctx;
    const mimeType = pickMimeType();
    let rec;
    try {
      rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      releaseMic();
      pressed.current = false;
      setState('idle');
      notice(RECORDER_MESSAGES.unsupported, ['type']);
      return;
    }
    recorderRef.current = rec;
    const chunks = [];
    hitLimit.current = false;
    const meter = startLoudnessMeter(ctx, stream);
    meterRef.current = meter;

    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    rec.onstop = () => {
      clearInterval(timerRef.current);
      const { measured, loud } = meter;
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
      if (measured >= MIN_MEASURED_SLICES && loud < MIN_SOUND_SLICES) {
        callbacks.current.onSilent();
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
