/**
 * Turning an answer into something worth hearing.
 *
 * <p>An answer is written to be read. It arrives with headings, bullet markers,
 * bold runs, backticks, citation markers and LaTeX — furniture for the eye,
 * every piece of which a speech synthesiser will pronounce. "Hash hash hash
 * three, asterisk, asterisk asterisk First-Order" is not a sentence anyone can
 * follow, and it is the specific failure that makes a read-aloud feature feel
 * unfinished.
 *
 * <p>So the punctuation of layout is removed and the punctuation of speech is
 * put in its place: a heading becomes a sentence, a bullet becomes a pause, a
 * paragraph break becomes a full stop. What is left is prose.
 *
 * <p>Formulas are the exception, because they are content rather than
 * furniture. Simple ones become the words a lecturer would use; anything with
 * structure a sentence cannot carry is skipped in favour of pointing at the
 * screen. Reading a formula wrongly to someone revising is worse than declining
 * to read it.
 */

/** Symbols with an unambiguous spoken name. */
const WORDS: [RegExp, string][] = [
  [/\\times/g, ' times '],
  [/\\div/g, ' divided by '],
  [/\\pm/g, ' plus or minus '],
  [/\\approx/g, ' approximately '],
  [/\\neq/g, ' is not equal to '],
  [/\\leq/g, ' is less than or equal to '],
  [/\\geq/g, ' is greater than or equal to '],
  [/\\cdot/g, ' times '],
  [/\\infty/g, ' infinity '],
  [/\\Omega/g, ' ohms '],
  [/\\Delta/g, ' delta '],
  [/\\alpha/g, ' alpha '],
  [/\\beta/g, ' beta '],
  [/\\theta/g, ' theta '],
  [/\\lambda/g, ' lambda '],
  [/\\mu/g, ' micro '],
  [/\\pi/g, ' pi '],
  [/\\omega/g, ' omega '],
  [/\\,/g, ' '],
  [/\\;/g, ' '],
  [/\\!/g, ''],
  [/\\left/g, ''],
  [/\\right/g, ''],
  [/\\text\{([^{}]*)\}/g, ' $1 '],
];

/** What a formula becomes when it cannot be said. */
const DEFERRED = 'the formula on screen';

/**
 * Speaks a formula, or gives up honestly.
 *
 * <p>Only one level of braces on purpose. `\frac{a}{b}` is "a over b" and
 * everyone follows it; a fraction inside a fraction is not a sentence in any
 * useful sense, and attempting it produces something the listener has to
 * transcribe mentally before they can use it.
 */
function say(latex: string): string {
  let text = latex.trim();

  text = text.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, ' $1 over $2 ');
  text = text.replace(/\\sqrt\{([^{}]+)\}/g, ' the square root of $1 ');

  for (const [pattern, word] of WORDS) {
    text = text.replace(pattern, word);
  }

  text = text.replace(/\^\{?2\}?/g, ' squared ');
  text = text.replace(/\^\{?3\}?/g, ' cubed ');
  text = text.replace(/\^\{([^{}]+)\}/g, ' to the power $1 ');
  text = text.replace(/\^(\w)/g, ' to the power $1 ');
  text = text.replace(/_\{([^{}]+)\}/g, ' sub $1 ');
  text = text.replace(/_(\w)/g, ' sub $1 ');

  text = text.replace(/=/g, ' equals ');
  // Grouping, in all three spellings. Braces and brackets tell the eye how a
  // formula binds and tell a listener nothing at all.
  text = text.replace(/[{}[\]]/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();

  // A surviving backslash means a command with no spoken form, and a formula
  // half-converted misleads more than one withheld.
  return text.includes('\\') || text.length === 0 ? DEFERRED : text;
}

/** Ends a line so the synthesiser pauses, without doubling existing marks. */
function asSentence(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) {
    return '';
  }
  return /[.!?:;,]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/**
 * An answer, ready to be read aloud.
 */
export function speakable(answer: string): string {
  const lines = answer
    // Formulas first, before any character they contain can be mistaken for
    // markdown. A LaTeX subscript and an italic marker are the same character.
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, latex: string) => ` ${say(latex)} `)
    .replace(/\$([^$\n]+?)\$/g, (_, latex: string) => ` ${say(latex)} `)
    .split(/\r?\n/);

  const spoken = lines.map((raw) => {
    let line = raw.trim();

    // A rule is a visual divider and has nothing to say.
    if (/^([-*_])\1{2,}$/.test(line)) {
      return '';
    }

    // Headings are sentences without their hashes. Read as-is they become
    // "hash hash hash", which is how the whole thing started.
    line = line.replace(/^#{1,6}\s*/, '');

    // Bullets and numbered markers. The pause between items does the work the
    // marker did on the page.
    line = line.replace(/^\s*[-*+]\s+/, '');
    line = line.replace(/^\s*\d+[.)]\s+/, '');

    // Emphasis, in both spellings, and code spans.
    line = line.replace(/\*\*([^*]+)\*\*/g, '$1');
    line = line.replace(/__([^_]+)__/g, '$1');
    line = line.replace(/\*([^*]+)\*/g, '$1');
    line = line.replace(/`([^`]+)`/g, '$1');

    // Citation markers. They point at a passage on screen and mean nothing
    // said out loud — "six" in the middle of a sentence is just confusing.
    line = line.replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, '');

    // Links keep their words and lose their targets.
    line = line.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

    // Anything left over from a marker that was not where it was expected.
    line = line.replace(/[*_#`]/g, '');

    return asSentence(line);
  });

  return spoken
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
}
