import { fsrs, createEmptyCard, Rating } from 'https://cdn.jsdelivr.net/npm/ts-fsrs@5.2.3/dist/index.mjs';
import { allExercises, dialogueExercises, exercises, isCorrect, lessons, listeningExercises, normalize, pairs, rules, words } from './course.js?v=hoeren';
import { projectUrl, publishableKey } from './trainer-config.js';
import { createPronunciation } from './pronunciation.js?v=runden';
import { buildCourse, calculateScore, dailyItems, DAILY_LIMIT, skillId, lessonComplete, makeRound, nextPathAction, phaseComplete, POINTS_PER_ANSWER, recordAnswer, wordSkill } from './practice.js?v=stationen';

const $ = (id) => document.getElementById(id);
const login = $('login');
const status = $('status');
const answer = $('answer');
const feedback = $('feedback');
const tabs = [...document.querySelectorAll('[data-view]')];
const titles = { practice: 'Dein Lernpfad', vocabulary: 'Vokabeln', grammar: 'Grammatik' };
const course = buildCourse(lessons, exercises, listeningExercises, dialogueExercises);
const vocabularyPairs = new Map(pairs.filter(({ words }) => words.length === 1).map((pair) => [pair.words[0], pair.id]));
const pronunciation = createPronunciation((message) => { $('audio-status').textContent = message; });
const wordClips = { marhaba: 'hello', schukran: 'thanks', kifak: 'how-man', kifik: 'how-woman', mayy: 'water' };
const ruleClips = {
  address: [['Kifak', 'how-man'], ['Kifik', 'how-woman']],
  possession: [['Esmi', 'esmi'], ['Esmak', 'esmak']],
  copula: [['Ana men Almanya', 'from-germany']],
  origin: [['Men wen enta', 'from-where']],
  want: [['Baddi mayy', 'want-water']],
  negation: [['Ma baddi schay', 'no-tea']],
};

const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: false });
const dayKey = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
let memory = new Map();
let counts = new Map();
let db;
let userId;
let sessionVersion = 0;
let progress = new Map();
let replay;
let current;
let reviewCards = new Map();
let round;
let firstWrong;
let usedHelp = false;
let newMaterial = false;
let finished = false;
let pending = false;

function showStatus(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

function addProgress(exerciseId, outcome) {
  if (!progress.has(exerciseId) || outcome === 'solved') progress.set(exerciseId, outcome);
}

function isSolved(exercise) {
  return progress.get(exercise.id) === 'solved';
}

function learnedVocabulary() {
  return new Set(allExercises.filter(({ id }) => progress.has(id)).flatMap(({ pair }) => pair.words));
}

function playbackClip() {
  if (current.mode === 'dialogue' && !finished) return current.scene.clip;
  return current.pair.clip ?? current.pair.id;
}

function updateExerciseAudio(autoplay = false, delay = 0) {
  const hasLebanese = current && (current.target === 'de' || current.mode === 'dialogue' || finished);
  $('listen').hidden = !current || (!hasLebanese && !newMaterial);
  $('new-words').hidden = !current || !newMaterial || finished;
  const audioLabel = current?.mode === 'dialogue' && finished ? 'Antwort anhören' : 'Anhören';
  $('listen').title = audioLabel;
  $('listen').setAttribute('aria-label', audioLabel);
  if (autoplay && hasLebanese) pronunciation.play(playbackClip(), delay);
  else if (!hasLebanese) pronunciation.stop();
}

function playExercise() {
  if (!current || pending) return;
  if (!current.mode && current.target === 'lb' && !finished) usedHelp = true;
  pronunciation.play(playbackClip());
}

function showTranscript() {
  $('exercise-transcript').textContent = current.scene?.spoken ?? current.pair.lb;
  $('exercise-transcript').hidden = false;
  $('show-transcript').hidden = true;
}

function listenButton(label, clip) {
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const button = document.createElement('button');
  const icon = document.createElementNS(svgNamespace, 'svg');
  const glyph = document.createElementNS(svgNamespace, 'use');
  glyph.setAttribute('href', '#icon-volume');
  icon.setAttribute('class', 'control-icon');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  icon.append(glyph);
  button.type = 'button';
  button.className = 'button secondary icon-button';
  button.title = `${label} anhören`;
  button.setAttribute('aria-label', button.title);
  button.append(icon);
  button.onclick = () => pronunciation.play(clip);
  return button;
}

function showNextButton(label, icon) {
  const button = $('next');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.querySelector('use').setAttribute('href', `#icon-${icon}`);
  button.hidden = false;
}

function showView(view, focus = false) {
  for (const tab of tabs) {
    const selected = tab.dataset.view === view;
    $(tab.dataset.view).hidden = !selected;
    if (selected) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (view === 'practice' && focus && current) updateExerciseAudio(true);
  else pronunciation.stop();
  $('page-title').textContent = titles[view];
  if (focus) $('page-title').focus();
}

function pathAction() {
  return nextPathAction(course, progress, replay);
}

function drawProgress() {
  const completed = course.filter((lesson) => lessonComplete(lesson, progress));
  const nextLesson = course.find((lesson) => !completed.includes(lesson));
  const action = pathAction();
  const used = counts.get(dayKey()) ?? 0;
  const daily = dailyItems(allExercises, progress, reviewCards, memory, used);
  $('daily-count').textContent = `${used} von ${DAILY_LIMIT} Aufgaben heute bearbeitet`;
  $('daily-progress').value = used;
  $('daily-start').hidden = !daily.length || Boolean(replay);
  $('daily-info').textContent = daily.length ? `${daily.length} Aufgaben stehen jetzt für dich bereit.`
    : used === DAILY_LIMIT ? 'Tagesziel geschafft!' : 'Im Moment ist keine Aufgabe fällig.';
  const running = Boolean(current);
  const { lesson, phase, items, kind } = action;
  $('total-progress').textContent = `${completed.length} von ${course.length} Lektionen abgeschlossen`;
  $('course-progress').max = course.length;
  $('course-progress').value = completed.length;
  $('path-kicker').textContent = kind === 'phase'
    ? `Lektion ${course.indexOf(lesson) + 1} · ${replay ? 'Wiederholung' : 'Freiwillig weiterlernen'}`
    : kind === 'review' ? 'Wiederholung' : 'Alle Stationen geschafft';
  $('start-round').hidden = kind === 'done';
  $('start-round').disabled = running;
  $('leave-replay').hidden = !replay;
  if (kind === 'phase') {
    const index = lesson.phases.indexOf(phase);
    $('ready-title').textContent = lesson.title;
    $('ready-details').textContent = `${phase.label} von ${lesson.phases.length} · ${items.length} Aufgaben`;
    $('start-round').textContent = replay && index === 0 ? 'Wiederholung starten' : `Unterlektion starten`;
  } else {
    $('ready-title').textContent = 'Kurs abgeschlossen';
    $('ready-details').textContent = 'Du kannst jede abgeschlossene Station erneut üben.';
  }
  if (round) $('round-points').textContent = `${calculateScore(round).points} Punkte`;

  for (const station of $('lessons').children) {
    const button = station.querySelector('button');
    const module = course.find(({ id }) => id === button.dataset.lesson);
    const done = completed.includes(module);
    const active = module === nextLesson;
    const selected = replay ? module === replay.lesson : active;
    const count = module.phases.filter((phase) => phaseComplete(phase, progress)).length;
    button.dataset.state = done ? 'done' : active ? 'active' : 'locked';
    button.setAttribute('aria-pressed', String(selected));
    button.disabled = running || (!done && !active);
    button.title = done ? 'Lektion wiederholen' : '';
    button.lastElementChild.textContent = done ? 'Abgeschlossen' : active ? `${count}/${module.phases.length} Unterlektionen` : 'Kommt danach';
    module.phases.forEach((unit, index) => {
      const row = station.querySelector('ol').children[index];
      const complete = phaseComplete(unit, progress);
      row.dataset.state = complete ? 'done' : 'open';
      const next = unit === phase;
      if (next) row.setAttribute('aria-current', 'step');
      else row.removeAttribute('aria-current');
      row.lastElementChild.textContent = next ? (replay ? 'Wiederholung' : 'Als Nächstes') : complete ? '✓ Erledigt' : 'Offen';
    });
  }
}

function drawReferences() {
  const learnedWords = learnedVocabulary();
  const query = normalize($('vocab-search').value);
  const list = $('word-list');
  list.replaceChildren();
  const matches = [...learnedWords]
    .filter((key) => normalize(words[key].join(' ')).includes(query))
    .sort((first, second) => words[first][0].localeCompare(words[second][0], 'de'));
  for (const key of matches) {
    const [lb, de] = words[key];
    const item = document.createElement('div');
    const term = document.createElement('dt');
    const definition = document.createElement('dd');
    const skills = document.createElement('ul');
    item.className = 'word';
    term.textContent = lb;
    definition.textContent = de;
    skills.className = 'word-skills';
    skills.setAttribute('aria-label', 'Lernfortschritt');
    const pairId = vocabularyPairs.get(key);
    for (const [label, id] of [['Verstehen', `${pairId}:de`], ['Formulieren', `${pairId}:lb`]]) {
      const entry = document.createElement('li');
      const stored = memory.get(id)?.card;
      const level = stored ? (stored.state === 1 || stored.state === 3 ? 'Wiederholen' : stored.scheduled_days >= 7 ? 'Gefestigt' : 'Geübt') : wordSkill(id, progress, reviewCards);
      entry.dataset.level = level;
      entry.textContent = `${label} · ${level}`;
      skills.append(entry);
    }
    definition.append(listenButton(lb.split(' / ')[0], wordClips[key] ?? key));
    definition.append(skills);
    item.append(term, definition);
    list.append(item);
  }
  const empty = $('vocab-empty');
  empty.hidden = matches.length > 0;
  empty.textContent = learnedWords.size ? 'Keine passenden Vokabeln gefunden.' : 'Hier erscheinen deine ersten Vokabeln, sobald du eine Aufgabe löst oder die Lösung aufdeckst.';

  const practiced = new Set(allExercises.filter(isSolved).flatMap((exercise) => exercise.pair.rules ?? []));
  for (const badge of $('rules').querySelectorAll('[data-rule]')) {
    const seen = practiced.has(badge.dataset.rule);
    badge.dataset.practiced = String(seen);
    badge.textContent = seen ? 'Geübt' : 'Noch offen';
  }
}

function drawExercise(focus = false) {
  const item = round.queue[round.index];
  current = item.exercise;
  firstWrong = undefined;
  usedHelp = false;
  finished = false;
  answer.value = '';
  answer.readOnly = false;
  $('check').disabled = false;
  $('reveal').disabled = false;
  $('next').hidden = true;
  feedback.textContent = '';
  feedback.removeAttribute('data-result');
  $('round-title').textContent = round.title;
  const isListening = current.mode === 'listen';
  const isDialogue = current.mode === 'dialogue';
  $('translation-direction').textContent = isListening ? 'Hören → Deutsch'
    : isDialogue ? 'Gespräch → Libanesisch' : current.target === 'lb' ? 'Deutsch → Libanesisch' : 'Libanesisch → Deutsch';
  $('position').textContent = item.retry ? 'Noch einmal' : `${round.index + 1} / ${round.items.length}`;
  $('lesson-progress').max = round.items.length;
  $('lesson-progress').value = round.results.size;
  $('prompt').textContent = isListening ? 'Was hörst du?' : current.scene?.title ?? current.pair[current.target === 'lb' ? 'de' : 'lb'];
  $('context').textContent = isListening ? 'Hör zu und übersetze ins Deutsche.' : current.scene?.cue ?? current.pair.context ?? '';
  $('answer-label').textContent = isDialogue ? 'Deine Antwort auf Libanesisch' : 'Deine Übersetzung';
  $('show-transcript').hidden = !current.mode;
  $('exercise-transcript').hidden = true;
  $('exercise-transcript').textContent = '';
  answer.placeholder = current.target === 'lb' ? 'In lateinischen Buchstaben' : '';
  const seen = learnedVocabulary();
  const { id, words } = current.pair;
  const newSentence = words.length > 1 && !progress.has(`${id}:lb`) && !progress.has(`${id}:de`);
  newMaterial = !current.mode && (newSentence || words.some((word) => !seen.has(word)));
  updateExerciseAudio(true);
  animate($('exercise'), 'flash');
  if (focus) $('prompt').focus();
}

function animate(element, animation) {
  element.classList.remove(animation);
  requestAnimationFrame(() => requestAnimationFrame(() => element.classList.add(animation)));
}

function tone(name) {
  if ($('practice-sounds').checked) pronunciation.effect(name);
}

function showReady() {
  current = undefined;
  round = undefined;
  $('round-summary').hidden = true;
  $('exercise').hidden = true;
  $('round-ready').hidden = false;
  pronunciation.stop();
  drawProgress();
}

function startRound(action) {
  if (pending || current || !action.items?.length) return;
  if (action.kind === 'review') replay = undefined;
  const title = action.kind === 'review' ? 'Tagesrunde' : `${action.lesson.title} · ${action.phase.label}`;
  round = { ...makeRound(crypto.randomUUID(), action.items, title), action, complete: false };
  $('round-summary').hidden = true;
  $('round-ready').hidden = true;
  $('exercise').hidden = false;
  drawExercise(true);
  drawProgress();
}

function endRound() {
  const { correctCount, results, points } = calculateScore(round);
  const difficult = results.filter(({ status }) => status !== 'correct');
  current = undefined;
  pronunciation.stop();
  $('exercise').hidden = true;
  $('round-summary').hidden = false;
  const completedLesson = round.complete && round.action.kind === 'phase'
    && (replay ? replay.index === replay.lesson.phases.length - 1 : lessonComplete(round.action.lesson, progress));
  $('round-summary').dataset.complete = String(round.complete);
  $('summary-kicker').textContent = completedLesson ? (replay ? 'Lektion wiederholt' : 'Lektion abgeschlossen')
    : round.complete ? (round.action.kind === 'review' ? 'Tagesrunde beendet' : 'Unterlektion abgeschlossen') : 'Runde pausiert';
  $('summary-title').textContent = round.title;
  $('summary-score').textContent = `${points} / ${round.items.length * POINTS_PER_ANSWER}`;
  $('summary-correct').textContent = correctCount;
  $('summary-practice').textContent = difficult.length;
  $('summary-details').textContent = results.length === round.items.length
    ? 'Pro Aufgabe gibt es 10 Punkte für die erste richtige Antwort ohne Lösungshilfe.'
    : `${results.length} von ${round.items.length} Aufgaben bearbeitet. Jede erste richtige Antwort ohne Hilfe bringt 10 Punkte.`;
  const list = $('summary-results');
  list.replaceChildren();
  for (const result of results) {
    const { exercise, status, submitted, recalled } = result;
    const row = document.createElement('li');
    const prompt = document.createElement('strong');
    const mark = document.createElement('span');
    const detail = document.createElement('p');
    row.dataset.result = status;
    prompt.textContent = exercise.scene ? `${exercise.scene.title} · ${exercise.scene.spoken}`
      : exercise.pair[exercise.target === 'lb' ? 'de' : 'lb'];
    mark.className = 'result-mark';
    mark.textContent = { correct: 'Richtig · +10 Punkte', incorrect: 'Erste Antwort falsch', supported: 'Mit Lösungshilfe' }[status];
    const response = submitted && status !== 'correct' ? `Deine Antwort: ${submitted} · ` : '';
    const retry = status !== 'correct' && recalled ? ' · Bei der Wiederholung richtig' : '';
    detail.textContent = `${response}Musterlösung: ${exercise.pair[exercise.target]}${retry}`;
    row.append(prompt, mark, detail);
    list.append(row);
  }
  $('back-to-lessons').textContent = round.complete ? 'Weiter' : 'Zur Übersicht';
  drawProgress();
  $('summary-title').focus();
}

async function saveSolved(id) {
  if (progress.get(id) === 'solved') return;
  const { error } = await db.from('language_progress').upsert({
    owner_id: userId, exercise_id: id, outcome: 'solved',
  }, { onConflict: 'owner_id,exercise_id,outcome', ignoreDuplicates: true });
  if (error) throw error;
}

async function advance() {
  if (pending || !round || !finished) return;
  if (round.index + 1 < round.queue.length) {
    round.index++;
    drawExercise(true);
    return;
  }

  const version = sessionVersion;
  const { marker } = round.action;
  pending = true;
  $('next').disabled = true;
  $('end-round').disabled = true;
  try {
    if (marker) await saveSolved(marker);
    if (version !== sessionVersion) return;
    if (marker) addProgress(marker, 'solved');
    round.complete = true;
    tone('complete');
    endRound();
  } catch {
    if (version === sessionVersion) {
      feedback.dataset.result = 'error';
      feedback.textContent = 'Der Abschluss konnte nicht gespeichert werden. Versuch es erneut.';
    }
  } finally {
    pending = false;
    $('next').disabled = false;
    $('end-round').disabled = false;
  }
}

async function submitAnswer(reveal) {
  if (!current || finished || pending || (!reveal && !answer.value.trim())) return;
  const exercise = current;
  const submitted = answer.value.trim();
  const correct = !reveal && isCorrect(exercise, submitted);
  if (!reveal && !correct && round.action.kind !== 'review') {
    firstWrong ??= submitted;
    feedback.removeAttribute('data-result');
    requestAnimationFrame(() => { if (current === exercise && !finished) feedback.dataset.result = 'wrong'; });
    feedback.textContent = 'Das passt noch nicht. Versuch es noch einmal oder zeig dir die Lösung an.';
    tone('wrong');
    answer.focus();
    return;
  }
  
  const firstCorrect = correct && firstWrong === undefined && !usedHelp;
  const outcome = firstCorrect ? 'solved' : 'revealed';
  const helped = usedHelp || (reveal && firstWrong === undefined);
  const account = userId;
  const version = sessionVersion;
  pending = true;
  $('check').disabled = true;
  $('reveal').disabled = true;
  $('logout').disabled = true;
  $('end-round').disabled = true;
  try {
    const key = skillId(exercise);
    const step = round.queue[round.index];
    step.token ??= crypto.randomUUID();
    const previous = memory.get(key);
    const now = new Date();
    const card = scheduler.next(previous?.card ?? createEmptyCard(now), now, firstCorrect ? Rating.Good : Rating.Again).card;
    const daily = round.action.kind === 'review';
    const { data, error } = await db.rpc('save_trainer_attempt', {
      p_token: step.token, p_exercise: exercise.id, p_skill: key, p_correct: firstCorrect,
      p_daily: daily, p_card: card, p_revision: previous?.revision ?? 0,
    });
    if (error) throw error;
    if (version !== sessionVersion) return;
    if (data !== 'saved') {
      pending = false;
      await syncProgress(account, version);
      if (data === 'limit') { showReady(); return; }
      throw new Error('Review changed');
    }
    memory.set(key, { card, revision: (previous?.revision ?? 0) + 1 });
    if (daily) counts.set(dayKey(), (counts.get(dayKey()) ?? 0) + 1);
    recordAnswer(round, round.queue[round.index].retry ? correct && !usedHelp : firstCorrect,
      helped, firstWrong ?? (reveal ? '' : submitted));
    addProgress(exercise.id, outcome);
    drawProgress();
    drawReferences();
    finished = true;
    if (exercise.mode) showTranscript();
    answer.readOnly = true;
    feedback.dataset.result = firstCorrect ? 'correct' : 'solution';
    feedback.textContent = correct
      ? `${firstCorrect && !round.queue[round.index].retry ? 'Richtig! +10 Punkte.' : usedHelp ? 'Mit Hilfe · als nicht gewusst gewertet.' : 'Richtig!'} Musterlösung: ${exercise.pair[exercise.target]}`
      : `${reveal ? 'Mit Hilfe' : 'Noch nicht gewusst'}. Musterlösung: ${exercise.pair[exercise.target]}`;
    $('lesson-progress').value = round.results.size;
    if (firstCorrect && !round.queue[round.index].retry) animate($('round-points'), 'pop');
    const last = round.index + 1 === round.queue.length;
    showNextButton(last ? 'Auswertung anzeigen' : 'Weiter', 'next');
    if (!$('practice').hidden) {
      tone(correct ? 'correct' : 'reveal');
      updateExerciseAudio(exercise.target === 'lb' || exercise.mode === 'listen', $('practice-sounds').checked ? .20 : 0);
      $('next').focus();
    }
  } catch {
    if (version === sessionVersion) {
      feedback.dataset.result = 'error';
      feedback.textContent = 'Der Fortschritt konnte nicht gespeichert werden. Versuch es bitte erneut.';
    }
  } finally {
    pending = false;
    $('check').disabled = finished;
    $('reveal').disabled = finished;
    $('logout').disabled = false;
    $('end-round').disabled = false;
  }
}

async function syncProgress(account, version, initial = false) {
  try {
    const today = dayKey();
    const [saved, reviews, memories, attempts] = await Promise.all([
      db.from('language_progress').select('exercise_id, outcome').eq('owner_id', account),
      db.from('language_review_cards').select('exercise_id, stage, due_at').eq('owner_id', account),
      db.from('trainer_memory').select('skill,card,revision').eq('owner_id', account),
      db.from('trainer_attempts').select('token').eq('owner_id', account).eq('daily', true).eq('day', today),
    ]);
    if (version !== sessionVersion || pending) return;
    if (saved.error || reviews.error) throw saved.error ?? reviews.error;
    if (memories.error || attempts.error) throw memories.error ?? attempts.error;
    memory = new Map(memories.data.map(row => [row.skill,row]));
    counts.set(today, attempts.data.length);
    for (const row of saved.data) addProgress(row.exercise_id, row.outcome);
    reviewCards = new Map(reviews.data.map((card) => [card.exercise_id, card]));
    if (initial || $('learn').hidden) {
      replay = undefined;
      $('vocab-search').value = '';
      showView('practice');
      showReady();
      $('learn').hidden = false;
    } else {
      drawProgress();
    }
    drawReferences();
    showStatus('');
  } catch {
    if (version === sessionVersion) showStatus('Der Lernfortschritt konnte nicht geladen werden. Lade die Seite neu.', true);
  }
}

function buildInterface() {
  for (const lesson of course) {
    const button = document.createElement('button');
    const name = document.createElement('span');
    button.className = 'lesson';
    button.dataset.lesson = lesson.id;
    name.textContent = lesson.title;
    button.append(name, document.createElement('span'));
    button.onclick = () => {
      replay = lessonComplete(lesson, progress) ? { lesson, index: 0 } : undefined;
      showReady();
      $('ready-title').focus();
    };
    const station = document.createElement('div');
    const list = document.createElement('ol');
    list.className = 'station-units';
    list.setAttribute('aria-label', `Unterlektionen · ${lesson.title}`);
    for (const phase of lesson.phases) {
      const row = document.createElement('li');
      row.append(phase.label, document.createElement('span'));
      list.append(row);
    }
    station.append(button, list);
    $('lessons').append(station);
  }
  for (const [id, rule] of Object.entries(rules)) {
    const card = document.createElement('article');
    const title = document.createElement('h2');
    const text = document.createElement('p');
    const example = document.createElement('p');
    const badge = document.createElement('span');
    card.className = 'card rule';
    title.textContent = rule.title;
    text.textContent = rule.text;
    example.className = 'example';
    example.textContent = rule.example;
    badge.className = 'pill';
    badge.dataset.rule = id;
    const examples = document.createElement('div');
    examples.className = 'actions';
    for (const [label, clip] of ruleClips[id]) {
      const button = listenButton(label, clip);
      if (ruleClips[id].length === 1) {
        examples.append(button);
      } else {
        const item = document.createElement('span');
        item.className = 'example-audio';
        item.append(label, button);
        examples.append(item);
      }
    }
    card.append(title, text, example, examples, badge);
    $('rules').append(card);
  }
  for (const tab of tabs) tab.onclick = () => showView(tab.dataset.view, true);
  $('daily-start').onclick = () => startRound({kind: 'review', items: dailyItems(allExercises, progress, reviewCards, memory, counts.get(dayKey()) ?? 0)});
  $('start-round').onclick = () => startRound(pathAction());
  $('leave-replay').onclick = () => {
    replay = undefined;
    showReady();
    $('ready-title').focus();
  };
  $('end-round').onclick = () => { if (!pending) endRound(); };
  $('back-to-lessons').onclick = () => {
    if (replay && round.complete && round.action.kind === 'phase') {
      replay.index++;
      if (replay.index === replay.lesson.phases.length) replay = undefined;
    }
    showReady();
    $('ready-title').focus();
  };
  $('vocab-search').oninput = drawReferences;
  $('answer-form').onsubmit = (event) => {
    event.preventDefault();
    submitAnswer(false);
  };
  $('reveal').onclick = () => submitAnswer(true);
  $('show-transcript').onclick = () => {
    if (!current?.mode || pending || finished) return;
    usedHelp = true;
    showTranscript();
    answer.focus();
  };
  $('next').onclick = advance;
  $('listen').onclick = playExercise;
  document.addEventListener('click', () => pronunciation.unlock(), { capture: true });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') pronunciation.unlock();
  }, { capture: true });
}

async function start() {
  buildInterface();
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
  db = createClient(projectUrl, publishableKey);

  login.onsubmit = async (event) => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    showStatus('Anmeldung läuft …');
    try {
      const { error } = await db.auth.signInWithPassword(Object.fromEntries(new FormData(login)));
      if (error) throw error;
      login.reset();
    } catch (error) {
      showStatus(error.code === 'invalid_credentials'
        ? 'E-Mail-Adresse oder Passwort stimmen nicht.'
        : 'Die Anmeldung ist gerade nicht möglich. Versuch es erneut.', true);
    } finally {
      button.disabled = false;
    }
  };

  $('logout').onclick = async () => {
    const { error } = await db.auth.signOut({ scope: 'local' });
    if (error) showStatus('Abmelden fehlgeschlagen. Versuch es erneut.', true);
  };

  db.auth.onAuthStateChange((event, session) => {
    const account = session?.user.id;
    if (event !== 'INITIAL_SESSION' && account === userId) return;
    const version = ++sessionVersion;
    userId = account;
    pronunciation.stop();
    counts = new Map();
    memory = new Map();
    progress = new Map();
    reviewCards = new Map();
    current = undefined;
    round = undefined;
    replay = undefined;
    $('signin').hidden = Boolean(account);
    $('learn').hidden = true;
    $('logout').hidden = !account;
    showStatus(account ? 'Lernfortschritt wird geladen …' : '');
    if (account) setTimeout(() => syncProgress(account, version, true), 0);
  });

  setInterval(() => {
    if (userId && !$('learn').hidden) drawProgress();
  }, 60000);
  window.addEventListener('focus', () => {
    if (userId && !pending && !$('learn').hidden) syncProgress(userId, sessionVersion);
  });
}

start().catch(() => showStatus('Die App konnte nicht geladen werden. Lade die Seite bitte neu.', true));
