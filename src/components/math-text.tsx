import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { spacing, radius, typography, useThemedStyles, type Palette } from '@/theme';

/** Labels the note prompt uses to lay out a worked example. */
const LABELS = ['Given', 'Find', 'Answer', 'Result', 'Solution', 'Working'];
const LABELLED = new RegExp(`^(${LABELS.join('|')})\\s*:\\s*(.*)$`, 'i');

/** A line carrying a relation is a formula, whatever else it contains. */
const RELATION = /[=≈≠≤≥<>∝→]/;

type Line =
  | { kind: 'label'; label: string; body: string; formula: boolean }
  | { kind: 'formula'; text: string }
  | { kind: 'prose'; text: string };

function read(detail: string): Line[] {
  return detail
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((text): Line => {
      const labelled = LABELLED.exec(text);
      if (labelled) {
        return {
          kind: 'label',
          label: labelled[1],
          body: labelled[2],
          formula: RELATION.test(labelled[2]),
        };
      }
      return RELATION.test(text) ? { kind: 'formula', text } : { kind: 'prose', text };
    });
}

/**
 * Note text where the mathematics is allowed to look like mathematics.
 *
 * <p>A formula set in the same face and the same flow as the sentence around it
 * reads as a sentence — which is how a derivation ends up looking like an
 * anecdote about a derivation. Lines carrying a relation are pulled out, set in
 * a monospaced face so that symbols align and a subscript is not mistaken for
 * the next word, and given room to be looked at rather than read past.
 *
 * <p>Labelled lines — Given, Find, Answer — come from the note prompt, which
 * asks for worked examples as a procedure. Rendering the label distinctly is
 * what turns four sentences into four steps.
 *
 * <p>Deliberately not a LaTeX engine. Real typesetting means KaTeX in a web view
 * and a notes screen rebuilt as an HTML document; almost all of what makes a
 * plain-text formula look amateur is notation the model can simply emit
 * correctly — Ω rather than "k-ohm", − rather than a hyphen — and layout, which
 * is this.
 */
export function MathText({ detail, style }: { detail: string; style?: object }) {
  const styles = useThemedStyles(createStyles);
  const lines = useMemo(() => read(detail), [detail]);

  // Nothing structured in it — one paragraph, as before.
  if (lines.length === 1 && lines[0].kind === 'prose') {
    return <Text style={[styles.prose, style]}>{lines[0].text}</Text>;
  }

  return (
    <View style={styles.block}>
      {lines.map((line, index) => {
        if (line.kind === 'formula') {
          return (
            <Text key={index} style={styles.formula}>
              {line.text}
            </Text>
          );
        }

        if (line.kind === 'label') {
          return (
            <View key={index} style={styles.step}>
              <Text style={styles.label}>{line.label}</Text>
              <Text style={[line.formula ? styles.formulaInline : styles.prose, styles.stepBody]}>
                {line.body}
              </Text>
            </View>
          );
        }

        return (
          <Text key={index} style={[styles.prose, style]}>
            {line.text}
          </Text>
        );
      })}
    </View>
  );
}

const createStyles = (c: Palette) => StyleSheet.create({
  block: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  prose: {
    ...typography.body,
    color: c.text,
  },
  formula: {
    ...typography.body,
    fontFamily: 'monospace',
    color: c.accent,
    backgroundColor: c.surfaceSunken,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    // Formulas are read left to right and never wrap gracefully, so they get
    // their own line rather than being squeezed beside a label.
    alignSelf: 'flex-start',
  },
  formulaInline: {
    ...typography.body,
    fontFamily: 'monospace',
    color: c.accent,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  label: {
    ...typography.caption,
    color: c.textMuted,
    fontWeight: '600',
    // Fixed, so the values line up down the left edge instead of stepping in
    // and out with the length of each label.
    width: 58,
    paddingTop: 2,
  },
  stepBody: {
    flex: 1,
  },
});
