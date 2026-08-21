import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { lecturesApi } from '@/api';
import type { KeyConcept, Lecture } from '@/api/types';
import { useHaptics } from '@/components/animated/haptics';
import { Card } from '@/components/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/feedback';
import { ScreenHeader } from '@/components/headers';
import { MathText } from '@/components/math-text';
import { NeonButton } from '@/components/neon-button';
import { Screen } from '@/components/screen';
import { useAsync } from '@/hooks/use-async';
import { radius, spacing, typography, useTheme, useThemedStyles, type Palette } from '@/theme';

interface Flashcard {
  id: string;
  /** What the student sees first. */
  prompt: string;
  /** The name of the thing, when the prompt is a half-written formula. */
  hint?: string;
  /** What they are trying to produce. */
  answer: string;
  source: string;
}

/**
 * Turns a key concept into something you have to answer.
 *
 * <p>A formula becomes a cloze: the left of the relation is given and the right
 * is withheld, so the card asks you to produce "V_G − V_S" rather than to
 * nod at it. Everything else is asked by name, because a definition you can
 * state is a definition you know and one you merely recognise is not.
 *
 * <p>That distinction is the whole reason this screen exists next to the
 * quizzes. Multiple choice can be answered by elimination; nothing here can.
 */
function toCard(concept: KeyConcept, source: string, index: number): Flashcard | null {
  const detail = (concept.detail ?? '').trim();
  const term = (concept.term ?? '').trim();
  if (!detail || !term) {
    return null;
  }

  const id = `${source}-${index}`;
  const relationLine = detail.split(/\r?\n/).find((line) => line.includes('='));

  if (relationLine && (concept.kind === 'FORMULA' || concept.kind === 'THEOREM')) {
    const split = relationLine.indexOf('=');
    const left = relationLine.slice(0, split).trim();
    const right = relationLine.slice(split + 1).trim();
    if (left && right) {
      return { id, prompt: `${left} =`, hint: term, answer: right, source };
    }
  }

  return { id, prompt: term, answer: detail, source };
}

/** Fisher-Yates, so an order learned is not an order relied on. */
function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Recall practice over the concepts a lecture or a course actually contained.
 *
 * <p>Cards you fail go to the back of the deck rather than away, so a session
 * ends when everything has been answered once correctly rather than when the
 * cards run out. That is the only scheduling here — proper spaced repetition
 * across days is worth building and is not this.
 */
export default function FlashcardsScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const haptics = useHaptics();

  const params = useLocalSearchParams<{ lectureId?: string; courseCode?: string }>();
  const lectureId = typeof params.lectureId === 'string' ? params.lectureId : null;
  const courseCode = typeof params.courseCode === 'string' ? params.courseCode : null;

  const source = useAsync<Lecture[]>(async () => {
    if (lectureId) {
      return [await lecturesApi.get(lectureId)];
    }
    if (courseCode) {
      // Summaries carry only concept *names*, so each lecture has to be opened
      // for the detail a card is made of. In parallel — a course is a handful.
      const summaries = await lecturesApi.list();
      const mine = summaries.filter(
        (lecture) => lecture.courseCode === courseCode && lecture.status === 'COMPLETED',
      );
      return Promise.all(mine.map((lecture) => lecturesApi.get(lecture.id)));
    }
    return [];
  }, [lectureId, courseCode]);

  const [deck, setDeck] = useState<Flashcard[] | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(0);
  const [missed, setMissed] = useState(0);

  const built = useMemo(() => {
    const lectures = source.data ?? [];
    return shuffle(
      lectures.flatMap((lecture) =>
        (lecture.keyConcepts ?? [])
          .map((concept, index) => toCard(concept, lecture.title, index))
          .filter((card): card is Flashcard => card !== null),
      ),
    );
  }, [source.data]);

  const cards = deck ?? built;
  const current = cards[0];

  const answer = (knewIt: boolean) => {
    if (knewIt) {
      haptics.commit();
      setDone((n) => n + 1);
      setDeck(cards.slice(1));
    } else {
      haptics.miss();
      setMissed((n) => n + 1);
      // To the back, not away. The session is over when you have produced
      // every answer, not when you have seen every card.
      setDeck([...cards.slice(1), cards[0]]);
    }
    setRevealed(false);
  };

  if (source.isLoading && !source.data) {
    return (
      <Screen edges={['top', 'bottom']}>
        <ScreenHeader title="Recall" />
        <LoadingState label="Building your deck…" />
      </Screen>
    );
  }

  if (source.error && !source.data) {
    return (
      <Screen edges={['top', 'bottom']}>
        <ScreenHeader title="Recall" />
        <ErrorState message={source.error} onRetry={source.reload} />
      </Screen>
    );
  }

  if (built.length === 0) {
    return (
      <Screen edges={['top', 'bottom']}>
        <ScreenHeader title="Recall" />
        <EmptyState
          glyph="◇"
          title="Nothing to practise yet"
          message="Cards are made from the formulas and definitions in your notes. Record or import a lecture and they appear here."
        />
      </Screen>
    );
  }

  if (!current) {
    return (
      <Screen edges={['top', 'bottom']}>
        <ScreenHeader title="Recall" />
        <Animated.View entering={FadeIn.duration(280)} style={styles.finished}>
          <Ionicons name="checkmark-circle" size={54} color={colors.accent} />
          <Text style={styles.finishedTitle}>Deck cleared</Text>
          <Text style={styles.finishedBody}>
            {missed === 0
              ? `${done} answered, none missed.`
              : `${done} answered. ${missed} came back around before you had ${
                  missed === 1 ? 'it' : 'them'
                }.`}
          </Text>
          <NeonButton
            label="Go again"
            onPress={() => {
              setDeck(shuffle(built));
              setDone(0);
              setMissed(0);
              setRevealed(false);
            }}
            size="lg"
          />
          <Pressable onPress={() => router.back()} style={styles.leave}>
            <Text style={styles.leaveText}>Done for now</Text>
          </Pressable>
        </Animated.View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <ScreenHeader title="Recall" />

      <View style={styles.body}>
        <Text style={styles.counter}>
          {cards.length} left · {done} answered
        </Text>

        <Card>
          {current.hint ? <Text style={styles.hint}>{current.hint}</Text> : null}
          <MathText detail={current.prompt} />

          {revealed ? (
            <Animated.View entering={FadeIn.duration(200)} style={styles.answer}>
              <View style={styles.rule} />
              <MathText detail={current.answer} />
            </Animated.View>
          ) : null}

          <Text style={styles.source} numberOfLines={1}>
            {current.source}
          </Text>
        </Card>

        {revealed ? (
          <View style={styles.verdict}>
            <Pressable
              onPress={() => answer(false)}
              style={[styles.verdictButton, styles.again]}
              accessibilityRole="button"
            >
              <Ionicons name="refresh" size={17} color={colors.danger} />
              <Text style={[styles.verdictText, { color: colors.danger }]}>Not yet</Text>
            </Pressable>

            <Pressable
              onPress={() => answer(true)}
              style={[styles.verdictButton, styles.got]}
              accessibilityRole="button"
            >
              <Ionicons name="checkmark" size={17} color={colors.accent} />
              <Text style={[styles.verdictText, { color: colors.accent }]}>Got it</Text>
            </Pressable>
          </View>
        ) : (
          <NeonButton
            label="Show answer"
            onPress={() => {
              haptics.tap();
              setRevealed(true);
            }}
            size="lg"
          />
        )}
      </View>
    </Screen>
  );
}

const createStyles = (c: Palette) => StyleSheet.create({
  body: {
    flex: 1,
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  counter: {
    ...typography.caption,
    color: c.textMuted,
  },
  hint: {
    ...typography.caption,
    color: c.textMuted,
    marginBottom: spacing.xs,
  },
  answer: {
    marginTop: spacing.md,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.borderMuted,
    marginBottom: spacing.md,
  },
  source: {
    ...typography.micro,
    color: c.textMuted,
    marginTop: spacing.lg,
  },
  verdict: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  verdictButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  again: {
    backgroundColor: c.dangerSoft,
    borderColor: c.danger,
  },
  got: {
    backgroundColor: c.accentSoft,
    borderColor: c.accent,
  },
  verdictText: {
    ...typography.bodyStrong,
  },
  finished: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  finishedTitle: {
    ...typography.title,
    color: c.text,
  },
  finishedBody: {
    ...typography.body,
    color: c.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  leave: {
    paddingVertical: spacing.sm,
  },
  leaveText: {
    ...typography.bodyStrong,
    color: c.accent,
  },
});
