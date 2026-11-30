export const POINTS_PER_ANSWER = 10;

export function lessonItems(exercises, lesson, direction) {
  const items = exercises.filter(({ pair }) => pair.lesson === lesson);
  if (direction !== 'mixed') return items.filter(({ target }) => target === direction);
  return [
    ...items.filter(({ target }) => target === 'de'),
    ...items.filter(({ target }) => target === 'lb'),
  ];
}

export function getDueExercises(exercises, progress, cards, now = Date.now()) {
  return exercises.filter(({ id }) => {
    const card = cards.get(id);
    return card ? Date.parse(card.due_at) <= now : progress.has(id);
  }).sort((first, second) => {
    const a = Date.parse(cards.get(first.id)?.due_at) || 0;
    const b = Date.parse(cards.get(second.id)?.due_at) || 0;
    return a - b;
  });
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
