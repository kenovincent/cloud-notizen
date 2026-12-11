export const lessons = [
  { id: 'greetings', title: 'Begrüßen' },
  { id: 'intro-words', title: 'Wörter zur Person' },
  { id: 'intro', title: 'Sich vorstellen' },
  { id: 'cafe-words', title: 'Wörter im Café' },
  { id: 'cafe', title: 'Im Café' },
];

export const words = {
  marhaba: ['marhaba', 'hallo'],
  schukran: ['schukran / merci', 'danke'],
  kifak: ['kifak', 'wie geht’s dir? (zu einem Mann)'],
  kifik: ['kifik', 'wie geht’s dir? (zu einer Frau)'],
  schu: ['schu', 'was'],
  esmak: ['esmak', 'dein Name (zu einem Mann)'],
  esmi: ['esmi', 'mein Name'],
  ana: ['ana', 'ich'],
  men: ['men', 'aus / von'],
  wen: ['wen', 'wo'],
  enta: ['enta', 'du (zu einem Mann)'],
  almanya: ['Almanya', 'Deutschland'],
  mayy: ['mayy', 'Wasser'],
  ahwe: ['ahwe', 'Kaffee'],
  schay: ['schay', 'Tee'],
  baddi: ['baddi', 'ich möchte / ich will'],
  ma: ['ma', 'nicht (z. B. in „ma baddi“)'],
};

export const rules = {
  address: {
    title: 'Anrede mit -ak und -ik',
    text: 'In diesen Wendungen steht -ak für die Anrede eines Mannes und -ik für die Anrede einer Frau. Die Endung hängt an der Wendung oder am Nomen.',
    example: 'kifak? / kifik? · Wie geht’s dir?',
  },
  possession: {
    title: 'Mein Name, dein Name',
    text: 'Im Libanesischen hängen Formen wie „mein“ oder „dein“ oft am Nomen. Bei „esm“ (Name) lernst du hier die Endungen -i für „mein“ und -ak für „dein“, wenn du mit einem Mann sprichst.',
    example: 'esmi · mein Name   |   esmak · dein Name',
  },
  copula: {
    title: '„Sein“ im Präsens',
    text: 'In Sätzen wie „Ich bin aus Deutschland“ und „Ich heiße Mira“ kann das Libanesische die Wörter direkt nebeneinanderstellen. In diesen Beispielen steht kein eigenes Wort für „bin“ oder „ist“.',
    example: 'Ana men Almanya. · Ich bin aus Deutschland.',
  },
  origin: {
    title: 'Nach der Herkunft fragen',
    text: '„Men“ bedeutet „aus“ oder „von“, „wen“ bedeutet „wo“. Zusammen fragt „men wen“ nach der Herkunft. „Enta“ ist hier das „du“ für einen Mann.',
    example: 'Men wen enta? · Woher kommst du?',
  },
  want: {
    title: 'Mit baddi etwas bestellen',
    text: '„Baddi“ bedeutet „ich möchte“ oder „ich will“. Nenne direkt danach, was du möchtest.',
    example: 'Baddi mayy. · Ich möchte Wasser.',
  },
  negation: {
    title: 'Mit ma verneinen',
    text: 'Setze „ma“ vor „baddi“, um aus „ich möchte“ ein „ich möchte nicht“ zu machen.',
    example: 'Ma baddi schay. · Ich möchte keinen Tee.',
  },
};

export const pairs = [
  { id: 'hello', lesson: 'greetings', de: 'Hallo!', lb: 'Marhaba!', deAlt: ['Hi', 'Guten Tag'], words: ['marhaba'] },
  { id: 'thanks', lesson: 'greetings', de: 'Danke!', lb: 'Schukran!', deAlt: ['Vielen Dank', 'Dankeschön', 'Danke schön'], lbAlt: ['merci'], words: ['schukran'] },
  { id: 'how-man', lesson: 'greetings', de: 'Wie geht es dir?', lb: 'Kifak?', deAlt: ['Wie geht’s dir', 'Wie gehts', 'Wie geht es dir denn'], context: 'Du sprichst mit einem Mann.', words: ['kifak'], rules: ['address'] },
  { id: 'how-woman', lesson: 'greetings', de: 'Wie geht es dir?', lb: 'Kifik?', deAlt: ['Wie geht’s dir', 'Wie gehts', 'Wie geht es dir denn'], context: 'Du sprichst mit einer Frau.', words: ['kifik'], rules: ['address'] },
  { id: 'your-name', lesson: 'intro', de: 'Wie heißt du?', lb: 'Schu esmak?', deAlt: ['Was ist dein Name', 'Wie ist dein Name'], lbAlt: ['Schoo ismak', 'Schu ismak', 'Schoo esmak'], context: 'Du sprichst mit einem Mann.', words: ['schu', 'esmak'], rules: ['address', 'possession'] },
  { id: 'my-name', lesson: 'intro', de: 'Ich heiße Mira.', lb: 'Esmi Mira.', lbAlt: ['Ismi Mira', 'Esme Mira', 'Ana esmi Mira', 'Ana ismi Mira', 'Ana esme Mira'], deAlt: ['Mein Name ist Mira', 'Ich bin Mira'], words: ['esmi', 'ana'], rules: ['possession', 'copula'] },
  { id: 'from-where', lesson: 'intro', de: 'Woher kommst du?', lb: 'Men wen enta?', lbAlt: ['Min wen enta', 'Men wein enta', 'Min wein enta', 'Men wen inta', 'Min wen inta', 'Enta men wen', 'Enta min wen'], deAlt: ['Wo kommst du her', 'Woher bist du', 'Aus welchem Land kommst du'], context: 'Du sprichst mit einem Mann.', words: ['men', 'wen', 'enta'], rules: ['origin'] },
  { id: 'from-germany', lesson: 'intro', de: 'Ich komme aus Deutschland.', lb: 'Ana men Almanya.', lbAlt: ['Ana min Almanya', 'Ana men Almania', 'Ana min Almania'], deAlt: ['Ich bin aus Deutschland', 'Ich stamme aus Deutschland'], words: ['ana', 'men', 'almanya'], rules: ['copula', 'origin'] },
  { id: 'water', lesson: 'cafe', de: 'Wasser', lb: 'Mayy', lbAlt: ['May', 'Mai'], deAlt: ['das Wasser'], words: ['mayy'] },
  { id: 'want-water', lesson: 'cafe', de: 'Ich möchte Wasser.', lb: 'Baddi mayy.', lbAlt: ['Badde mayy', 'Baddi may', 'Badde may', 'Baddi mai', 'Badde mai'], deAlt: ['Ich will Wasser', 'Ich hätte gern Wasser', 'Ich hätte gerne Wasser'], words: ['baddi', 'mayy'], rules: ['want'] },
  { id: 'want-coffee', lesson: 'cafe', de: 'Ich möchte einen Kaffee.', lb: 'Baddi ahwe.', lbAlt: ['Badde ahwe', 'Baddi kahwe', 'Badde kahwe'], deAlt: ['Ich möchte Kaffee', 'Ich will Kaffee', 'Ich will einen Kaffee', 'Ich hätte gern einen Kaffee', 'Ich hätte gerne einen Kaffee', 'Ich hätte gern Kaffee', 'Ich hätte gerne Kaffee'], words: ['baddi', 'ahwe'], rules: ['want'] },
  { id: 'no-tea', lesson: 'cafe', de: 'Ich möchte keinen Tee.', lb: 'Ma baddi schay.', lbAlt: ['Ma badde schay', 'Ma baddi schai', 'Ma badde schai'], deAlt: ['Ich will keinen Tee', 'Ich möchte nicht Tee'], words: ['ma', 'baddi', 'schay'], rules: ['want', 'negation'] },
  { id: 'word-schu', lesson: 'intro-words', de: 'Was?', lb: 'Schu?', lbAlt: ['Schoo'], clip: 'schu', words: ['schu'] },
  { id: 'word-esmak', lesson: 'intro-words', de: 'Dein Name', lb: 'Esmak', lbAlt: ['Ismak'], context: 'Du sprichst mit einem Mann.', clip: 'esmak', words: ['esmak'], rules: ['possession'] },
  { id: 'word-esmi', lesson: 'intro-words', de: 'Mein Name', lb: 'Esmi', lbAlt: ['Ismi', 'Esme'], clip: 'esmi', words: ['esmi'], rules: ['possession'] },
  { id: 'word-ana', lesson: 'intro-words', de: 'Ich', lb: 'Ana', clip: 'ana', words: ['ana'] },
  { id: 'word-men', lesson: 'intro-words', de: 'Aus', lb: 'Men', deAlt: ['Von'], lbAlt: ['Min'], context: 'Du gibst die Herkunft an.', clip: 'men', words: ['men'], rules: ['origin'] },
  { id: 'word-wen', lesson: 'intro-words', de: 'Wo?', lb: 'Wen?', lbAlt: ['Wein'], clip: 'wen', words: ['wen'] },
  { id: 'word-enta', lesson: 'intro-words', de: 'Du', lb: 'Enta', lbAlt: ['Inta'], context: 'Du sprichst mit einem Mann.', clip: 'enta', words: ['enta'] },
  { id: 'word-almanya', lesson: 'intro-words', de: 'Deutschland', lb: 'Almanya', lbAlt: ['Almania'], clip: 'almanya', words: ['almanya'] },
  { id: 'word-ahwe', lesson: 'cafe-words', de: 'Kaffee', lb: 'Ahwe', deAlt: ['Der Kaffee'], lbAlt: ['Kahwe'], clip: 'ahwe', words: ['ahwe'] },
  { id: 'word-schay', lesson: 'cafe-words', de: 'Tee', lb: 'Schay', deAlt: ['Der Tee'], lbAlt: ['Schai'], clip: 'schay', words: ['schay'] },
  { id: 'word-baddi', lesson: 'cafe-words', de: 'Ich möchte', lb: 'Baddi', deAlt: ['Ich will', 'Ich hätte gern', 'Ich hätte gerne'], lbAlt: ['Badde'], clip: 'baddi', words: ['baddi'], rules: ['want'] },
  { id: 'word-ma', lesson: 'cafe-words', de: 'Nicht', lb: 'Ma', context: 'Die Verneinung vor „baddi“.', clip: 'ma', words: ['ma'], rules: ['negation'] },
];

export const exercises = pairs.flatMap((pair) => ['lb', 'de'].map((target) => ({
  id: `${pair.id}:${target}`,
  target,
  pair,
})));

export const listeningExercises = pairs.map((pair) => ({
  id: `listen-${pair.id}:de`,
  target: 'de',
  mode: 'listen',
  pair,
}));

const scenes = [
  { id: 'greeting', title: 'Die erste Begegnung', says: 'hello', answer: 'hello', cue: 'Begrüße dein Gegenüber zurück.' },
  { id: 'name', title: 'Sich vorstellen', says: 'your-name', answer: 'my-name', cue: 'Antworte als Mira.' },
  { id: 'origin', title: 'Über deine Herkunft sprechen', says: 'from-where', answer: 'from-germany', cue: 'Sag, dass du aus Deutschland kommst.' },
  { id: 'cafe', title: 'Im Café bestellen', says: 'hello', answer: 'want-water', cue: 'Du sitzt im Café. Sag, dass du Wasser möchtest.' },
];

export const dialogueExercises = scenes.map(({ id, title, says, answer, cue }) => {
  const question = pairs.find((pair) => pair.id === says);
  const response = pairs.find((pair) => pair.id === answer);
  return {
    id: `dialogue-${id}:lb`,
    target: 'lb',
    mode: 'dialogue',
    scene: { title, cue, spoken: question.lb, clip: question.clip ?? question.id },
    pair: { ...response, words: [...new Set([...question.words, ...response.words])] },
  };
});

const arabicTargets = {
  hello: ['مرحبا'],
  thanks: ['شكرا'],
  'how-man': ['كيفَك', 'كيفاك'],
  'how-woman': ['كيفِك', 'كيفيك'],
  'your-name': ['شو اسمك', 'شو إسمك'],
  'my-name': ['اسمي ميرا'],
  'from-where': ['من وين أنت', 'من وين انتا'],
  'from-germany': ['أنا من ألمانيا'],
  water: ['مي', 'ميه', 'مية'],
  'want-water': ['بدي مي', 'بدي ميه', 'بدي مية'],
  'want-coffee': ['بدي قهوة', 'بدي قهوه'],
  'no-tea': ['ما بدي شاي'],
  'word-schu': ['شو'],
  'word-esmak': ['اسمك'],
  'word-esmi': ['اسمي'],
  'word-ana': ['أنا'],
  'word-men': ['من'],
  'word-wen': ['وين'],
  'word-enta': ['أنت', 'انتا'],
  'word-almanya': ['ألمانيا'],
  'word-ahwe': ['قهوة', 'قهوه'],
  'word-schay': ['شاي'],
  'word-baddi': ['بدي'],
  'word-ma': ['ما'],
};

export const speakingExercises = pairs.filter(pair => arabicTargets[pair.id]).map(pair => ({
  id: `speak-${pair.id}:lb`, target: 'lb', mode: 'speak', pair, arabicTargets: arabicTargets[pair.id],
}));

function normalizedArabic(text) {
  return text.normalize('NFKC').replace(/[ـ\u064B-\u0652\u0670\u061C\u200E\u200F]/gu, '')
    .replace(/[أإٱ]/gu, 'ا').replace(/[\p{P}\s]+/gu, ' ').trim();
}

export function matchesSpeech(exercise, transcript) {
  // Some recognizers preserve the vowel distinguishing kifak from kifik.
  if (exercise.pair.id === 'how-man' && /فِ/.test(transcript)) return false;
  if (exercise.pair.id === 'how-woman' && /فَ/.test(transcript)) return false;
  const heard = normalizedArabic(transcript);
  return exercise.arabicTargets.some(target => normalizedArabic(target) === heard);
}

const pairById = new Map(pairs.map(pair => [pair.id, pair]));
const alternateTranslations = {
    thanks: ['مرسي', 'ميرسي'],
    'my-name': ['أنا اسمي ميرا'],
    'from-where': ['أنت من وين', 'انتا من وين'],
};
for (const exercise of exercises.filter(e => e.target === 'lb')) {
  exercise.mode = 'produce';
  exercise.arabicTargets = [...arabicTargets[exercise.pair.id], ...(alternateTranslations[exercise.pair.id] ?? [])];
}

const matchGroups = [
  ['hello', 'thanks'], ['how-man', 'how-woman'],
  ['word-schu', 'word-esmak', 'word-esmi'], ['word-ana', 'word-enta'],
  ['word-men', 'word-wen', 'word-almanya'], ['word-ahwe', 'word-schay'],
  ['word-baddi', 'word-ma'], ['water', 'word-ahwe', 'word-schay'],
];
const matches = matchGroups.map(ids => {
  const members = ids.map(id => pairById.get(id));
  const pair = { ...members[0], words: [...new Set(members.flatMap(p => p.words))] };
  return { id: `match-${pair.id}:de`, target: 'de', mode: 'match', pair, members,
    prompt: 'Welche Wörter gehören zusammen?',
    solution: members.map(p => p.lb + ' – ' + words[p.words[0]][1]).join(' · ') };
});
const puzzles = pairs.filter(p => p.lb.trim().includes(' ')).map(pair => ({
  id: `puzzle-${pair.id}:lb`, target: 'lb', mode: 'puzzle', pair,
  tokens: pair.lb.toLowerCase().replace(/[.!?]/g, '').split(' '), prompt: pair.de,
}));
const clips = [
  ['my-name', ['your-name','my-name'], 'Wie heißt die Person?', ['Mira','Mia','Amira']],
  ['from-germany', ['from-where','from-germany'], 'Woher kommt die Person?', ['Aus Deutschland','Aus dem Libanon','Aus Österreich']],
  ['want-water', ['hello','want-water','thanks'], 'Was wird bestellt?', ['Wasser','Kaffee','Tee']],
  ['no-tea', ['hello','no-tea','want-coffee'], 'Was möchte der Gast trinken?', ['Kaffee','Tee','Wasser']],
].map(([id, turns, prompt, choices]) => ({
  id: `story-${id}:de`, target: 'de', mode: 'story', prompt, choices, turns, solution: choices[0],
  pair: { ...pairById.get(id), words: [...new Set(turns.flatMap(key => pairById.get(key).words))] },
}));
export const activities = [...matches, ...puzzles, ...clips];
export const allExercises = [...exercises, ...listeningExercises, ...dialogueExercises, ...speakingExercises, ...activities];

export function normalize(value) {
  return value.toLowerCase()
    .replaceAll('ß', 'ss')
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function isCorrect(exercise, answer) {
  const { pair, target } = exercise;
  const clean = target === 'lb'
    ? (text) => normalize(text).replaceAll('sch', 'sh')
    : normalize;
  return [pair[target], ...(pair[target + 'Alt'] ?? [])].some((variant) => clean(variant) === clean(answer));
}
