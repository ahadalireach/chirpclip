import { describe, expect, it } from 'vitest';
import { bleepSpans, markPrivate } from '../src/privacy/detect';
import { spreadWords } from '../src/transcript/words';
import type { Speaker, Word } from '../src/types';

/** Builds a little call from [speaker, sentence] pairs, two seconds per sentence. */
function call(...turns: [Speaker, string][]): Word[] {
  return turns.flatMap(([speaker, text], i) => spreadWords(text, i * 2, i * 2 + 1.8, speaker));
}

/** The words that ended up hidden, as text. */
function hidden(words: Word[]): string[] {
  return markPrivate(words).filter((w) => w.bleep).map((w) => w.text);
}

describe('numbers', () => {
  it('hides a phone number written in digits', () => {
    expect(hidden(call(['caller', 'My number is 415-555-0142.']))).toEqual(['415-555-0142.']);
    expect(hidden(call(['caller', 'Call me on 415 555 0142 after five.']))).toEqual(['415', '555', '0142']);
    expect(hidden(call(['caller', 'It is (415) 555-0142']))).toEqual(['(415)', '555-0142']);
    expect(hidden(call(['caller', 'Plus one 415 5550142']))).toEqual(['one', '415', '5550142']);
  });

  it('hides a phone number spoken as words', () => {
    const got = hidden(call(['caller', "It's four one five, five five five, zero one four two."]));
    expect(got).toEqual(['four', 'one', 'five,', 'five', 'five', 'five,', 'zero', 'one', 'four', 'two.']);
  });

  it('hides numbers said with double, triple and oh', () => {
    expect(hidden(call(['caller', 'Sure, double five oh one triple four two']))).toEqual(['double', 'five', 'oh', 'one', 'triple', 'four', 'two']);
  });

  it('hides card, account and booking numbers', () => {
    expect(hidden(call(['caller', 'The card is 4242 4242 4242 4242 thanks']))).toEqual(['4242', '4242', '4242', '4242']);
    expect(hidden(call(['caller', 'My booking reference is XK7291B okay']))).toEqual(['XK7291B']);
    expect(hidden(call(['caller', 'Account number one two three four five six']))).toEqual(['one', 'two', 'three', 'four', 'five', 'six']);
  });

  it('leaves times, dates, prices and small numbers alone', () => {
    expect(hidden(call(['agent', "I have Friday at ten thirty, or two o'clock."]))).toEqual([]);
    expect(hidden(call(['agent', 'We open at 9:30 and close at 17:00.']))).toEqual([]);
    expect(hidden(call(['agent', 'That will be $1,250.00 in total.']))).toEqual([]);
    expect(hidden(call(['agent', 'It costs 15000 dollars a year.']))).toEqual([]);
    expect(hidden(call(['agent', 'See you in twenty twenty seven.']))).toEqual([]);
    expect(hidden(call(['agent', 'You get 50% off for 30 days.']))).toEqual([]);
    expect(hidden(call(['caller', 'I have two dogs and one cat.']))).toEqual([]);
    expect(hidden(call(['caller', 'Oh, okay, one moment.']))).toEqual([]);
    expect(hidden(call(['agent', 'Room 204 on the 3rd floor.']))).toEqual([]);
  });

  it('leaves amounts alone, however long', () => {
    expect(hidden(call(['agent', 'We have one hundred and fifty thousand customers.']))).toEqual([]);
    expect(hidden(call(['agent', 'That is 15,000 a year.']))).toEqual([]);
    expect(hidden(call(['agent', 'About two million three hundred thousand calls.']))).toEqual([]);
  });

  it('counts numbers said in pairs', () => {
    expect(hidden(call(['caller', 'It is twenty-one forty-two sixty-five okay']))).toEqual(['twenty-one', 'forty-two', 'sixty-five']);
    expect(hidden(call(['caller', 'The card ends forty two forty two forty two']))).toEqual(['forty', 'two', 'forty', 'two', 'forty', 'two']);
  });

  it('hides a short code right after someone asks for it', () => {
    expect(hidden(call(['agent', 'Can I have the last four of your social?'], ['caller', "Sure, it's 4521."]))).toEqual(['4521.']);
    expect(hidden(call(['agent', 'Please say your PIN.'], ['caller', 'Seven seven two one.']))).toEqual(['Seven', 'seven', 'two', 'one.']);
    expect(hidden(call(['caller', 'The CVV is 311.']))).toEqual(['311.']);
    // The same number with nobody asking for a code stays.
    expect(hidden(call(['agent', 'Your table is 4521 today.']))).toEqual([]);
  });

  it('does not join numbers from different speakers', () => {
    expect(hidden(call(['agent', 'Is it four one five?'], ['caller', 'Yes, five five.']))).toEqual([]);
  });
});

describe('dates of birth', () => {
  it('hides the date said after the question', () => {
    const got = hidden(call(['agent', 'What is your date of birth?'], ['caller', "It's March 3rd, 1985."], ['agent', 'Thanks. I can do Friday the 12th.']));
    expect(got).toEqual(['March', '3rd,', '1985.']);
    expect(hidden(call(['agent', 'Can you confirm your birthday?'], ['caller', 'Oh four, twelve, nineteen eighty eight.']))).toEqual(['Oh', 'four,', 'twelve,', 'nineteen', 'eighty', 'eight.']);
    expect(hidden(call(['caller', 'I was born on 04/12/1988 actually.']))).toEqual(['04/12/1988']);
  });

  it('hides the read-back too', () => {
    const got = hidden(call(['agent', 'And your date of birth?'], ['caller', 'The 3rd of March 1985.'], ['agent', 'I have March 3rd, 1985. Is that right?']));
    expect(got).toEqual(['3rd', 'of', 'March', '1985.', 'March', '3rd,', '1985.']);
  });

  it('leaves other dates alone', () => {
    expect(hidden(call(['agent', 'I have March 3rd or March 5th.']))).toEqual([]);
    expect(hidden(call(['agent', 'What is your date of birth?'], ['caller', 'May I ask why?']))).toEqual([]);
  });

  it('says it was a date', () => {
    const marked = markPrivate(call(['agent', 'Date of birth, please.'], ['caller', 'June 9th 1990']));
    expect(marked.filter((w) => w.bleep).map((w) => w.reason)).toEqual(['date', 'date', 'date']);
  });
});

describe('addresses', () => {
  it('hides a street address with its house number', () => {
    expect(hidden(call(['caller', 'I live at 42 Maple Street, apartment 4B.']))).toEqual(['42', 'Maple', 'Street,', 'apartment', '4B.']);
    expect(hidden(call(['caller', "It's 1200 North Lake Shore Drive."]))).toEqual(['1200', 'North', 'Lake', 'Shore', 'Drive.']);
    expect(hidden(call(['caller', 'Send it to forty two Maple Avenue please.']))).toEqual(['forty', 'two', 'Maple', 'Avenue']);
    expect(markPrivate(call(['caller', 'I live at 42 Maple Street.']))[3].reason).toBe('address');
  });

  it('leaves numbers before ordinary words alone', () => {
    expect(hidden(call(['agent', 'We have 3 Great offers this week.']))).toEqual([]);
    expect(hidden(call(['agent', 'Take the 2nd left on Main Street.']))).toEqual([]);
    expect(hidden(call(['agent', 'Room 12, Dr. Patel will see you.']))).toEqual(['Patel']);
  });
});

describe('emails', () => {
  it('hides an address written out', () => {
    expect(hidden(call(['caller', 'Send it to daniel.brooks@example.com please.']))).toEqual(['daniel.brooks@example.com']);
  });

  it('hides an address spoken aloud', () => {
    expect(hidden(call(['caller', 'It is daniel dot brooks at example dot com thanks']))).toEqual(['daniel', 'dot', 'brooks', 'at', 'example', 'dot', 'com']);
    expect(hidden(call(['caller', 'My email is dbrooks at gmail.com okay']))).toEqual(['dbrooks', 'at', 'gmail.com']);
    expect(hidden(call(['caller', 'Use info at brightsmile dot co dot uk']))).toEqual(['info', 'at', 'brightsmile', 'dot', 'co', 'dot', 'uk']);
  });

  it('takes the digits and letters before the "at" with it', () => {
    expect(hidden(call(['caller', 'My email is dbrooks 22 at gmail dot com']))).toEqual(['dbrooks', '22', 'at', 'gmail', 'dot', 'com']);
  });

  it('leaves an ordinary "at" alone', () => {
    expect(hidden(call(['agent', 'We are at the corner of Main and Third.']))).toEqual([]);
    expect(hidden(call(['agent', 'I can do Friday at two.']))).toEqual([]);
  });
});

describe('spelled out', () => {
  it('hides letters said one by one', () => {
    expect(hidden(call(['caller', 'That is B R O O K S okay']))).toEqual(['B', 'R', 'O', 'O', 'K', 'S']);
    expect(hidden(call(['caller', 'It is spelled B-R-O-O-K-S.']))).toEqual(['B-R-O-O-K-S.']);
  });

  it('hides spelling with example words', () => {
    const text = 'B as in boy, R as in Robert, O as in orange.';
    expect(hidden(call(['caller', text]))).toEqual(text.split(' '));
  });

  it('leaves single letters in normal speech alone', () => {
    expect(hidden(call(['caller', 'I got a B in maths.']))).toEqual([]);
    expect(hidden(call(['caller', 'We went with plan B I think.']))).toEqual([]);
    expect(hidden(call(['caller', 'I have a question.']))).toEqual([]);
  });
});

describe('names', () => {
  it("hides the caller's name wherever it is said", () => {
    const got = hidden(call(['agent', 'Thank you for calling Bright Smile Dental. This is Ava.'], ['caller', 'Hi, my name is Daniel Brooks. Can I move my cleaning to Friday?'], ['agent', 'Of course, Daniel. One moment.']));
    expect(got).toEqual(['Daniel', 'Brooks.', 'Daniel.']);
  });

  it("shows the agent's own name, even when the caller says it", () => {
    expect(hidden(call(['agent', 'Hello, this is Ava from Bright Smile.'], ['caller', 'Thanks, Ava!']))).toEqual([]);
  });

  it('finds the name when only the agent says it', () => {
    expect(hidden(call(['agent', 'Hello, am I speaking with Daniel Brooks?'], ['caller', 'Yes, that is me.'], ['agent', "Great. Daniel's appointment is on Friday."]))).toEqual(['Daniel', 'Brooks?', "Daniel's"]);
    expect(hidden(call(['agent', 'Hi Daniel, this is Ava.'], ['caller', 'Hello.']))).toEqual(['Daniel,']);
    expect(hidden(call(['agent', 'Thank you, Priya. Have a great day, Priya!']))).toEqual(['Priya.', 'Priya!']);
  });

  it('finds names after a title', () => {
    expect(hidden(call(['agent', 'Good morning, Mr. Brooks.'], ['caller', 'Morning.']))).toEqual(['Brooks.']);
    expect(hidden(call(['caller', 'I am calling for Dr. Patel about my results.']))).toEqual(['Patel']);
  });

  it('takes the answer to "what is your name" as a name', () => {
    expect(hidden(call(['agent', 'Can I have your name, please?'], ['caller', 'Daniel Brooks.'], ['agent', 'Thanks, Daniel.']))).toEqual(['Daniel', 'Brooks.', 'Daniel.']);
    expect(hidden(call(['agent', 'Who am I speaking with?'], ['caller', 'Yes, Priya.']))).toEqual(['Priya.']);
    // An answer that is not a name stays.
    expect(hidden(call(['agent', 'Who am I speaking with?'], ['caller', 'Depends who is asking.']))).toEqual([]);
    expect(hidden(call(['agent', 'Can I have your name, please?'], ['caller', 'Give me a second.']))).toEqual([]);
  });

  it('handles names that are also ordinary words', () => {
    const got = hidden(call(['caller', 'My name is Will Baker.'], ['agent', 'Will you hold, Will? Will, are you there?']));
    expect(got).toEqual(['Will', 'Baker.', 'Will?', 'Will,']);
    expect(hidden(call(['caller', 'My name is April Jones.'], ['agent', 'Thank you, April.']))).toEqual(['April', 'Jones.', 'April.']);
  });

  it('hides people the caller mentions', () => {
    expect(hidden(call(['caller', 'My wife Sarah booked it.']))).toEqual(['Sarah']);
    expect(hidden(call(['caller', 'It should be under the name Brooks.']))).toEqual(['Brooks.']);
  });

  it('shows the business name, whoever says it', () => {
    expect(hidden(call(['agent', 'Thank you for calling Bright Smile Dental.'], ['caller', "It's Bright Smile, right?"]))).toEqual([]);
    expect(hidden(call(['agent', "Hi, it's Ava calling from Bright Smile Dental."], ['caller', 'This is Bright Smile?']))).toEqual([]);
  });

  it('does not take a later "this is" as the agent naming itself', () => {
    const got = hidden(call(['agent', 'Hi Daniel, this is Ava.'], ['caller', 'Hello.'], ['agent', "So this is Daniel's first visit?"]));
    expect(got).toEqual(['Daniel,', "Daniel's"]);
  });

  it('does not mistake ordinary words for names', () => {
    expect(hidden(call(['caller', "I'm calling about my bill."]))).toEqual([]);
    expect(hidden(call(['caller', 'This is great, thank you.']))).toEqual([]);
    expect(hidden(call(['caller', "It's Friday already?"]))).toEqual([]);
    expect(hidden(call(['agent', 'Of course, Friday works.']))).toEqual([]);
    expect(hidden(call(['agent', 'Sure, Monday. Got it, Tuesday.']))).toEqual([]);
    expect(hidden(call(['agent', 'I have Friday at ten thirty.']))).toEqual([]);
    expect(hidden(call(['caller', 'I am Sorry, what was that?']))).toEqual([]);
  });
});

describe('choices made by hand', () => {
  it('keeps a word someone chose to show', () => {
    const words = call(['caller', 'My name is Daniel Brooks.']);
    words[3] = { ...words[3], bleep: false, touched: true };
    const marked = markPrivate(words);
    expect(marked[3].bleep).toBe(false);
    expect(marked[4].bleep).toBe(true);
  });

  it('keeps a word someone chose to hide', () => {
    const words = call(['caller', 'I live on Maple Street.']);
    words[3] = { ...words[3], bleep: true, reason: 'manual', touched: true };
    const marked = markPrivate(words);
    expect(marked.filter((w) => w.bleep).map((w) => w.text)).toEqual(['Maple']);
    expect(marked[3].reason).toBe('manual');
  });

  it('clears old automatic marks when the text changes', () => {
    const first = markPrivate(call(['caller', 'My number is 415-555-0142.']));
    expect(first[3].bleep).toBe(true);
    const edited = first.map((w, i) => (i === 3 ? { ...w, text: 'unlisted.' } : w));
    expect(markPrivate(edited)[3].bleep).toBeFalsy();
  });

  it('does not change the list it was given', () => {
    const words = call(['caller', 'My number is 415-555-0142.']);
    const copy = JSON.parse(JSON.stringify(words));
    markPrivate(words);
    expect(words).toEqual(copy);
  });

  it('says why each word was hidden', () => {
    const marked = markPrivate(call(['caller', 'I am Daniel, 415-555-0142, d@example.com, B R O O K S']));
    const reasons = Object.fromEntries(marked.filter((w) => w.bleep).map((w) => [w.text, w.reason]));
    expect(reasons['Daniel,']).toBe('name');
    expect(reasons['415-555-0142,']).toBe('number');
    expect(reasons['d@example.com,']).toBe('email');
    expect(reasons['R']).toBe('spelled');
  });
});

describe('bleep spans', () => {
  it('covers each hidden word with a little extra on both sides', () => {
    const words: Word[] = [
      { text: 'call', start: 1, end: 1.3, speaker: 'caller' },
      { text: '415', start: 2, end: 2.4, speaker: 'caller', bleep: true },
    ];
    const spans = bleepSpans(words);
    expect(spans.length).toBe(1);
    expect(spans[0].start).toBeLessThan(2);
    expect(spans[0].start).toBeGreaterThan(1.8);
    expect(spans[0].end).toBeGreaterThan(2.4);
  });

  it('covers a run of hidden words with one tone and never starts before zero', () => {
    const words: Word[] = [
      { text: '415', start: 0.02, end: 0.5, speaker: 'caller', bleep: true },
      { text: '555', start: 0.6, end: 1.0, speaker: 'caller', bleep: true },
      { text: '0142', start: 1.1, end: 1.6, speaker: 'caller', bleep: true },
      { text: 'Daniel', start: 5, end: 5.4, speaker: 'agent', bleep: true },
    ];
    const spans = bleepSpans(words);
    expect(spans.length).toBe(2);
    expect(spans[0].start).toBe(0);
    expect(spans[0].end).toBeGreaterThan(1.6);
    expect(spans[1].start).toBeLessThan(5);
  });

  it('returns nothing when no word is hidden', () => {
    expect(bleepSpans([{ text: 'hi', start: 0, end: 1, speaker: 'agent' }])).toEqual([]);
    expect(bleepSpans([{ text: 'hi', start: 0, end: 1, speaker: 'agent' }], { speech: [{ start: 0, end: 1 }] })).toEqual([]);
  });

  // What a speech model returned for "It's four one five, five five five, zero one four two." (said 32.26 to 36.13 s):
  // the number comes back in two words that end a second and a half too early.
  const heard: Word[] = [
    { text: "It's", start: 32.06, end: 32.25, speaker: 'caller' },
    { text: '415.', start: 32.25, end: 32.77, speaker: 'caller', bleep: true },
    { text: '555-0142.', start: 34.04, end: 34.58, speaker: 'caller', bleep: true },
    { text: 'Got', start: 37.17, end: 37.36, speaker: 'agent' },
    { text: 'it.', start: 37.36, end: 37.6, speaker: 'agent' },
    { text: 'No,', start: 42.74, end: 43.04, speaker: 'caller' },
  ];
  const callerSpeech = [
    { start: 32.0, end: 33.15 },
    { start: 33.48, end: 34.6 },
    { start: 34.91, end: 36.19 },
    { start: 42.68, end: 44.09 },
  ];
  const agentSpeech = [{ start: 37.11, end: 42.2 }];
  const covered = (spans: { start: number; end: number }[], from: number, to: number) => spans.some((s) => s.start <= from && s.end >= to);

  it('covers the whole number when the speech model timed it badly, if it knows where that speaker talks', () => {
    const loose = bleepSpans(heard);
    expect(covered(loose, 34.97, 36.13)).toBe(false);
    const safe = bleepSpans(heard, { speech: { caller: callerSpeech, agent: agentSpeech } });
    for (const [from, to] of [[32.26, 33.09], [33.54, 34.54], [34.97, 36.13]]) expect(covered(safe, from, to)).toBe(true);
    // The words around it stay audible.
    const end = Math.max(...safe.map((s) => s.end));
    expect(end).toBeLessThan(37);
    expect(Math.min(...safe.map((s) => s.start))).toBeGreaterThanOrEqual(32);
  });

  it('does the same with one list of speech for everyone, without a blip on the next speaker', () => {
    const safe = bleepSpans(heard, { speech: [...callerSpeech, ...agentSpeech] });
    for (const [from, to] of [[32.26, 33.09], [33.54, 34.54], [34.97, 36.13]]) expect(covered(safe, from, to)).toBe(true);
    expect(Math.max(...safe.map((s) => s.end))).toBeLessThan(37);
  });

  it('stops at the words on both sides and does not look further than its reach', () => {
    const words: Word[] = [
      { text: 'is', start: 8.18, end: 8.36, speaker: 'caller' },
      { text: 'Daniel', start: 8.36, end: 8.6, speaker: 'caller', bleep: true },
      { text: 'Can', start: 9.3, end: 9.5, speaker: 'caller' },
    ];
    const speech = [{ start: 7.7, end: 10 }, { start: 20, end: 22 }];
    const spans = bleepSpans(words, { speech });
    expect(spans).toHaveLength(1);
    // From a quarter second into the word before to where the next word starts: the name's late end is covered, "Can" is heard.
    expect(spans[0].start).toBeCloseTo(8.11, 6);
    expect(spans[0].end).toBeCloseTo(9.3, 6);
    // A last word with nothing after it reaches only so far.
    const alone = bleepSpans([{ text: 'Daniel', start: 8.36, end: 8.6, speaker: 'caller', bleep: true }], { speech: [{ start: 8, end: 30 }], reach: 2 });
    expect(alone).toHaveLength(1);
    expect(alone[0].start).toBeCloseTo(8, 6);
    expect(alone[0].end).toBeCloseTo(10.6, 6);
  });

  it('leaves the word before a pause alone', () => {
    const words: Word[] = [
      { text: 'course,', start: 12.91, end: 13.39, speaker: 'agent' },
      { text: 'Daniel.', start: 13.72, end: 14.02, speaker: 'agent', bleep: true },
      { text: 'One', start: 15.15, end: 15.36, speaker: 'agent' },
    ];
    const speech = [{ start: 12.73, end: 13.45 }, { start: 13.71, end: 14.38 }, { start: 15.09, end: 17.15 }];
    const spans = bleepSpans(words, { speech });
    expect(spans).toHaveLength(1);
    expect(spans[0].start).toBeCloseTo(13.62, 6);
    expect(spans[0].end).toBeCloseTo(14.38, 6);
  });

  it('leaves a speaker without speech information as before', () => {
    const words: Word[] = [{ text: 'Daniel', start: 5, end: 5.4, speaker: 'agent', bleep: true }];
    expect(bleepSpans(words, { speech: { caller: [{ start: 0, end: 60 }] } })).toEqual(bleepSpans(words));
  });
});
