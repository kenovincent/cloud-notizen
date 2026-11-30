import { allExercises, dialogueExercises, exercises, isCorrect, lessons, listeningExercises, normalize, pairs, rules, words } from './course.js?v=hoeren';
import { projectUrl, publishableKey } from './trainer-config.js';
import { createPronunciation } from './pronunciation.js?v=runden';
import { calculateScore, getDueExercises, lessonItems, makeRound, POINTS_PER_ANSWER, recommendRound, recordAnswer, wordSkill } from './practice.js?v=hoeren';

const $ = (id) => document.getElementById(id);
const login = $('login');
const status = $('status');
const answer = $('answer');
const feedback = $('feedback');
const direction = $('direction');
const tabs = [...document.querySelectorAll('[data-view]')];
const titles = { practice: 'Üben', vocabulary: 'Vokabeln', grammar: 'Grammatik' };
const REVIEW_ROUND_LIMIT = 8;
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

let db;
let userId;
let sessionVersion = 0;
let progress = new Map();
let lesson;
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

function group() {
  return lessonItems(exercises, lesson, direction.value);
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
  if (view === 'practice' && focus) updateExerciseAudio(true);
  else pronunciation.stop();
  $('page-title').textContent = titles[view];
  if (focus) $('page-title').focus();
}

function dueExercises() {
  return getDueExercises(allExercises, progress, reviewCards);
}

function recommendation(due = dueExercises()) {
  const nextLesson = lessons.find(({ id }) => exercises.some((item) => item.pair.lesson === id && !isSolved(item)));
  return recommendRound({
    due,
    remainingLesson: nextLesson && { items: lessonItems(exercises, nextLesson.id, 'mixed'), title: nextLesson.title },
    dialogues: dialogueExercises,
    listening: listeningExercises,
    progress,
  });
}

function drawProgress() {
  $('total-progress').textContent = `${exercises.filter(isSolved).length} von ${exercises.length} gelöst`;
  const selectedLesson = lessons.find(({ id }) => id === lesson);
  $('ready-title').textContent = selectedLesson.title;
  $('ready-details').textContent = `${group().length} Aufgaben. Übersetze aus dem Kopf und wiederhole schwierige Aufgaben am Ende der Runde.`;
  const running = Boolean(current);
  direction.disabled = running;
  $('start-round').disabled = running;
  const due = dueExercises();
  const recommended = recommendation(due);
  $('next-step-details').textContent = recommended.description;
  $('next-step-start').textContent = recommended.button ?? '';
  $('next-step-start').hidden = !recommended.items;
  $('next-step-start').disabled = running;
  $('review-due').textContent = due.length === 1 ? '1 Aufgabe fällig' : `${due.length} Aufgaben fällig`;
  const nextDate = [...reviewCards.values()]
    .map(({ due_at }) => Date.parse(due_at))
    .filter((time) => time > Date.now())
    .sort((a, b) => a - b)[0];
  const format = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
  $('review-date').textContent = due.length ? 'Wiederhole bis zu acht fällige Aufgaben pro Runde.'
    : nextDate ? `Nächste Wiederholung am ${format.format(nextDate)}.` : 'Nach der ersten Runde erscheint hier dein Wiederholungsplan.';
  $('review-start').disabled = running || !due.length;
  if (round) $('round-points').textContent = `${calculateScore(round).points} Punkte`;
  for (const button of $('lessons').children) {
    const id = button.dataset.lesson;
    const lessonExercises = exercises.filter((exercise) => exercise.pair.lesson === id);
    button.setAttribute('aria-pressed', String(id === lesson));
    button.disabled = running;
    button.lastElementChild.textContent = `${lessonExercises.filter(isSolved).length} / ${lessonExercises.length}`;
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
    for (const [label, id] of [['Lesen', `${pairId}:de`], ['Hören', `listen-${pairId}:de`], ['Schreiben', `${pairId}:lb`]]) {
      const entry = document.createElement('li');
      const level = wordSkill(id, progress, reviewCards);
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
    badge.textContent = practiced.has(badge.dataset.rule) ? 'Geübt' : 'Noch offen';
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

function startRound(items, title) {
  if (pending || current || !items.length) return;
  round = makeRound(crypto.randomUUID(), items, title);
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
  $('retry-round').hidden = !difficult.length;
  $('retry-round').onclick = () => startRound(difficult.map(({ exercise }) => exercise), 'Schwierige Aufgaben');
  drawProgress();
  $('summary-title').focus();
}

function advance() {
  if (pending || !round || !finished) return;
  round.index++;
  if (round.index === round.queue.length) {
    tone('complete');
    endRound();
  } else {
    drawExercise(true);
  }
}

async function submitAnswer(reveal) {
  if (!current || finished || pending || (!reveal && !answer.value.trim())) return;
  const exercise = current;
  const submitted = answer.value.trim();
  const correct = !reveal && isCorrect(exercise, submitted);
  if (!reveal && !correct) {
    firstWrong ??= submitted;
    feedback.removeAttribute('data-result');
    requestAnimationFrame(() => { if (current === exercise && !finished) feedback.dataset.result = 'wrong'; });
    feedback.textContent = 'Das passt noch nicht. Versuch es noch einmal oder zeig dir die Lösung an.';
    tone('wrong');
    answer.focus();
    return;
  }
  const outcome = correct ? 'solved' : 'revealed';
  const firstCorrect = correct && firstWrong === undefined && !usedHelp;
  const helped = usedHelp || (reveal && firstWrong === undefined);
  const account = userId;
  const version = sessionVersion;
  pending = true;
  $('check').disabled = true;
  $('reveal').disabled = true;
  $('logout').disabled = true;
  $('end-round').disabled = true;
  try {
    if (!isSolved(exercise) && progress.get(exercise.id) !== outcome) {
      const { error } = await db.from('language_progress').upsert({
        owner_id: account,
        exercise_id: exercise.id,
        outcome,
      }, { onConflict: 'owner_id,exercise_id,outcome', ignoreDuplicates: true });
      if (error) throw error;
    }
    if (version !== sessionVersion) return;
    if (!round.queue[round.index].retry) {
      const { data, error } = await db.rpc('record_language_review', {
        p_exercise_id: exercise.id,
        p_round_id: round.id,
        p_correct: firstCorrect,
      });
      if (error || !data?.[0]) throw error ?? new Error('Review unavailable');
      if (version !== sessionVersion) return;
      reviewCards.set(exercise.id, data[0]);
    }
    recordAnswer(round, round.queue[round.index].retry ? correct && !usedHelp : firstCorrect,
      helped, firstWrong ?? (reveal ? '' : submitted));
    addProgress(exercise.id, outcome);
    drawProgress();
    drawReferences();
    finished = true;
    if (exercise.mode) showTranscript();
    answer.readOnly = true;
    feedback.dataset.result = correct ? 'correct' : 'solution';
    feedback.textContent = correct
      ? `${firstCorrect && !round.queue[round.index].retry ? 'Richtig! +10 Punkte.' : 'Richtig!'} Musterlösung: ${exercise.pair[exercise.target]}`
      : `So lautet die Lösung: ${exercise.pair[exercise.target]}`;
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
    const [saved, reviews] = await Promise.all([
      db.from('language_progress').select('exercise_id, outcome').eq('owner_id', account),
      db.from('language_review_cards').select('exercise_id, stage, due_at').eq('owner_id', account),
    ]);
    if (version !== sessionVersion || pending) return;
    if (saved.error || reviews.error) throw saved.error ?? reviews.error;
    for (const row of saved.data) addProgress(row.exercise_id, row.outcome);
    reviewCards = new Map(reviews.data.map((card) => [card.exercise_id, card]));
    if (initial || $('learn').hidden) {
      lesson = lessons.find(({ id }) => exercises.some(
        (exercise) => exercise.pair.lesson === id && !isSolved(exercise)
      ))?.id ?? lessons[0].id;
      direction.value = 'mixed';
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
  for (const { id, title } of lessons) {
    const button = document.createElement('button');
    const name = document.createElement('span');
    button.className = 'lesson';
    button.dataset.lesson = id;
    name.textContent = title;
    button.append(name, document.createElement('span'));
    button.onclick = () => {
      lesson = id;
      showReady();
    };
    $('lessons').append(button);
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
  direction.onchange = drawProgress;
  $('start-round').onclick = () => startRound(group(), lessons.find(({ id }) => id === lesson).title);
  $('listen-start').onclick = () => {
    const items = listeningExercises.filter(({ pair }) => pair.lesson === lesson);
    startRound(items, `Hörrunde · ${lessons.find(({ id }) => id === lesson).title}`);
  };
  $('dialogue-start').onclick = () => startRound(dialogueExercises, 'Mini-Dialoge');
  $('next-step-start').onclick = () => {
    const { items, title } = recommendation();
    if (items) startRound(items, title);
  };
  $('review-start').onclick = () => {
    startRound(dueExercises().slice(0, REVIEW_ROUND_LIMIT), 'Fällige Wiederholungen');
  };
  $('end-round').onclick = () => { if (!pending) endRound(); };
  $('back-to-lessons').onclick = () => { showReady(); $('start-round').focus(); };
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
    progress = new Map();
    reviewCards = new Map();
    current = undefined;
    round = undefined;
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
