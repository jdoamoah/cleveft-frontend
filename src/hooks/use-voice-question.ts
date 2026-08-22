import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ApiError, chatApi } from '@/api';

/**
 * A question is seconds long, so it is recorded differently from a lecture.
 *
 * <p>Mono at 16 kHz is the shape every speech recogniser resamples to anyway,
 * and at this length there is nothing to gain by sending more: a ten-second
 * question is around 20 kB, which uploads instantly even on a bad connection —
 * and the student is waiting on it, unlike a lecture that processes in the
 * background.
 *
 * <p>No metering. There is no waveform on this screen; Kofi carries the state.
 */
const QUESTION_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 24000,
  android: {
    ...RecordingPresets.HIGH_QUALITY.android,
    audioSource: 'voice_recognition' as const,
  },
  isMeteringEnabled: false,
};

const FALLBACK_MIME_TYPE = Platform.select({ web: 'audio/webm', default: 'audio/mp4' });

/** Below this, a press was a mistap rather than a question. */
const MIN_QUESTION_MS = 500;

export type VoiceState = 'idle' | 'listening' | 'transcribing';

/**
 * Recording a spoken question and getting the words back.
 *
 * <p>Its own recorder, deliberately separate from the one in
 * `recording-context`. That one holds a lecture that may be running right now,
 * and a student asking Cleveft something mid-class must not stop their own
 * recording to do it. Two recorders, two jobs.
 */
export function useVoiceQuestion({
  onTranscript,
  onError,
}: {
  onTranscript(text: string): void;
  onError(message: string): void;
}) {
  const recorder = useAudioRecorder(QUESTION_OPTIONS);
  const [state, setState] = useState<VoiceState>('idle');
  const startedAt = useRef(0);

  const start = useCallback(async () => {
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) {
      onError('Cleveft needs microphone access to hear your question.');
      return;
    }

    try {
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAt.current = Date.now();
      setState('listening');
    } catch {
      onError('Could not start listening.');
      setState('idle');
    }
  }, [onError, recorder]);

  const stop = useCallback(async () => {
    if (state !== 'listening') {
      return;
    }

    const heldFor = Date.now() - startedAt.current;

    try {
      await recorder.stop();
    } catch {
      setState('idle');
      return;
    }

    // A tap rather than a hold. Nothing was said, so there is nothing to
    // report and nothing worth an error message about.
    if (heldFor < MIN_QUESTION_MS) {
      setState('idle');
      return;
    }

    const uri = recorder.uri;
    if (!uri) {
      setState('idle');
      return;
    }

    setState('transcribing');
    try {
      const { text } = await chatApi.transcribeSpeech({ uri, mimeType: FALLBACK_MIME_TYPE });
      const spoken = text.trim();
      if (spoken) {
        onTranscript(spoken);
      } else {
        // Heard, but nothing intelligible in it. Saying so is kinder than
        // silently doing nothing, which reads as the button being broken.
        onError('I did not catch that.');
      }
    } catch (caught) {
      onError(
        caught instanceof ApiError ? caught.message : 'Could not make out your question.',
      );
    } finally {
      setState('idle');
    }
  }, [onError, onTranscript, recorder, state]);

  return { state, start, stop };
}
