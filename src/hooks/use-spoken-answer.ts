import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';

import { speakable } from '@/lib/speakable';

/** Matches the mascot's speech elsewhere in the app. */
const PITCH = 1.42;

/**
 * A fragment this short is a clause, not a thought — "Yes, exactly." earns no
 * bubble of its own and is folded into the sentence it belongs with.
 */
const MIN_PIECE = 45;

/**
 * Roughly how long a sentence takes to say, in milliseconds.
 *
 * <p>A safety net, not a timing source. Android's TTS does not always fire
 * `onDone` — a known and long-standing gap — and without a fallback one missed
 * callback would strand the answer half-revealed with no way forward.
 *
 * <p>Deliberately far too long. A fallback that fires early cuts a sentence off
 * mid-word and starts the next one over it; one that fires late costs a pause
 * nobody notices. The asymmetry is the whole reason for the padding.
 */
function estimateMs(sentence: string, rate: number): number {
  const words = sentence.split(/\s+/).length;
  return Math.max(2500, (words / (2.2 * rate)) * 1000 + 2500);
}

/**
 * Splits an answer into the pieces it will be spoken and shown in.
 *
 * <p>Sentence boundaries, then short fragments folded backwards. Decimals and
 * the initials in "e.g." would each otherwise start a new bubble, and a bubble
 * containing "g." is worse than no bubbles at all.
 */
export function intoPieces(answer: string): string[] {
  const rough = answer
    .split(/(?<=[.!?])\s+(?=[A-Z"'(])/)
    .map((piece) => piece.trim())
    .filter(Boolean);

  const pieces: string[] = [];
  for (const piece of rough) {
    const previous = pieces[pieces.length - 1];
    if (previous && (piece.length < MIN_PIECE || previous.length < MIN_PIECE)) {
      pieces[pieces.length - 1] = `${previous} ${piece}`;
    } else {
      pieces.push(piece);
    }
  }
  return pieces;
}

/**
 * An answer arriving the way it is said.
 *
 * <p>The whole point is that the picture and the voice are one event rather
 * than two that run alongside each other and drift. So the answer is spoken one
 * sentence per utterance, and each sentence is revealed as its own utterance
 * begins — not on a timer that happens to look about right, which is what makes
 * this kind of thing feel fake the moment a sentence runs long.
 *
 * <p>Stopping is immediate and final: what has not been said does not appear.
 * Bubbles for sentences the student cut off would be claiming he said things he
 * did not.
 */
export function useSpokenAnswer({ rate, voiceId }: { rate: number; voiceId?: string }) {
  /** Every piece of the answer, in order. */
  const [pieces, setPieces] = useState<string[]>([]);
  /** How many have been said, and so how many are on screen. */
  const [revealed, setRevealed] = useState(0);
  const [speakingIndex, setSpeakingIndex] = useState(-1);

  const queue = useRef<string[]>([]);
  const cursor = useRef(0);
  const guard = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * Rises on every stop and every new answer, so a callback belonging to an
   * utterance that has since been abandoned cannot advance the current one.
   * Without it, cutting Kofi off and immediately asking again gets the two
   * answers interleaved.
   */
  const run = useRef(0);

  const clearGuard = () => {
    if (guard.current) {
      clearTimeout(guard.current);
      guard.current = null;
    }
  };

  const stop = useCallback(() => {
    run.current += 1;
    clearGuard();
    Speech.stop();
    queue.current = [];
    setSpeakingIndex(-1);
  }, []);

  const speakFrom = useCallback(
    (index: number, forRun: number) => {
      if (forRun !== run.current) {
        return;
      }

      const sentence = queue.current[index];
      if (!sentence) {
        setSpeakingIndex(-1);
        return;
      }

      // Revealed before the first syllable, so the bubble is arriving as he
      // starts rather than after he has begun.
      setRevealed(index + 1);
      setSpeakingIndex(index);

      /*
       * Once, whichever arrives first.
       *
       * Both the real callback and the fallback timer call this, and on Android
       * both can arrive: the timer fires because `onDone` was late, and then
       * `onDone` turns up anyway. Without this latch that advances twice, which
       * speaks and reveals the next sentence twice over — every duplicate
       * bubble came from here.
       */
      let advanced = false;
      const advance = () => {
        if (advanced || forRun !== run.current) {
          return;
        }
        advanced = true;
        clearGuard();
        cursor.current = index + 1;
        speakFrom(index + 1, forRun);
      };

      clearGuard();
      guard.current = setTimeout(advance, estimateMs(sentence, rate));

      Speech.speak(sentence, {
        rate,
        pitch: PITCH,
        voice: voiceId,
        onDone: advance,
        onStopped: () => clearGuard(),
        onError: advance,
      });
    },
    [rate, voiceId],
  );

  /** Begins an answer: splits it, then speaks and reveals it piece by piece. */
  const start = useCallback(
    (answer: string) => {
      stop();

      const spoken = intoPieces(speakable(answer));
      setPieces(spoken);
      setRevealed(0);
      cursor.current = 0;
      queue.current = spoken;

      if (spoken.length === 0) {
        return;
      }

      run.current += 1;
      speakFrom(0, run.current);
    },
    [speakFrom, stop],
  );

  /** Drops everything, including what is already on screen. */
  const reset = useCallback(() => {
    stop();
    setPieces([]);
    setRevealed(0);
  }, [stop]);

  useEffect(() => () => {
    run.current += 1;
    clearGuard();
    Speech.stop();
  }, []);

  return {
    /** Only the pieces actually said. */
    shown: pieces.slice(0, revealed),
    /** Which of those is being said right now, or -1. */
    speakingIndex,
    speaking: speakingIndex >= 0,
    start,
    stop,
    reset,
  };
}
