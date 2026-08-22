import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { radius, spacing, typography, useThemedStyles, type Palette } from '@/theme';

/**
 * Where his beak sits relative to where a new bubble lands.
 *
 * <p>He is pinned bottom-left and the newest bubble settles directly above him,
 * so these are constants rather than something measured — and constants are why
 * every bubble leaves from the same place every time.
 *
 * <p>Derived rather than guessed. React Native scales a view about its own
 * centre, so the offsets have to carry the bubble's centre to his beak: he is
 * 96 points wide at the screen edge, putting his beak around x = 64, while a
 * full-width bubble's centre sits near the middle of the screen. Vertically the
 * gap is his height above the floor against the last bubble's resting place
 * just above it.
 *
 * <p>They are approximations of a layout that varies with screen width, which
 * is fine: the eye reads the arc, not the arithmetic. If the bubble looks like
 * it leaves from his shoulder rather than his beak, these two numbers are the
 * adjustment.
 */
const BEAK_DX = 130;
const BEAK_DY = 110;

/**
 * A sentence flying out of the mascot's beak into its place on the page.
 *
 * <p>Kofi is anchored at the bottom left and the newest bubble lands directly
 * above him, so the journey is always the same short arc: out of his mouth,
 * up and to the right, growing from almost nothing as it goes. That the
 * distance is constant is the point — a travel measured against wherever the
 * bubble happened to land is what produced the earlier versions, which moved
 * things a few pixels and read as a twitch rather than an emergence.
 *
 * <p>It arrives with a little overshoot, because something that settles with
 * momentum reads as said and something that fades in reads as displayed.
 *
 * <p>While its sentence is being spoken the tail points back at him and the
 * surface breathes. When he moves on, the tail retracts: it is no longer coming
 * out of him, it is something he said.
 */
export function SpeechBubble({
  text,
  live,
  newest,
}: {
  text: string;
  /** This is the sentence currently being spoken. */
  live: boolean;
  /** The most recent bubble — the one sitting under his beak. */
  newest: boolean;
}) {
  const styles = useThemedStyles(createStyles);

  const enter = useSharedValue(0);
  useEffect(() => {
    // A beat before it moves. Leaving his beak on the same frame the audio
    // starts reads as coincidence; a fraction later reads as consequence.
    enter.value = withDelay(70, withSpring(1, { damping: 13, stiffness: 130 }));
  }, [enter]);

  const pulse = useSharedValue(0);
  useEffect(() => {
    if (live) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 900, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      );
    } else {
      cancelAnimation(pulse);
      pulse.value = withTiming(0, { duration: 320 });
    }
    return () => cancelAnimation(pulse);
  }, [live, pulse]);

  const away = useDerivedValue(() => 1 - enter.value);

  const shell = useAnimatedStyle(() => ({
    opacity: Math.min(1, enter.value * 2.2),
    transform: [
      // Down and left to his beak, then back. Scaled about its own origin
      // rather than the centre, so it grows outward from him instead of
      // inflating in place.
      { translateX: away.value * -BEAK_DX },
      { translateY: away.value * BEAK_DY },
      { scale: 0.18 + enter.value * 0.82 },
      // A slight tilt on the way out, gone by the time it lands. Pure
      // translation reads mechanical; a few degrees of rotation is what makes
      // it look thrown rather than slid.
      { rotate: `${away.value * -7}deg` },
    ],
  }));

  const glow = useAnimatedStyle(() => ({ opacity: pulse.value * 0.55 }));

  const tail = useAnimatedStyle(() => ({
    opacity: enter.value * (newest ? 1 : 0),
    transform: [{ scale: 0.6 + enter.value * 0.4 }],
  }));

  return (
    // The layout transition is what makes room: when a new bubble appears above
    // it, this one slides down rather than jumping.
    <Animated.View style={[styles.wrap, shell]} layout={LinearTransition.springify().damping(18)}>
      {newest ? <Animated.View style={[styles.tail, tail]} /> : null}

      <View>
        <Animated.View style={[styles.glow, glow]} pointerEvents="none" />
        <Animated.View style={[styles.bubble, live && styles.bubbleLive]}>
          <Text style={styles.text}>{text}</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const createStyles = (c: Palette) => StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
  },
  tail: {
    // A small square rotated to a diamond, half-hidden behind the bubble —
    // cheaper and crisper than an SVG triangle at this size.
    width: 14,
    height: 14,
    marginLeft: spacing.xl,
    marginBottom: -7,
    transform: [{ rotate: '45deg' }],
    backgroundColor: c.accentSoft,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderColor: c.accent,
  },
  glow: {
    // Written out rather than spread from StyleSheet.absoluteFillObject, which
    // React Native no longer declares on the StyleSheet type.
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.lg,
    backgroundColor: c.accent,
  },
  bubble: {
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.borderMuted,
  },
  bubbleLive: {
    backgroundColor: c.accentSoft,
    borderColor: c.accent,
  },
  text: {
    ...typography.body,
    color: c.text,
    lineHeight: 22,
  },
});
