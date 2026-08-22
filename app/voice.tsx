import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { ApiError, chatApi } from '@/api';
import { useHaptics } from '@/components/animated/haptics';
import { Kofi, type KofiMood } from '@/components/kofi';
import { Screen } from '@/components/screen';
import { SpeechBubble } from '@/components/speech-bubble';
import { useSpokenAnswer } from '@/hooks/use-spoken-answer';
import { useVoiceQuestion } from '@/hooks/use-voice-question';
import { useFeedback } from '@/state/feedback-context';
import { radius, spacing, typography, useTheme, useThemedStyles, type Palette } from '@/theme';

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';

const PROMPT: Record<Phase, string> = {
  idle: 'Hold to ask',
  listening: 'Listening…',
  thinking: 'Looking through your lectures…',
  speaking: 'Tap anywhere to stop',
};

/**
 * Talking to Kofi.
 *
 * <p>A microphone tucked into the chat composer is dictation, not conversation:
 * you are still looking at a text field. This is the other thing — the screen
 * goes over to the bird, he listens, he thinks, and then he answers a sentence
 * at a time, each one arriving from his beak as he says it.
 *
 * <p>That last part is the whole design. An answer that appears all at once
 * while a voice reads it is two things happening near each other; an answer
 * built one bubble per utterance is one thing happening. It costs nothing but
 * ordering — speak sentence by sentence, reveal each as its own utterance
 * starts — and it is the difference between a talking app and an app with
 * text-to-speech bolted on.
 */
export default function VoiceScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const haptics = useHaptics();
  const { voice } = useFeedback();

  const params = useLocalSearchParams<{ conversationId?: string; lectureId?: string }>();
  const lectureId = typeof params.lectureId === 'string' ? params.lectureId : undefined;

  const [conversationId, setConversationId] = useState<string | undefined>(
    typeof params.conversationId === 'string' ? params.conversationId : undefined,
  );
  const [question, setQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);

  const scrollRef = useRef<ScrollView>(null);

  const answer = useSpokenAnswer({ rate: voice.rate, voiceId: voice.id ?? undefined });

  const ask = useCallback(
    async (spoken: string) => {
      answer.reset();
      setQuestion(spoken);
      setError(null);
      setThinking(true);

      try {
        const response = await chatApi.ask({
          question: spoken,
          conversationId,
          lectureId,
          // Composed for the ear from the start. Stripping markup afterwards
          // leaves the structure of written prose behind, and a formula read
          // symbol by symbol is unfollowable however cleanly it is stripped.
          spoken: true,
        });
        setConversationId(response.conversationId);
        setThinking(false);
        answer.start(response.answer);
      } catch (caught) {
        setThinking(false);
        setError(caught instanceof ApiError ? caught.message : 'Could not get an answer.');
      }
    },
    [answer, conversationId, lectureId],
  );

  const { state, start, stop } = useVoiceQuestion({
    onTranscript: (text) => void ask(text),
    onError: setError,
  });

  // The newest bubble has to land in the same place every time, because that
  // place is what the flight from his beak is measured against.
  useEffect(() => {
    if (answer.shown.length > 0) {
      scrollRef.current?.scrollToEnd({ animated: true });
    }
  }, [answer.shown.length]);

  const phase: Phase = state === 'listening'
    ? 'listening'
    : state === 'transcribing' || thinking
      ? 'thinking'
      : answer.speaking
        ? 'speaking'
        : 'idle';

  const mood: KofiMood = phase === 'listening'
    ? 'listening'
    : phase === 'thinking'
      ? 'thinking'
      : phase === 'speaking'
        ? 'speaking'
        : 'idle';

  // A ring that breathes while he listens, so the button is visibly live
  // rather than merely held.
  const halo = useSharedValue(0);
  useEffect(() => {
    if (phase === 'listening') {
      halo.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 780, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.35, { duration: 780, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      );
    } else {
      cancelAnimation(halo);
      halo.value = withTiming(0, { duration: 220 });
    }
    return () => cancelAnimation(halo);
  }, [phase, halo]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: halo.value * 0.5,
    transform: [{ scale: 1 + halo.value * 0.22 }],
  }));

  const press = useSharedValue(0);
  const buttonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - press.value * 0.06 }],
  }));

  const busy = phase === 'thinking';

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable
          onPress={() => {
            answer.stop();
            router.back();
          }}
          hitSlop={12}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Close voice chat"
        >
          <Ionicons name="chevron-down" size={22} color={colors.text} />
        </Pressable>
      </View>

      {/* Tapping anywhere silences him. Waiting out an answer you no longer
          want is the most irritating thing a talking interface can do — and
          what he has not said simply never appears. */}
      <Pressable
        style={styles.stage}
        onPress={answer.speaking ? answer.stop : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.thread}
          contentContainerStyle={styles.threadContent}
          showsVerticalScrollIndicator={false}
        >
          {question ? (
            <Animated.View entering={FadeIn.duration(200)}>
              <Text style={styles.youSaid}>{question}</Text>
            </Animated.View>
          ) : null}

          {/* In the order he says them, and scrolled so the newest always lands
              in the same spot — just above his head. That is what keeps the
              flight from his beak short and identical every time. */}
          {answer.shown.map((piece, index) => (
            <SpeechBubble
              key={index}
              text={piece}
              live={index === answer.speakingIndex}
              newest={index === answer.shown.length - 1}
            />
          ))}

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>
      </Pressable>

      {/* He stands on the floor of the screen, at the left, and everything he
          says comes out of him and rises into the column above. Centred at the
          top he was a picture with a transcript underneath; down here he is the
          one doing the talking. */}
      <View style={styles.floor}>
        <Kofi mood={mood} size={96} />
        <Text style={styles.prompt}>{PROMPT[phase]}</Text>
      </View>

      <View style={styles.dock}>
        <Animated.View style={[styles.halo, haloStyle]} pointerEvents="none" />

        <Animated.View style={buttonStyle}>
          <Pressable
            disabled={busy}
            onPressIn={() => {
              if (busy) {
                return;
              }
              haptics.tap();
              answer.stop();
              press.value = withSpring(1, { damping: 18, stiffness: 260 });
              void start();
            }}
            onPressOut={() => {
              press.value = withSpring(0, { damping: 18, stiffness: 260 });
              void stop();
            }}
            style={[styles.mic, phase === 'listening' && styles.micLive, busy && styles.micBusy]}
            accessibilityRole="button"
            accessibilityLabel="Hold to ask a question"
          >
            <Ionicons
              name={phase === 'listening' ? 'mic' : 'mic-outline'}
              size={30}
              color={phase === 'listening' ? colors.textOnAccent : colors.onFillPrimary}
            />
          </Pressable>
        </Animated.View>
      </View>
    </Screen>
  );
}

const createStyles = (c: Palette) => StyleSheet.create({
  top: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  close: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.surface,
  },
  stage: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  floor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  prompt: {
    ...typography.bodyStrong,
    color: c.textSecondary,
    flex: 1,
  },
  thread: {
    alignSelf: 'stretch',
  },
  threadContent: {
    gap: spacing.md,
    paddingBottom: spacing.md,
    // Room at the top so the first bubble has somewhere to rise into rather
    // than being clipped by the edge of the view on its way up.
    paddingTop: spacing.xl,
  },
  youSaid: {
    ...typography.body,
    color: c.textMuted,
    textAlign: 'center',
    fontStyle: 'italic',
    marginBottom: spacing.sm,
  },
  error: {
    ...typography.caption,
    color: c.danger,
    textAlign: 'center',
  },
  dock: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: spacing.xl,
    paddingTop: spacing.md,
  },
  halo: {
    position: 'absolute',
    width: 86,
    height: 86,
    borderRadius: radius.pill,
    backgroundColor: c.accent,
  },
  mic: {
    width: 74,
    height: 74,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.fillPrimary,
  },
  micLive: {
    backgroundColor: c.accent,
  },
  micBusy: {
    opacity: 0.5,
  },
});
