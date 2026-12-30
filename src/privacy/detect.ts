import type { BleepReason, Span, Speaker, Word } from '../types';
import { plain } from '../transcript/words';

/*
 * Finds words that should not be posted: phone and other long numbers, short codes someone was asked for,
 * email addresses, street addresses, dates of birth, spelled-out words, and the names of people.
 *
 * These are suggestions from simple rules, not a guarantee. A person must always look before posting,
 * and the review screen says so. A word someone set by hand (`touched`) is never changed here.
 *
 * The rules lean on what a speech model writes: capital letters on names, digits for long numbers.
 */

type Mark = (word: Word, reason: BleepReason) => void;

/** One speaker's words in spoken order, with their plain forms. */
interface Side {
  speaker: Speaker;
  words: Word[];
  forms: string[];
}

// ---------------------------------------------------------------- numbers

const UNITS = new Set(['zero', 'oh', 'o', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']);
const TEENS = new Set(['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']);
const TENS = new Set(['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']);
/** These make a number an amount ("fifteen thousand"), which nobody uses to read out a phone or card number. */
const BIG = new Set(['hundred', 'thousand', 'million', 'billion']);
const TENS_UNITS = /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(one|two|three|four|five|six|seven|eight|nine)$/;
/** "double five" is two digits, "triple four" is three. */
const MULTIPLY = new Map([['double', 2], ['triple', 3]]);
/** Words that can sit inside a spoken number without being a digit themselves. */
const GLUE = new Set(['dash', 'hyphen', 'and', 'area', 'code', 'extension']);
/** A long number followed by one of these is an amount, not something private. */
const AMOUNT = new Set(['dollars', 'dollar', 'bucks', 'cents', 'percent', 'euros', 'pounds', 'rupees', 'minutes', 'hours', 'days', 'weeks', 'months', 'years', 'people', 'miles', 'points', 'times']);
/** A run needs at least this many digits to be hidden wherever it is said (phone, card, account, order). */
const MIN_DIGITS = 5;
/** ...and only this many right after someone asks for a code, a PIN or "the last four". */
const MIN_DIGITS_ASKED = 3;
/** How long after such a question the answer is expected, in seconds. */
const ANSWER_WINDOW = 15;

/** Questions whose answer is private even when it is short. */
const NUMBER_ASKS = [
  ['last', 'four'], ['last', '4'], ['social', 'security'], ['social'], ['ssn'], ['pin'], ['passcode'], ['password'],
  ['security', 'code'], ['verification', 'code'], ['confirmation', 'code'], ['access', 'code'], ['one-time', 'code'],
  ['cvv'], ['cvc'], ['zip'], ['zip', 'code'], ['postal', 'code'], ['postcode'], ['member', 'id'], ['member', 'number'],
  ['policy', 'number'], ['account', 'number'], ['card', 'number'], ['routing', 'number'], ['license', 'number'], ['licence', 'number'],
  ['passport'], ['house', 'number'], ['apartment', 'number'],
];

// ---------------------------------------------------------------- dates of birth

const BIRTH_ASKS = [['date', 'of', 'birth'], ['birth', 'date'], ['birthdate'], ['birthday'], ['dob'], ['born']];
const MONTHS = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
]);
const ORDINALS = new Set([
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth',
  'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'thirtieth',
]);
const TENS_ORDINAL = /^(twenty|thirty)-(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)$/;
const DATE_GLUE = new Set(['of', 'the', 'and', 'oh', 'o']);

// ---------------------------------------------------------------- emails

const TLDS = new Set(['com', 'net', 'org', 'io', 'co', 'ai', 'app', 'dev', 'edu', 'gov', 'us', 'uk', 'ca', 'au', 'de', 'fr', 'in', 'pk', 'me', 'info', 'biz']);
const LOCAL_GLUE = new Set(['dot', 'period', 'underscore', 'dash', 'hyphen']);
/** Words that come before an address, not inside it. */
const BEFORE_EMAIL = new Set(['is', "it's", 'at', 'email', 'address', 'to', 'my', 'the', 'and', 'me', 'on', 'use', 'try']);

// ---------------------------------------------------------------- addresses

const STREETS = new Set([
  'street', 'st', 'avenue', 'ave', 'road', 'rd', 'drive', 'dr', 'lane', 'ln', 'boulevard', 'blvd', 'court', 'ct', 'way', 'place', 'pl',
  'terrace', 'circle', 'highway', 'hwy', 'parkway', 'pkwy', 'square', 'trail', 'crescent', 'close', 'row',
]);
const UNIT_WORDS = new Set(['apartment', 'apt', 'unit', 'suite', 'ste', 'flat']);

// ---------------------------------------------------------------- names

/** Everyday words that start sentences. Never a name, whatever comes before them. */
const COMMON = new Set([
  'i', "i'm", "i've", "i'll", "i'd", 'my', 'me', 'mine', 'we', "we're", "we've", "we'll", 'our', 'us', 'you', 'your', "you're", "you've", "you'll",
  'he', 'she', 'they', 'them', 'his', 'her', 'their', 'it', "it's", 'its', 'this', 'that', "that's", 'these', 'those', 'the', 'a', 'an',
  'and', 'or', 'but', 'so', 'because', 'if', 'when', 'while', 'then', 'than', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'to', 'with',
  'about', 'after', 'before', 'is', 'are', 'was', 'were', 'be', 'been', 'am', 'do', 'does', 'did', "don't", "doesn't", "didn't", 'have', 'has', 'had',
  'can', "can't", 'could', 'would', 'shall', 'should', 'might', 'must', 'not', 'no', 'nope', 'nah', 'yes', 'yeah', 'yep', 'yup', 'ok', 'okay', 'sure',
  'well', 'um', 'uh', 'oh', 'ah', 'hmm', 'mhm', 'hi', 'hello', 'hey', 'bye', 'goodbye', 'thanks', 'thank', 'please', 'sorry', 'pardon', 'excuse',
  'great', 'good', 'fine', 'perfect', 'alright', 'right', 'correct', 'exactly', 'absolutely', 'certainly', 'definitely', 'awesome', 'cool',
  'wonderful', 'excellent', 'actually', 'also', 'just', 'still', 'now', 'here', 'there', 'what', "what's", 'where', 'who', "who's", 'why', 'how',
  'which', 'let', "let's", 'got', 'get', 'one', 'two', 'three', 'calling', 'looking', 'speaking', 'trying', 'checking', 'hold', 'wait', 'see',
  'maybe', 'probably', 'really', 'very', 'all', 'any', 'some', 'none', 'both', 'each', 'every', 'never', 'always', 'again', 'sir', 'madam',
  "ma'am", 'miss', 'mr', 'mrs', 'ms', 'dr', 'mister', 'doctor', 'english', 'spanish', 'god', 'unfortunately', 'currently', 'done',
  'listen', 'look', 'honestly', 'first', 'second', 'last', 'next', 'give', 'tell', 'hang', 'nothing', 'something', 'everything', 'anything',
  'nobody', 'somebody', 'someone', 'anyone', 'everyone', 'true', 'false', 'same', 'only', 'might', 'whatever',
]);
/** Days and months. Not names after a weak hint ("It's Friday"), but possible after a clear one ("My name is April"). */
const CALENDAR = new Set([
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'today', 'tomorrow', 'tonight', 'yesterday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
]);
/** Names that are also ordinary words. At the start of a sentence these are left alone, since any word gets a capital there. */
const DOUBLE_MEANING = new Set([
  'will', 'mark', 'bill', 'rose', 'grace', 'hope', 'faith', 'joy', 'dawn', 'art', 'pat', 'sue', 'rob', 'jack', 'frank', 'penny', 'summer', 'autumn',
  'miles', 'chase', 'grant', 'hunter', 'mason', 'page', 'reed', 'rich', 'sandy', 'ray', 'don', 'gene', 'dean', 'earl', 'drew', 'max', 'bob', 'wade',
  'lance', 'pierce', 'skip', 'chip', 'dot', 'olive', 'ivy', 'iris', 'daisy', 'lily', 'holly', 'amber', 'crystal', 'ruby', 'pearl', 'jade', 'star',
  'sunny', 'rusty', 'buddy', 'carol', 'christian', 'angel', 'king', 'baker', 'cook', 'brown', 'white', 'green', 'black', 'young', 'long', 'bell',
  'hill', 'wood', 'stone', 'price', 'bush', 'banks', 'fields', 'rivers', 'woods', 'april', 'may', 'june', 'august', 'march', 'major', 'sky',
]);
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'mister', 'doctor']);
const RELATIONS = new Set([
  'wife', 'husband', 'son', 'daughter', 'mother', 'mom', 'mum', 'father', 'dad', 'brother', 'sister', 'friend', 'partner', 'boyfriend',
  'girlfriend', 'fiancé', 'fiance', 'boss', 'colleague', 'neighbor', 'neighbour', 'uncle', 'aunt', 'cousin', 'grandmother', 'grandfather',
  'grandma', 'grandpa', 'roommate', 'assistant',
]);
const OWNERS = new Set(['my', 'his', 'her', 'our', 'your', 'their']);
/** Clear hints that a name follows. */
const STRONG_INTRO = [['my', 'name', 'is'], ['my', "name's"], ['name', 'is'], ['my', 'name', "it's"], ['under', 'the', 'name'], ['name', 'of']];
/** Weaker hints: the next word is checked against days, months and everyday words too. */
const WEAK_INTRO = [['this', 'is'], ["i'm"], ['i', 'am'], ["it's"], ['it', 'is'], ['under'], ['named']];
/** How an agent checks who is on the line, or says who it is looking for. */
const ASKING = [
  ['speaking', 'with'], ['speaking', 'to'], ['talking', 'to'], ['talking', 'with'], ['speak', 'with'], ['speak', 'to'], ['is', 'this'],
  ['have', 'i', 'reached'], ['i', 'reached'], ['calling', 'for'], ['looking', 'for'], ['trying', 'to', 'reach'],
];
/** How an agent names the business. Said in public anyway, so never hidden. */
const BUSINESS = [
  ['thank', 'you', 'for', 'calling'], ['thanks', 'for', 'calling'], ['calling', 'from'], ['call', 'from'], ['welcome', 'to'], ['you', 'have', 'reached'],
  ["you've", 'reached'], ['assistant', 'at'], ['assistant', 'for'], ['assistant', 'from'], ['here', 'at'],
];
/** After an agent asks one of these, the caller's next words are probably a name. */
const NAME_ASKS = [
  ['your', 'name'], ['your', 'full', 'name'], ['your', 'first', 'name'], ['your', 'last', 'name'], ['first', 'and', 'last', 'name'],
  ['who', 'am', 'i', 'speaking'], ["who's", 'calling'], ['who', 'is', 'calling'], ['name', 'please'], ['name', 'on', 'the'], ['name', 'for', 'the'],
];
/** Words after which an agent often says the caller's name: "Of course, Daniel." */
const LEAD_INS = new Set([
  'hi', 'hello', 'hey', 'thanks', 'you', 'course', 'okay', 'ok', 'sure', 'great', 'perfect', 'alright', 'right', 'sorry', 'absolutely', 'certainly',
  'morning', 'afternoon', 'evening', 'welcome', 'bye', 'goodbye', 'day', 'it', 'problem', 'wonderful', 'excellent', 'so', 'well', 'now', 'and',
]);
const GREETINGS = new Set(['hi', 'hello', 'hey']);
/** The agent says who it is and where it works in its first words. Later "this is ..." lines are about someone else. */
const OPENING_WORDS = 40;

/**
 * Returns the words with `bleep` and `reason` set where a rule matched.
 * Words keep their order; nothing else about them changes, and the list given is left as it was.
 */
export function markPrivate(words: Word[]): Word[] {
  const out = words.map((word) => {
    if (word.touched) return { ...word };
    const copy = { ...word };
    delete copy.bleep;
    delete copy.reason;
    return copy;
  });
  const mark: Mark = (word, reason) => {
    if (word.touched || word.bleep) return;
    word.bleep = true;
    word.reason = reason;
  };

  const sides: Side[] = (['agent', 'caller'] as Speaker[]).map((speaker) => {
    const own = out.filter((w) => w.speaker === speaker).sort((a, b) => a.start - b.start);
    return { speaker, words: own, forms: own.map((w) => plain(w.text)) };
  });

  // What was asked, by either side, and when. The answer may come from the other side.
  const numberAsks = windowsAfter(sides, NUMBER_ASKS);
  const birthAsks = windowsAfter(sides, BIRTH_ASKS);
  const nameAsks = windowsAfter(sides.filter((s) => s.speaker === 'agent'), NAME_ASKS);

  for (const side of sides) {
    markAddresses(side, mark);
    markEmails(side, mark);
    markNumbers(side, mark, (time) => numberAsks.some((w) => time >= w.start && time <= w.end));
    markSpelled(side, mark);
  }
  for (const window of birthAsks) markBirthDate(sides, window, mark);
  markNames(sides, nameAsks, mark);
  return out;
}

/** Where `phrase` starts at position `at` in a list of plain forms. */
function matches(forms: string[], at: number, phrase: string[]): boolean {
  for (let k = 0; k < phrase.length; k++) if (forms[at + k] !== phrase[k]) return false;
  return true;
}

/** The stretch of time after each place one of the phrases is said. */
function windowsAfter(sides: Side[], phrases: string[][]): Span[] {
  const windows: Span[] = [];
  for (const side of sides) {
    for (let i = 0; i < side.words.length; i++) {
      if (phrases.some((p) => matches(side.forms, i, p))) windows.push({ start: side.words[i].start, end: side.words[i].start + ANSWER_WINDOW });
    }
  }
  return windows;
}

/** How many digits a token stands for (0 when it isn't part of a number). */
function digitsOf(form: string, next: string | undefined): number {
  if (!form) return 0;
  if (/^[$€£]/.test(form) || /%$/.test(form) || form.includes(':')) return 0;
  // "15,000" and "1,250.00" are amounts.
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(form)) return 0;
  if (/^[\d\s().+\-/,]+$/.test(form)) return form.replace(/\D/g, '').length;
  if (UNITS.has(form)) return 1;
  if (TEENS.has(form) || TENS_UNITS.test(form)) return 2;
  if (TENS.has(form)) return next && UNITS.has(next) && next !== 'oh' && next !== 'o' && next !== 'zero' ? 1 : 2;
  return 0;
}

/** A code that mixes letters and digits, like a booking reference. */
function isCode(form: string): boolean {
  return form.length >= 6 && /\p{L}/u.test(form) && form.replace(/\D/g, '').length >= 3 && /^[\p{L}\d-]+$/u.test(form);
}

function markNumbers(side: Side, mark: Mark, askedFor: (time: number) => boolean): void {
  const { words, forms } = side;
  let i = 0;
  while (i < words.length) {
    if (isCode(forms[i])) {
      mark(words[i], 'number');
      i++;
      continue;
    }
    const opens = digitsOf(forms[i], forms[i + 1]) > 0 || (MULTIPLY.has(forms[i]) && UNITS.has(forms[i + 1] ?? ''));
    if (!opens) {
      i++;
      continue;
    }
    let j = i;
    let digits = 0;
    let last = i;
    let times = 1;
    let amount = false;
    while (j < words.length) {
      const form = forms[j];
      const d = digitsOf(form, forms[j + 1]);
      if (d > 0) {
        digits += d * times;
        times = 1;
        last = j;
        j++;
      } else if (BIG.has(form) && j > i) {
        amount = true;
        last = j;
        j++;
      } else if (MULTIPLY.has(form) && UNITS.has(forms[j + 1] ?? '')) {
        times = MULTIPLY.get(form) ?? 1;
        j++;
      } else if (GLUE.has(form) && j + 1 < words.length && (digitsOf(forms[j + 1], forms[j + 2]) > 0 || GLUE.has(forms[j + 1]))) {
        j++;
      } else break;
    }
    if (AMOUNT.has(forms[last + 1] ?? '')) amount = true;
    const needed = askedFor(words[i].start) ? MIN_DIGITS_ASKED : MIN_DIGITS;
    if (!amount && digits >= needed) for (let k = i; k <= last; k++) mark(words[k], 'number');
    i = Math.max(j, i + 1);
  }
}

function markEmails(side: Side, mark: Mark): void {
  const { words, forms } = side;
  for (let i = 0; i < words.length; i++) {
    if (/\S+@\S+/.test(words[i].text)) {
      mark(words[i], 'email');
      continue;
    }
    if (forms[i] !== 'at' || i === 0) continue;
    // "... at gmail dot com" or "... at gmail.com"
    let end = -1;
    const domain = forms[i + 1] ?? '';
    const tld = domain.split('.').pop() ?? '';
    if (domain.includes('.') && TLDS.has(tld)) end = i + 1;
    else {
      for (let j = i + 2; j <= Math.min(words.length - 2, i + 5); j++) {
        if ((forms[j] === 'dot' || forms[j] === 'period') && TLDS.has(forms[j + 1])) {
          end = j + 1;
          // Two-part endings such as "dot co dot uk".
          if ((forms[j + 2] === 'dot' || forms[j + 2] === 'period') && TLDS.has(forms[j + 3] ?? '')) end = j + 3;
          break;
        }
      }
    }
    if (end < 0) continue;
    // Walk back over the part before the "at": "daniel dot brooks", "d brooks 22".
    let start = i - 1;
    for (let guard = 0; guard < 12; guard++) {
      if (start >= 2 && LOCAL_GLUE.has(forms[start - 1])) start -= 2;
      else if (start >= 1 && (digitsOf(forms[start], undefined) > 0 || /^\p{L}$/u.test(forms[start])) && !BEFORE_EMAIL.has(forms[start - 1])) start -= 1;
      else break;
    }
    for (let k = start; k <= end; k++) mark(words[k], 'email');
  }
}

/** Three or more letters said one by one: someone is spelling a name, an address or a code. */
function markSpelled(side: Side, mark: Mark): void {
  const { words, forms } = side;
  let i = 0;
  while (i < words.length) {
    // Letters joined by hyphens count on their own: "B-R-O-O-K-S".
    if (/^(\p{L}-){2,}\p{L}$/u.test(forms[i])) {
      mark(words[i], 'spelled');
      i++;
      continue;
    }
    let j = i;
    let letters = 0;
    while (j < words.length) {
      const single = /^\p{L}$/u.test(forms[j]);
      // "B as in boy" is one letter.
      if (single && forms[j + 1] === 'as' && forms[j + 2] === 'in' && j + 3 < words.length) {
        letters++;
        j += 4;
      } else if (single && isLetterName(words[j].text, forms[j], letters > 0)) {
        letters++;
        j++;
      } else break;
    }
    if (letters >= 3) for (let k = i; k < j; k++) mark(words[k], 'spelled');
    i = Math.max(j, i + 1);
  }
}

/** "I" and "a" are words; they only count as letters once a spelling has started, and only as capitals. */
function isLetterName(text: string, form: string, started: boolean): boolean {
  if (form !== 'i' && form !== 'a') return true;
  return started && startsUpper(text);
}

/** "42 Maple Street", "1200 North Lake Shore Drive, apartment 4B". */
function markAddresses(side: Side, mark: Mark): void {
  const { words, forms } = side;
  for (let i = 0; i < words.length; i++) {
    if (!/^\d{1,6}[a-z]?$/.test(forms[i]) && digitsOf(forms[i], forms[i + 1]) === 0) continue;
    // The house number may be several spoken words: "forty two".
    let j = i;
    while (j < words.length && (/^\d{1,6}[a-z]?$/.test(forms[j]) || digitsOf(forms[j], forms[j + 1]) > 0)) j++;
    if (j - i > 4) continue;
    let named = 0;
    let k = j;
    while (k < words.length && named < 4 && !isStreet(words[k].text, forms[k], named) && (startsUpper(words[k].text) || /^\d{1,3}(st|nd|rd|th)$/.test(forms[k]))) {
      named++;
      k++;
    }
    if (named === 0 || k >= words.length || !isStreet(words[k].text, forms[k], named)) continue;
    let end = k;
    if (UNIT_WORDS.has(forms[end + 1] ?? '') && end + 2 < words.length) end += 2;
    for (let m = i; m <= end; m++) mark(words[m], 'address');
    i = end;
  }
}

function isStreet(text: string, form: string, named: number): boolean {
  return named > 0 && STREETS.has(form) && startsUpper(text);
}

function startsUpper(text: string): boolean {
  return /^[^\p{L}\p{N}]*\p{Lu}/u.test(text);
}

/** What a token could be inside a date. */
function dateKind(form: string): 'month' | 'day' | 'year' | 'whole' | 'number' | null {
  if (MONTHS.has(form)) return 'month';
  if (ORDINALS.has(form) || TENS_ORDINAL.test(form) || /^\d{1,2}(st|nd|rd|th)$/.test(form)) return 'day';
  if (/^(19|20)\d\d$/.test(form)) return 'year';
  if (/^\d{1,4}[/.-]\d{1,2}([/.-]\d{1,4})?$/.test(form)) return 'whole';
  if (/^\d{1,2}$/.test(form) || UNITS.has(form) || TEENS.has(form) || TENS.has(form) || TENS_UNITS.test(form) || BIG.has(form)) return 'number';
  return null;
}

/** Hides the date said after someone asks for a date of birth (and the read-back, when there is one). */
function markBirthDate(sides: Side[], window: Span, mark: Mark): void {
  const found: { side: Side; from: number; to: number }[] = [];
  for (const side of sides) {
    const { words, forms } = side;
    let i = 0;
    while (i < words.length) {
      if (words[i].start < window.start || words[i].start > window.end || dateKind(forms[i]) === null) {
        i++;
        continue;
      }
      let j = i;
      let last = i;
      const kinds = new Set<string>();
      let parts = 0;
      while (j < words.length) {
        const kind = dateKind(forms[j]);
        if (kind) {
          kinds.add(kind);
          parts++;
          last = j;
          j++;
        } else if (DATE_GLUE.has(forms[j]) && dateKind(forms[j + 1] ?? '') !== null) j++;
        else break;
      }
      // One loose number or a lone "May" is not a date. A written date ("04/12/1988") is.
      const isDate = kinds.has('whole') || (parts >= 2 && (kinds.has('month') || kinds.has('day') || kinds.has('year') || parts >= 3));
      if (isDate) found.push({ side, from: i, to: last });
      i = Math.max(j, i + 1);
    }
  }
  found.sort((a, b) => a.side.words[a.from].start - b.side.words[b.from].start);
  for (const run of found.slice(0, 2)) for (let k = run.from; k <= run.to; k++) mark(run.side.words[k], 'date');
}

/** A name with nothing hanging off it: "daniel's" → "daniel". */
function bare(form: string): string {
  return form.replace(/'s$/, '');
}

/**
 * Does this word look like a person's name? It needs a capital, some small letters and no digits.
 * After a weak hint, days and months don't count.
 */
function looksLikeName(text: string, form: string, strong: boolean): boolean {
  const word = text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/['’]s$/, '');
  if (word.length < 2 || !/^\p{Lu}[\p{L}'’-]*$/u.test(word) || !/\p{Ll}/u.test(word)) return false;
  const key = bare(form);
  if (COMMON.has(key)) return false;
  return strong || !CALENDAR.has(key);
}

function markNames(sides: Side[], nameAsks: Span[], mark: Mark): void {
  /** Found by a clear hint: always hidden. */
  const sure = new Set<string>();
  /** Found by a weak hint: hidden unless the agent uses the same word for itself or its business. */
  const maybe = new Set<string>();
  /** The agent's own name and the business it answers for. */
  const agentSide = new Set<string>();

  for (const side of sides) {
    const { words, forms, speaker } = side;
    const take = (from: number, into: Set<string>, strong: boolean, max = 3): number => {
      let taken = 0;
      for (let k = from; k < Math.min(words.length, from + max); k++) {
        if (!looksLikeName(words[k].text, forms[k], strong)) break;
        into.add(bare(forms[k]));
        taken++;
        if (/[.,!?;:]$/.test(words[k].text)) break;
      }
      return taken;
    };

    // The agent says who it is once, at the start. A later "this is ..." is about someone else.
    let introduced = false;
    for (let i = 0; i < words.length; i++) {
      for (const [phrases, strong] of [[STRONG_INTRO, true], [WEAK_INTRO, false]] as const) {
        for (const phrase of phrases) {
          if (!matches(forms, i, phrase)) continue;
          const after = i + phrase.length;
          if (speaker === 'caller') take(after, strong ? sure : maybe, strong);
          else if (i < OPENING_WORDS && !introduced) {
            const taken = take(after, agentSide, strong);
            if (taken > 0) introduced = true;
            // "This is Ava from Bright Smile."
            const open = taken > 0 && !/[.,!?;:]$/.test(words[after + taken - 1].text);
            if (open && ['from', 'with', 'at'].includes(forms[after + taken])) take(after + taken + 1, agentSide, true, 4);
          } else if (strong) take(after, sure, true);
        }
      }
      if (TITLES.has(forms[i])) take(i + 1, sure, true);
      if (RELATIONS.has(forms[i]) && OWNERS.has(forms[i - 1] ?? '')) take(i + 1, sure, false);

      if (speaker === 'agent') {
        for (const phrase of ASKING) if (matches(forms, i, phrase)) take(i + phrase.length, sure, true);
        if (i < OPENING_WORDS) for (const phrase of BUSINESS) if (matches(forms, i, phrase)) take(i + phrase.length, agentSide, true, 4);
        // "Of course, Daniel." or "Hi Daniel,": a name set off after a short lead-in.
        const next = words[i + 1];
        if (next && LEAD_INS.has(forms[i]) && looksLikeName(next.text, forms[i + 1], false) && /[.,!?]$/.test(next.text)) {
          if (/,$/.test(words[i].text) || GREETINGS.has(forms[i]) || /,$/.test(next.text)) maybe.add(bare(forms[i + 1]));
        }
      } else {
        // The first words after "Can I have your name?" are the name, even with nothing in front of them.
        const previous = words[i - 1];
        const asked = nameAsks.some((w) => words[i].start >= w.start && words[i].start <= w.end && (!previous || previous.start < w.start));
        if (asked) {
          for (let k = i; k < Math.min(words.length, i + 6); k++) {
            if (!looksLikeName(words[k].text, forms[k], false)) continue;
            // A lone capital word could be anything ("Give me a second"). A name stands alone or comes in a pair.
            const pair = k + 1 < words.length && looksLikeName(words[k + 1].text, forms[k + 1], false);
            const alone = /[.,!?]$/.test(words[k].text) || k === words.length - 1;
            if (!pair && !alone) continue;
            for (let m = k; m < Math.min(words.length, k + 3) && looksLikeName(words[m].text, forms[m], false); m++) {
              maybe.add(bare(forms[m]));
              if (/[.,!?;:]$/.test(words[m].text)) break;
            }
            break;
          }
        }
      }
    }
  }

  const names = new Set(sure);
  for (const name of maybe) if (!agentSide.has(name)) names.add(name);
  if (!names.size) return;

  for (const side of sides) {
    side.words.forEach((word, i) => {
      const key = bare(side.forms[i]);
      if (!names.has(key) || !startsUpper(word.text)) return;
      // "Will you hold?" is not the caller Will. "Will, can you hold?" and "Will Baker" are.
      const opensSentence = i === 0 || /[.!?…]["')\]]?$/.test(side.words[i - 1].text);
      if (DOUBLE_MEANING.has(key) && opensSentence) {
        const called = /[.,!?]$/.test(word.text);
        const fullName = i + 1 < side.words.length && names.has(bare(side.forms[i + 1])) && startsUpper(side.words[i + 1].text);
        if (!called && !fullName) return;
      }
      mark(word, 'name');
    });
  }
}

export interface BleepSpanOptions {
  /** Extra time hidden before each word, in seconds. Word times from speech models are a little loose. */
  before?: number;
  /** Extra time hidden after each word. */
  after?: number;
  /** Hidden words closer than this are covered by one tone. */
  join?: number;
  /**
   * Where people talk: one list for everyone, or one per speaker when the recording keeps them apart.
   * Speech models are worst at timing exactly the words that get hidden (a phone number said with pauses
   * can come back seconds off). With this, the tone also covers all speech next to a hidden word that no
   * other word accounts for, so nothing of it is heard even when its own times are wrong.
   */
  speech?: Span[] | Partial<Record<Speaker, Span[]>>;
  /** How far from a hidden word that speech is looked for, in seconds. */
  reach?: number;
}

/**
 * For every run of hidden words: the speech between the word before the run and the word after it.
 * Those two neighbours are ordinary words with good times; whatever is spoken between them belongs to the run.
 */
/** How far the tone reaches into the word before a hidden run when there is no pause between them, in seconds. */
const LEAD = 0.25;

function unclaimedSpeech(words: Word[], speech: Span[] | Partial<Record<Speaker, Span[]>>, reach: number): Span[] {
  const tracks: { words: Word[]; speech: Span[] }[] = [];
  if (Array.isArray(speech)) tracks.push({ words, speech });
  else for (const speaker of ['agent', 'caller'] as Speaker[]) if (speech[speaker]) tracks.push({ words: words.filter((w) => w.speaker === speaker), speech: speech[speaker]! });

  const out: Span[] = [];
  for (const track of tracks) {
    const list = [...track.words].sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length; i++) {
      if (!list[i].bleep) continue;
      let j = i;
      while (j + 1 < list.length && list[j + 1].bleep) j++;
      const first = list[i];
      const last = list[j];
      const before = i > 0 ? list[i - 1].end : -Infinity;
      const lower = Math.max(before, first.start - reach);
      const upper = Math.min(j + 1 < list.length ? list[j + 1].start : Infinity, last.end + reach);
      for (const span of track.speech) {
        let start = Math.max(0, span.start, lower);
        const end = Math.min(span.end, upper);
        // A sliver away from the run is the edge of a neighbouring word: a tone there would only be a blip.
        const touches = start < last.end && end > first.start;
        if (end - start < 0.15 && !(touches && end - start > 0.01)) continue;
        // The word before runs straight into the hidden one, and where one ends and the other starts can be off
        // by a fifth of a second: better to lose the end of "is" than to let the start of a name through.
        if (span.start < before && start === before) start = Math.max(0, span.start, before - LEAD);
        out.push({ start, end });
      }
      i = j;
    }
  }
  return out;
}

/** The stretches of sound to cover, from the words marked `bleep`. */
export function bleepSpans(words: Word[], options: BleepSpanOptions = {}): Span[] {
  const { before = 0.1, after = 0.14, join = 0.3, speech, reach = 3 } = options;
  const spans = words.filter((w) => w.bleep).map((w) => ({ start: Math.max(0, w.start - before), end: w.end + after }));
  if (speech) spans.push(...unclaimedSpeech(words, speech, reach));
  spans.sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const span of spans) {
    const last = out[out.length - 1];
    if (last && span.start - last.end <= join) last.end = Math.max(last.end, span.end);
    else out.push({ ...span });
  }
  return out;
}
