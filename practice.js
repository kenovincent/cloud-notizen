export const POINTS_PER_ANSWER = 10;

export function buildCourse(lessons, translations, listening, dialogues) {
  return lessons.map((lesson) => {
    const inLesson = ({ pair }) => pair.lesson === lesson.id;
    const items = translations.filter(inLesson);
    const phases = [
      { id: 'lesen', label: 'Lesen', description: 'Lies die Umschrift und übersetze ins Deutsche.', items: items.filter(({ target }) => target === 'de') },
      { id: 'hoeren', label: 'Hören', description: 'Hör zu und übersetze ins Deutsche. Die Umschrift kannst du bei Bedarf einblenden.', items: listening.filter(inLesson) },
      { id: 'schreiben', label: 'Schreiben', description: 'Übersetze aus dem Kopf ins Libanesische.', items: items.filter(({ target }) => target === 'lb') },
      { id: 'dialog', label: 'Mini-Dialog', description: 'Hör dein Gegenüber und antworte auf Libanesisch.', items: dialogues.filter(inLesson) },
    ].filter(({ items }) => items.length).map((phase) => ({ ...phase, marker: `path-${lesson.id}-${phase.id}:lb` }));
    return { ...lesson, phases };
  });
}

export function getDueExercises(exercises, progress, cards, now = Date.now()) {
  return exercises.filter(({ id }) => {
    const card = cards.get(id);
    return card ? Date.parse(card.due_at) <= now : progress.has(id);
  }).sort((first, second) => {
    const stageDifference = (cards.get(first.id)?.stage ?? 0) - (cards.get(second.id)?.stage ?? 0);
    const a = Date.parse(cards.get(first.id)?.due_at) || 0;
    const b = Date.parse(cards.get(second.id)?.due_at) || 0;
    return stageDifference || a - b;
  });
}

export function phaseComplete(phase, progress) {
  return progress.get(phase.marker) === 'solved' || phase.items.every(({ id }) => progress.get(id) === 'solved');
}

export function lessonComplete(lesson, progress) {
  return lesson.phases.every((phase) => phaseComplete(phase, progress));
}

export function nextPathAction(course, progress, due, replay) {
  if (replay) {
    const phase = replay.lesson.phases[replay.index];
    return { kind: 'phase', lesson: replay.lesson, phase, items: phase.items };
  }
  const nextIndex = course.findIndex((lesson) => !lessonComplete(lesson, progress));
  if (nextIndex < 0) return due.length ? { kind: 'review', items: due.slice(0, 5) } : { kind: 'done' };

  const lesson = course[nextIndex];
  const previous = course[nextIndex - 1];
  const marker = previous && `path-review-${previous.id}:lb`;
  const started = lesson.phases.some((phase) => phaseComplete(phase, progress) || phase.items.some(({ id }) => progress.has(id)));
  if (due.length && marker && !progress.has(marker) && !started) {
    return { kind: 'review', items: due.slice(0, 5), marker, lesson };
  }

  const phase = lesson.phases.find((item) => !phaseComplete(item, progress));
  const unseen = phase.items.filter(({ id }) => !progress.has(id));
  const unresolved = phase.items.filter(({ id }) => progress.get(id) !== 'solved');
  return { kind: 'phase', lesson, phase, items: unseen.length ? unseen : unresolved, marker: phase.marker };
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
  if (status !== 'correct') round.queue.push({ exercise, retry: true });
}

export function calculateScore(round) {
  const results = [...round.results.values()];
  const correctCount = results.filter(({ status }) => status === 'correct').length;
  return { results, correctCount, points: correctCount * POINTS_PER_ANSWER };
}
