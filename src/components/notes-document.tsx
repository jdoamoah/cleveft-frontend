import React, { useMemo } from 'react';

import type { KeyConcept, NoteSection } from '@/api/types';
import { escapeHtml, KatexView } from '@/components/katex-view';

/** Labels the note prompt uses to lay a worked example out as steps. */
const LABELLED = /^(Given|Find|Answer|Result|Solution|Working)\s*:\s*(.*)$/i;

/** A line carrying a relation is a formula, whatever else it contains. */
const RELATION = /[=\u2248\u2260\u2264\u2265\u221d\u2192<>]/;

/** Ordinary words, as opposed to symbols, identifiers and numbers. */
const WORD = /^[A-Za-z]{3,}$/;

/**
 * True when the model wrote the maths out rather than wrapping it in LaTeX.
 *
 * <p>Every note taken before the prompt asked for LaTeX is like this, and so is
 * any the model gets lazy about. Those lines still have to read as formulas, so
 * they keep the monospaced panel they had when this screen was native — KaTeX
 * will simply find nothing to do in them.
 *
 * <p>Carrying a relation is not enough on its own. "A Gaussian quadrature rule
 * where the weight function is w(x) = 1" contains an equals sign and is a
 * sentence, and setting a sentence in a monospaced panel makes it unreadable in
 * a way the equals sign never justified. So the line also has to be mostly
 * symbols: three or more ordinary words and it is prose that happens to mention
 * an equation.
 */
function isPlainFormula(line: string): boolean {
  if (!RELATION.test(line) || line.includes('$')) {
    return false;
  }
  const words = line.split(/\s+/).filter((token) => WORD.test(token));
  return words.length < 3;
}

/**
 * A concept's detail, as HTML.
 *
 * <p>Worked examples come back as labelled lines, so a label gets its own
 * column and the values line up down the page instead of stepping in and out
 * with the length of each word. Everything else is a paragraph, and the maths
 * inside it is left alone for KaTeX to find.
 */
function detailHtml(detail: string): string {
  return detail
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const labelled = LABELLED.exec(line);
      if (labelled) {
        const value = escapeHtml(labelled[2]);
        const body = isPlainFormula(labelled[2])
          ? `<span class="plain-formula">${value}</span>`
          : `<span>${value}</span>`;
        return `<div class="step"><span class="step-label">${escapeHtml(
          labelled[1],
        )}</span>${body}</div>`;
      }
      if (isPlainFormula(line)) {
        return `<div class="plain-formula">${escapeHtml(line)}</div>`;
      }
      return `<p>${escapeHtml(line)}</p>`;
    })
    .join('');
}

/**
 * The whole notes tab, typeset.
 *
 * <p>Rendered as one document rather than a screenful of native cards, because
 * the mathematics has to go through KaTeX and KaTeX needs a browser. Doing that
 * per formula would mean a dozen web views on one scrolling page; doing it once
 * means one. The cards are rebuilt in CSS to match the native ones they
 * replace — the same surfaces, radii and accent, read from the live palette so
 * they follow the theme rather than freezing one copy of it.
 *
 * <p>Old lectures still render correctly. KaTeX only transforms what sits
 * between its delimiters, so notes written before the prompt emitted LaTeX come
 * through as the plain text they always were.
 */
export function NotesDocument({
  concepts,
  sections,
}: {
  concepts: KeyConcept[];
  sections: NoteSection[];
}) {
  const body = useMemo(() => {
    const parts: string[] = [];

    if (concepts.length > 0) {
      parts.push('<div class="section-title">Key concepts</div>');
      for (const concept of concepts) {
        const kind = concept.kind
          ? `<span class="kind">${escapeHtml(concept.kind)}</span>`
          : '';
        const term = concept.term ? `<span class="term">${escapeHtml(concept.term)}</span>` : '';
        const detail = concept.detail
          ? `<div class="detail">${detailHtml(concept.detail)}</div>`
          : '';
        parts.push(`<div class="card"><div class="head">${term}${kind}</div>${detail}</div>`);
      }
    }

    if (sections.length > 0) {
      parts.push('<div class="section-title">Lecture notes</div>');
      for (const section of sections) {
        const heading = section.heading
          ? `<div class="heading">${escapeHtml(section.heading)}</div>`
          : '';
        const summary = section.summary
          ? `<div class="summary">${escapeHtml(section.summary)}</div>`
          : '';
        const points = section.points?.length
          ? `<ul>${section.points
              .map((point) => `<li>${escapeHtml(point)}</li>`)
              .join('')}</ul>`
          : '';
        parts.push(`<div class="card">${heading}${summary}${points}</div>`);
      }
    }

    return parts.join('');
  }, [concepts, sections]);

  if (!body) {
    return null;
  }

  return <KatexView body={body} minHeight={200} />;
}
