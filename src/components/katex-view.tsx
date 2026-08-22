import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { typography, useTheme } from '@/theme';

/**
 * KaTeX, from a CDN rather than bundled.
 *
 * <p>KaTeX needs its own fonts to render at all — without them every formula
 * falls back to the system face and the layout it went to the trouble of
 * computing is wasted. Bundling stylesheet and fonts adds most of a megabyte to
 * a mobile bundle for a screen that already cannot open without the network,
 * since the lecture it renders is fetched.
 */
const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist';

/** Delimiters the note prompt is told to emit. */
const DELIMITERS = `[
  {left: '$$', right: '$$', display: true},
  {left: '$', right: '$', display: false}
]`;

/**
 * Escapes for HTML without touching what LaTeX needs.
 *
 * <p>Only the three characters that can end an element or begin an entity. A
 * backslash, a brace and a caret all mean something to TeX and nothing to the
 * parser, so they are left exactly as the model wrote them.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * A web view that exists solely to typeset mathematics.
 *
 * <p>Everything else in Cleveft is native. This is not, because a fraction is
 * two-dimensional: a numerator sits above a denominator with a rule between
 * them, and an integral's limits sit above and below its sign. React Native
 * lays out text in one dimension and has no notion of either, so a formula
 * written for it can only ever be flattened — `(a - b) / (c - d)` where the
 * lecturer wrote a fraction. KaTeX does the typesetting properly, and a web
 * view is the only place it can run.
 *
 * <p>One of these per screenful, never one per formula. A dozen web views on a
 * scrolling page is a dozen browser instances, and Android feels every one.
 * Callers pass an entire document's worth of HTML and get a single view back.
 *
 * <p>It reports its own height, because a web view has no intrinsic size and
 * would otherwise collapse or scroll independently inside the page it sits in.
 */
export function KatexView({ body, minHeight = 40 }: { body: string; minHeight?: number }) {
  const { colors } = useTheme();
  const [height, setHeight] = useState(minHeight);

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="${KATEX}/katex.min.css">
<style>
  :root { color-scheme: ${colors.text === '#FFFFFF' ? 'dark' : 'light'}; }
  html, body {
    margin: 0; padding: 0;
    background: transparent;
    color: ${colors.text};
    font-family: -apple-system, Roboto, "Segoe UI", sans-serif;
    font-size: ${typography.body.fontSize ?? 15}px;
    line-height: 1.55;
    -webkit-text-size-adjust: 100%;
  }
  .card {
    background: ${colors.surface};
    border: 1px solid ${colors.borderMuted};
    border-radius: 16px;
    padding: 16px 18px;
    margin-bottom: 12px;
  }
  /* A row, not a float. Floated, the badge threads itself through the
     wrapping lines of a long title instead of sitting beside it. */
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .term { color: ${colors.accent}; font-weight: 600; font-size: 16px; flex: 1; }
  .kind {
    flex: none; white-space: nowrap; margin-top: 2px;
    font-size: 11px; letter-spacing: .4px;
    color: ${colors.accent}; background: ${colors.accentSoft};
    border-radius: 999px; padding: 3px 10px;
  }
  /* A formula the model wrote as plain text — every note taken before the
     prompt asked for LaTeX, and any the model fails to wrap. It still has to
     look like a formula rather than a sentence, so it keeps the monospaced
     panel it had natively. It wraps rather than scrolling sideways — a
     formula continued on a second line is readable, and one cut off at the
     edge of the screen is not. */
  .plain-formula {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    color: ${colors.accent};
    background: ${colors.surfaceSunken};
    border-radius: 10px;
    padding: 9px 12px;
    margin: 9px 0;
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }
  .heading { font-weight: 600; font-size: 16px; margin-bottom: 6px; }
  .summary { color: ${colors.textSecondary}; margin-bottom: 8px; }
  ul { margin: 8px 0 0; padding-left: 18px; }
  li { margin-bottom: 4px; }
  .section-title {
    color: ${colors.textMuted};
    font-size: 12px; letter-spacing: .6px; text-transform: uppercase;
    margin: 18px 0 10px;
  }
  .step { display: flex; gap: 10px; margin: 4px 0; }
  .step-label { color: ${colors.textMuted}; font-size: 13px; min-width: 58px; }
  .detail { margin-top: 8px; }
  /* A display formula gets room and scrolls sideways rather than wrapping,
     because a broken formula is worse than one you have to nudge. */
  .katex-display { margin: 10px 0; overflow-x: auto; overflow-y: hidden; }
</style>
</head>
<body>
<div id="root">${body}</div>
<script defer src="${KATEX}/katex.min.js"></script>
<script defer src="${KATEX}/contrib/auto-render.min.js"></script>
<script>
  function report() {
    var h = document.getElementById('root').getBoundingClientRect().height;
    window.ReactNativeWebView.postMessage(String(Math.ceil(h)));
  }
  window.addEventListener('load', function () {
    try {
      renderMathInElement(document.getElementById('root'), {
        delimiters: ${DELIMITERS},
        // A formula the model wrote badly should appear as the text it wrote,
        // not stop the rest of the page from rendering.
        throwOnError: false
      });
    } catch (e) {}
    report();
    // Fonts land after load and change every line's height.
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(report); }
    setTimeout(report, 600);
  });
</script>
</body>
</html>`;

  return (
    <View style={[styles.wrap, { height }]}>
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={styles.web}
        // Transparent, so the page behind shows through and the view is not a
        // white rectangle in a dark theme.
        backgroundColor="transparent"
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
        androidLayerType="hardware"
        onMessage={(event) => {
          const measured = Number(event.nativeEvent.data);
          if (Number.isFinite(measured) && measured > 0) {
            setHeight(Math.max(minHeight, measured));
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    overflow: 'hidden',
  },
  web: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
