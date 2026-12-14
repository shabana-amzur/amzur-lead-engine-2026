// The lead page talks ABOUT the company, so text taken from its job post,
// LinkedIn post or website is shown in the third person: "join our growing
// team" -> "join their growing team", "you will be" -> "the person will be"
// (user, 2026-12-14: "make the information as tool is talking about them").
// Display only: the saved text stays as written, and anything shown in
// quotation marks is left alone.

// "you" is the person hired in a job post. Elsewhere it is the reader (a
// provider in a LinkedIn post, a customer on a website), so it stays.
type Options = { job?: boolean };

const APOS = "['’]";
const SENTENCE_START = /(^|[.!?…]["”)]?\s+|\n\s*|[•●→]\s*)$/;

const FIRST_PERSON: [RegExp, string][] = [
  [new RegExp(`\\b(?:we${APOS}re|we are)\\b`, 'gi'), 'they are'],
  [new RegExp(`\\bwe${APOS}ve\\b`, 'gi'), 'they have'],
  [new RegExp(`\\bwe${APOS}ll\\b`, 'gi'), 'they will'],
  [new RegExp(`\\bwe${APOS}d\\b`, 'gi'), 'they would'],
  [/\bwe\b/gi, 'they'],
  [/\bourselves\b/gi, 'themselves'],
  [/\bours\b/gi, 'theirs'],
  [/\bour\b/gi, 'their'],
  // Lowercase or "Us" only: "US" is the country.
  [/\b[Uu]s\b/g, 'them'],
  // "I" only as a pronoun: not "Phase I" or "Engineer I".
  [new RegExp(`\\b(?:I${APOS}m|I am)\\b`, 'g'), 'they are'],
  [/\bam I\b/g, 'are they'],
  [/\bI was\b/g, 'they were'],
  [new RegExp(`\\bI${APOS}ve\\b`, 'g'), 'they have'],
  [new RegExp(`\\bI${APOS}ll\\b`, 'g'), 'they will'],
  [new RegExp(`\\bI${APOS}d\\b`, 'g'), 'they would'],
  [/(?<!\b(?:phase|class|type|level|part|tier|stage|title|volume|engineer|developer|analyst|administrator|specialist|manager|consultant|architect) )\bI(?= [a-z])/gi, 'they'],
  [/\bmyself\b/gi, 'themselves'],
  [/\bmine\b/g, 'theirs'],
  [/\bmy\b/gi, 'their'],
  [/\b[Mm]e\b/g, 'them'],
];

const MODALS = 'will|can|should|may|must|could|would|might|shall';
const ADVERBS = 'also|already|always|never|really|truly|currently|regularly|often|either|genuinely|just|simply|still';
// Before "you" when it is the subject: "if you love ...", "what you build ...".
const SUBJECT_BEFORE = /(^|[.!?…:;,(–—-]\s*|\n\s*|\b(?:if|when|where|that|what|whatever|how|as|and|because|while|which|why|who|whether|once|before|after|since|so|but|or|work)\s+)$/i;
const NOT_VERBS = /^(?:to|for|with|in|on|at|by|from|of|and|or|but|the|a|an|as|if|when|who|what|how|into|through|about|every|each|more|all|up|out|not)$/i;

const thirdPerson = (verb: string) => {
  if (/^have$/i.test(verb)) return 'has';
  if (/^do$/i.test(verb)) return 'does';
  if (/^are$/i.test(verb)) return 'is';
  if (/^were$/i.test(verb)) return 'was';
  if (/(ed|ought|ent)$/i.test(verb) && !/^(need|feed|speed|proceed|succeed|exceed|present|represent|invent|prevent|implement|document|augment|complement|supplement|experiment|segment)$/i.test(verb)) return verb;
  if (/[^aeiou]y$/i.test(verb)) return `${verb.slice(0, -1)}ies`;
  return /(s|x|z|ch|sh|o)$/i.test(verb) ? `${verb}es` : `${verb}s`;
};

/** "the person" with a capital where a sentence starts, or where the original had one mid-title. */
const cased = (original: string, replacement: string, before: string) => {
  if (/^[A-Z]{2,}$/.test(original.replace(/[^A-Za-z]/g, ''))) return replacement.toUpperCase();
  const pronounI = /^I\b/.test(original);
  return (pronounI ? SENTENCE_START.test(before) : /^[A-Z]/.test(original)) ? replacement.charAt(0).toUpperCase() + replacement.slice(1) : replacement;
};

const swap = (text: string, pattern: RegExp, replacement: string) =>
  text.replace(pattern, (...args) => {
    const match = args[0] as string;
    const offset = args[args.length - 2] as number;
    return cased(match, replacement, text.slice(0, offset));
  });

function personHired(text: string): string {
  let out = text;
  out = swap(out, new RegExp(`\\b(?:you${APOS}re)\\b`, 'gi'), 'the person is');
  out = swap(out, new RegExp(`\\byou${APOS}ve\\b`, 'gi'), 'the person has');
  out = swap(out, new RegExp(`\\byou${APOS}ll\\b`, 'gi'), 'the person will');
  out = swap(out, new RegExp(`\\byou${APOS}d\\b`, 'gi'), 'the person would');
  out = swap(out, /\bare you\b/gi, 'is the person');
  out = swap(out, /\bdo you\b/gi, 'does the person');
  out = swap(out, /\bhave you\b/gi, 'has the person');
  out = out.replace(new RegExp(`\\b(you) (?=(?:(?:${ADVERBS}) )?(?:${MODALS})\\b)`, 'gi'), (match, you, offset) => `${cased(you, 'the person', out.slice(0, offset))} `);
  // "you are", "you have", "what you build": the verb changes with the subject.
  const beforeVerbs = out;
  out = out.replace(new RegExp(`\\b(you) ((?:(?:${ADVERBS}) )?)([a-z]+)\\b`, 'gi'), (match, you, adverb, verb, offset) => {
    const before = beforeVerbs.slice(0, offset);
    const person = cased(you, 'the person', before);
    const subject = /^(?:are|were|have|do)$/i.test(verb) || (SUBJECT_BEFORE.test(before) && !NOT_VERBS.test(verb));
    return `${person} ${adverb}${subject ? thirdPerson(verb) : verb}`;
  });
  out = swap(out, /\byou\b/gi, 'the person');
  out = swap(out, /\byourself\b/gi, 'themselves');
  out = swap(out, /\byours\b/gi, 'theirs');
  return swap(out, /\byour\b/gi, 'their');
}

// Text in quotation marks is the company's own words: kept exactly.
const QUOTED = /(“[^”]*”|"[^"\n]*")/;

/** Source text in the third person. Returns null for empty text. */
export function theirVoice(text: string | null | undefined, { job = false }: Options = {}): string | null {
  if (!text) return null;
  return text
    .split(QUOTED)
    .map((part, i) => {
      if (i % 2) return part;
      const told = job ? personHired(part) : part;
      return FIRST_PERSON.reduce((value, [pattern, replacement]) => swap(value, pattern, replacement), told);
    })
    .join('');
}

/** A heading: "What You'll Own" -> "What the person will own", "About Us" -> "About them". */
export function theirHeading(title: string, options: Options = {}): string {
  const told = theirVoice(title, options) || title;
  if (told === title) return title;
  return told
    .split(' ')
    .map((word, i) => (i > 0 && /^[A-Z][a-z’']*[?!:]?$/.test(word) ? word.toLowerCase() : word))
    .join(' ');
}
