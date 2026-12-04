export const POINTS_PER_ANSWER = 10;

export const DAILY_LIMIT = 8;
const units = {
  greetings: [['Hallo sagen', 'hello thanks'], ['Nach dem Befinden fragen', 'how-man how-woman']],
  'intro-words': [['Vom Namen sprechen', 'word-schu word-esmak word-esmi'], ['Über Personen sprechen', 'word-ana word-enta'], ['Herkunft ausdrücken', 'word-men word-wen word-almanya']],
  intro: [['Namen austauschen', 'your-name my-name'], ['Über Herkunft sprechen', 'from-where from-germany']],
  'cafe-words': [['Getränke benennen', 'word-ahwe word-schay'], ['Einen Wunsch äußern', 'word-baddi word-ma']],
  cafe: [['Wasser bestellen', 'water want-water'], ['Eine Bestellung ändern', 'want-coffee no-tea']],
};

export function buildCourse(lessons, translations, listening, dialogues) {
  const all = [...translations, ...listening, ...dialogues];
  return lessons.map(lesson => {
    const phases = units[lesson.id].map(([label, ids]) => {
      const pairs = ids.split(' ');
      const find = (id, target, mode) => all.find(e => e.pair.id === id && e.target === target && e.mode === mode);
      const items = [...pairs.map((id,i) => find(id,'de', i % 2 ? 'listen' : undefined)),
        ...pairs.map(id => find(id,'lb')), ...pairs.map((id,i) => find(id,'de', i % 2 ? undefined : 'listen')),
        ...dialogues.filter(e => pairs.includes(e.pair.id))];
      return { label, items, marker: `unit-${pairs[0]}:lb` };
    });
    return { ...lesson, phases };
  });
}
export const skillId = e => `${e.pair.id}:${e.target}`;
export function dailyItems(all, progress, legacy, memory, used, now = Date.now()) {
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
    .slice(0, Math.max(0, DAILY_LIMIT-used)).map(item => item.exercise);
}
function previouslyFinished(e, progress) {
  const oldPhase = e.mode === 'dialogue' ? 'dialog' : e.mode === 'listen' ? 'hoeren' : e.target === 'lb' ? 'schreiben' : 'lesen';
  return progress.get(e.id) === 'solved' || progress.has(`path-${e.pair.lesson}-${oldPhase}:lb`);
}
export function phaseComplete(phase, progress) {
  return progress.get(phase.marker) === 'solved' || phase.items.every(e => previouslyFinished(e, progress));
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
