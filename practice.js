export const POINTS_PER_ANSWER = 10;

export const ROUND_SIZE = 8;
const units = {
  greetings: ['hello thanks', 'how-man how-woman'],
  'intro-words': ['word-schu word-esmak word-esmi', 'word-ana word-enta', 'word-men word-wen word-almanya'],
  intro: ['your-name my-name', 'from-where from-germany'],
  'cafe-words': ['word-ahwe word-schay', 'word-baddi word-ma'],
  cafe: ['water want-water', 'want-coffee no-tea'],
};

export function buildCourse(lessons, translations, listening, dialogues, speaking = [], activities = []) {
  const all = [...translations, ...listening, ...dialogues];
  return lessons.map(lesson => {
    const phases = units[lesson.id].map((ids, index) => {
      const pairs = ids.split(' ');
      const find = (id, target, mode) => all.find(e => e.pair.id === id && e.target === target && (e.mode === mode || (!mode && e.mode === 'produce')));
      const inPhase = e => pairs.includes(e.pair.id);
      const tasks = activities.filter(inPhase);
      const items = [
        ...tasks.filter(e => e.mode === 'match'),
        ...pairs.map(id => find(id, 'de')),
        ...speaking.filter(inPhase),
        ...tasks.filter(e => e.mode === 'puzzle'),
        ...tasks.filter(e => e.mode === 'story'),
        ...dialogues.filter(inPhase),
        ...pairs.map(id => find(id, 'lb')),
      ];
      return { label: `Abschnitt ${index + 1}`, items, marker: `unit-${pairs[0]}:lb` };
    });
    return { ...lesson, phases };
  });
}
// A repeat of the same exercise reuses its card; another format has its own ID.
export const skillId = exercise => exercise.id;

export function dailyItems(all, progress, legacy, memory, now = Date.now()) {
  return all.filter(exercise => progress.has(exercise.id)).map(exercise => {
    const row = memory.get(exercise.id);
    const due = row ? Date.parse(row.card.due) : Date.parse(legacy.get(exercise.id)?.due_at) || 0;
    return { exercise, due };
  }).filter(item => item.due <= now)
    .sort((a,b) => a.due-b.due)
    .map(item => item.exercise);
}
// Keep the initial rounds fixed. Only missed first attempts enter the retry rounds.
export function pathRounds(path) {
  if (path.rounds) {
    let offset = 0;
    return path.rounds.map(({ids,retry}) => {
      const answered = Math.max(0, Math.min(ids.length, path.answers.length - offset));
      const part = { ids, retry, offset, answered, done: answered === ids.length };
      offset += ids.length;
      return part;
    });
  }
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

function exerciseSolved(exercise, progress) {
  return progress.get(exercise.id) === 'solved';
}

export function phaseComplete(phase, progress) {
  return phase.items.every(exercise => exerciseSolved(exercise, progress));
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
  const items = phase.items.filter(e => !exerciseSolved(e, progress));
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

export async function refreshDailyPlan(db, day, course, progress) {
  const active = course.flatMap(lesson => lesson.phases.flatMap(phase => phase.items.map(e => e.id)));
  const {data,error} = await db.rpc('refresh_trainer_path', {
    p_day: day, p_anchor: nextPathAction(course, progress).phase?.marker ?? 'end', p_active: active
  }).single();
  if (error) throw error;
  return data;
}

export function recordPlanAnswer(plan, correct) {
  const part = pathRounds(plan).find(round => !round.done);
  if (plan.rounds && part && !correct && !part.retry) {
    const id = part.ids[part.answered];
    const last = plan.rounds.at(-1);
    if (last.retry && last.ids.length < ROUND_SIZE) last.ids.push(id);
    else plan.rounds.push({ids:[id],retry:true});
  }
  plan.answers.push(correct);
}
