export const POINTS_PER_ANSWER = 10;

export const ROUND_SIZE = 8;
const units = {
  greetings: ['hello thanks', 'how-man how-woman'],
  'intro-words': ['word-schu word-esmak word-esmi', 'word-ana word-enta', 'word-men word-wen word-almanya'],
  intro: ['your-name my-name', 'from-where from-germany'],
  'cafe-words': ['word-ahwe word-schay', 'word-baddi word-ma'],
  cafe: ['water want-water', 'want-coffee no-tea'],
};

export function buildCourse(lessons, translations, listening, dialogues, speaking = [], activities = [], includeSpeaking = true) {
  const all = [...translations, ...listening, ...dialogues];
  return lessons.map(lesson => {
    const phases = units[lesson.id].map((ids, index) => {
      const pairs = ids.split(' ');
      const find = (id, target, mode) => all.find(e => e.pair.id === id && e.target === target && (e.mode === mode || (!mode && e.mode === 'produce')));
      const oldItems = [...pairs.map((id,i) => find(id,'de', i % 2 ? 'listen' : undefined)),
        ...pairs.map(id => find(id,'lb')), ...pairs.map((id,i) => find(id,'de', i % 2 ? undefined : 'listen')),
        ...dialogues.filter(e => pairs.includes(e.pair.id)), ...speaking.filter(e => pairs.includes(e.pair.id))];
      const items = [...pairs.map(id => find(id, 'de')),
        ...activities.filter(e => e.mode === 'match' && pairs.includes(e.pair.id)),
        ...pairs.flatMap(id => [
          ...activities.filter(e => e.pair.id === id && e.mode === 'puzzle'), find(id,'lb'),
          ...activities.filter(e => e.pair.id === id && e.mode === 'story'),
          ...dialogues.filter(e => e.pair.id === id),
          ...(includeSpeaking ? speaking.filter(e => e.pair.id === id) : []),
        ])];
      return { oldItems, label: `Abschnitt ${index + 1}`, items, marker: `unit-${pairs[0]}:lb` };
    });
    return { ...lesson, phases };
  });
}
const separateSkill = e => ['speak','puzzle','match','story'].includes(e.mode);
export const skillId = e => separateSkill(e) ? e.id : `${e.pair.id}:${e.target}`;
export function dailyItems(all, progress, legacy, memory, now = Date.now()) {
  const groups = new Map();
  for (const e of all) {
    if (!progress.has(e.id)) continue;
    const key = skillId(e);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  return [...groups].map(([key, formats]) => {
    const row = memory.get(key);
    const due = row ? Date.parse(row.card.due) : Math.min(...formats.map(e => Date.parse(legacy.get(e.id)?.due_at) || 0));
    const exercise = formats[(row?.revision ?? Number(formats[0].target === 'de')) % formats.length];
    return { exercise, due };
  }).filter(item => item.due <= now).sort((a,b) => a.due-b.due)
    .map(item => item.exercise);
}
// Keep the initial rounds fixed. Only missed first attempts enter the retry rounds.
export function pathRounds(path) {
  const initial = path.initial_tasks;
  const retries = initial.filter((_, index) => path.answers[index] === false);
  const rounds = [];
  let offset = 0;
  for (const [tasks, retry] of [[initial, false], [retries, true]]) {
    for (let i = 0; i < tasks.length; i += ROUND_SIZE) {
      const ids = tasks.slice(i, i + ROUND_SIZE);
      const answered = Math.max(0, Math.min(ids.length, path.answers.length - offset));
      rounds.push({ ids, offset, answered, retry, done: answered === ids.length });
      offset += ids.length;
    }
  }
  return rounds;
}

function previouslyFinished(e, progress) {
  if (separateSkill(e)) return progress.get(e.id) === 'solved';
  const oldPhase = e.mode === 'dialogue' ? 'dialog' : e.mode === 'listen' ? 'hoeren' : e.target === 'lb' ? 'schreiben' : 'lesen';
  return progress.get(e.id) === 'solved' || progress.has(`path-${e.pair.lesson}-${oldPhase}:lb`);
}
export function phaseComplete(phase, progress) {
  return progress.get(phase.marker) === 'solved' || phase.oldItems.every(e => previouslyFinished(e, progress)) || phase.items.every(e => previouslyFinished(e, progress));
}

export function lessonComplete(lesson, progress) {
  return lesson.phases.every((phase) => phaseComplete(phase, progress));
}

export function nextPathAction(course, progress, replay) {
  if (replay) {
    const phase = replay.lesson.phases[replay.index];
    return { kind: 'phase', lesson: replay.lesson, phase, items: phase.items };
  }
  const nextIndex = course.findIndex((lesson) => !lessonComplete(lesson, progress));
  if (nextIndex < 0) return { kind: 'done' };
  const lesson = course[nextIndex];
  const phase = lesson.phases.find(item => !phaseComplete(item, progress));
  const items = phase.items.filter(e => !previouslyFinished(e, progress));
  return { kind: 'phase', lesson, phase, items, marker: phase.marker };
}

export function wordSkill(id, progress, cards) {
  const card = cards.get(id);
  if (card?.stage >= 3) return 'Gefestigt';
  if (card?.stage === 0 || progress.get(id) === 'revealed') return 'Wiederholen';
  if (card || progress.get(id) === 'solved') return 'Geübt';
  return 'Offen';
}

export function makeRound(id, items, title) {
  return {
    id, title, items,
    queue: items.map((exercise) => ({ exercise, retry: false })),
    index: 0,
    results: new Map(),
  };
}

export function recordAnswer(round, correct, helped, submitted) {
  const { exercise, retry } = round.queue[round.index];
  if (retry) {
    round.results.get(exercise.id).recalled = correct;
    return;
  }
  const status = helped ? 'supported' : correct ? 'correct' : 'incorrect';
  round.results.set(exercise.id, { exercise, status, submitted });
  if (status !== 'correct' && round.action?.kind !== 'review') round.queue.push({ exercise, retry: true });
}

export function calculateScore(round) {
  const results = [...round.results.values()];
  const correctCount = results.filter(({ status }) => status === 'correct').length;
  return { results, correctCount, points: correctCount * POINTS_PER_ANSWER };
}
