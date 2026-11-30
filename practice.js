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
    const stageDifference = (cards.get(first.id)?.stage ?? 0) - (cards.get(second.id)?.stage ?? 0);
    const a = Date.parse(cards.get(first.id)?.due_at) || 0;
    const b = Date.parse(cards.get(second.id)?.due_at) || 0;
    return stageDifference || a - b;
  });
}

export function recommendRound({ due, remainingLesson, dialogues, listening, progress }) {
  if (due.length) {
    const items = due.slice(0, 5);
    const count = items.length;
    return {
      items, title: 'Fällige Wiederholungen', button: 'Fällige Aufgaben üben',
      description: count === 1 ? 'Eine fällige Aufgabe steht an.' : `${count} fällige Aufgaben warten auf dich.`,
    };
  }
  if (remainingLesson) {
    return { ...remainingLesson, button: 'Lernrunde starten', description: `Als Nächstes: ${remainingLesson.title}.` };
  }
  const untriedDialogues = dialogues.filter(({ id }) => progress.get(id) !== 'solved');
  if (untriedDialogues.length) {
    return {
      items: untriedDialogues, title: 'Mini-Dialoge', button: 'Mini-Dialoge starten',
      description: 'Setze die Sätze in einem Gespräch ein.',
    };
  }
  const untriedListening = listening.filter(({ id }) => progress.get(id) !== 'solved').slice(0, 5);
  if (untriedListening.length) {
    return {
      items: untriedListening, title: 'Hörrunde', button: 'Hörrunde starten',
      description: 'Übe, vertraute Wörter und Sätze am Klang zu erkennen.',
    };
  }
  return { description: 'Für heute ist alles erledigt. Wenn du magst, übe eine Lektion noch einmal.' };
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
