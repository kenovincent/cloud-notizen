import { exercises, isCorrect, lessons, normalize, rules, words } from './course.js';
import { projectUrl, publishableKey } from './trainer-config.js';
import { createPronunciation } from './pronunciation.js?v=icons';

const $ = (id) => document.getElementById(id);
const login = $('login');
const status = $('status');
const answer = $('answer');
const feedback = $('feedback');
const direction = $('direction');
const tabs = [...document.querySelectorAll('[data-view]')];
const titles = { practice: 'Üben', vocabulary: 'Vokabeln', grammar: 'Grammatik' };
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
let repeat = false;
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
  return exercises.filter((exercise) =>
    exercise.pair.lesson === lesson && (direction.value === 'mixed' || direction.value === exercise.target)
  );
}

function exerciseAudio() {
  const clip = current && (current.target === 'de' || finished) ? current.pair.id : undefined;
  $('listen').hidden = !clip;
  if (clip) pronunciation.play(clip);
  else pronunciation.stop();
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
  if (view === 'practice' && focus) exerciseAudio();
  else pronunciation.stop();
  $('page-title').textContent = titles[view];
  if (focus) $('page-title').focus();
}

function drawProgress() {
  $('total-progress').textContent = `${exercises.filter(isSolved).length} von ${exercises.length} gelöst`;
  const selected = group();
  $('lesson-progress').max = selected.length;
  $('lesson-progress').value = selected.filter(isSolved).length;
  for (const button of $('lessons').children) {
    const id = button.dataset.lesson;
    const lessonExercises = exercises.filter((exercise) => exercise.pair.lesson === id);
    button.setAttribute('aria-pressed', String(id === lesson));
    button.lastElementChild.textContent = `${lessonExercises.filter(isSolved).length} / ${lessonExercises.length}`;
  }
}

function drawReferences() {
  const seen = exercises.filter((exercise) => progress.has(exercise.id));
  const learnedWords = new Set(seen.flatMap((exercise) => exercise.pair.words));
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
    item.className = 'word';
    term.textContent = lb;
    definition.textContent = de;
    definition.append(listenButton(lb.split(' / ')[0], wordClips[key] ?? key));
    item.append(term, definition);
    list.append(item);
  }
  const empty = $('vocab-empty');
  empty.hidden = matches.length > 0;
  empty.textContent = learnedWords.size ? 'Keine passenden Vokabeln gefunden.' : 'Hier erscheinen deine ersten Vokabeln, sobald du eine Aufgabe löst oder die Lösung aufdeckst.';

  const practiced = new Set(exercises.filter(isSolved).flatMap((exercise) => exercise.pair.rules ?? []));
  for (const badge of $('rules').querySelectorAll('[data-rule]')) {
    badge.textContent = practiced.has(badge.dataset.rule) ? 'Geübt' : 'Noch offen';
  }
}

function drawExercise(focus = false) {
  finished = false;
  answer.value = '';
  answer.readOnly = false;
  $('check').disabled = false;
  $('reveal').disabled = false;
  $('next').hidden = true;
  feedback.textContent = '';
  feedback.removeAttribute('data-result');
  $('answer-form').hidden = !current;
  $('position').hidden = !current;
  $('translation-direction').textContent = current
    ? (current.target === 'lb' ? 'Deutsch → Libanesisch' : 'Libanesisch → Deutsch')
    : 'Lektion abgeschlossen';
  if (current) {
    const selected = group();
    $('position').textContent = `${selected.indexOf(current) + 1} / ${selected.length}`;
    $('prompt').textContent = current.pair[current.target === 'lb' ? 'de' : 'lb'];
    $('context').textContent = current.pair.context ?? '';
    answer.placeholder = current.target === 'lb' ? 'In lateinischen Buchstaben' : '';
  } else {
    $('prompt').textContent = 'Gut gemacht!';
    $('context').textContent = 'Wähle eine andere Lektion oder wiederhole diese Aufgaben.';
    showNextButton('Aufgaben wiederholen', 'repeat');
  }
  drawProgress();
  exerciseAudio();
  if (focus) $('prompt').focus();
}

function selectGroup(focus = false) {
  repeat = false;
  current = group().find((exercise) => !isSolved(exercise));
  drawExercise(focus);
}

function advance() {
  if (pending) return;
  const selected = group();
  if (!current) {
    repeat = true;
    current = selected[0];
  } else {
    const index = selected.indexOf(current);
    const following = [...selected.slice(index + 1), ...selected.slice(0, index)];
    current = repeat ? selected[index + 1] : following.find((exercise) => !isSolved(exercise));
    if (!current && !repeat && selected.some((exercise) => !isSolved(exercise))) {
      current = selected.find((exercise) => !isSolved(exercise));
    }
  }
  drawExercise(true);
}

async function submitAnswer(reveal) {
  if (!current || finished || pending || (!reveal && !answer.value.trim())) return;
  const exercise = current;
  const correct = !reveal && isCorrect(exercise, answer.value);
  if (!reveal && !correct) {
    feedback.dataset.result = 'wrong';
    feedback.textContent = 'Das passt noch nicht. Versuch es noch einmal oder zeig dir die Lösung an.';
    answer.focus();
    return;
  }
  const outcome = correct ? 'solved' : 'revealed';
  const account = userId;
  const version = sessionVersion;
  pending = true;
  $('check').disabled = true;
  $('reveal').disabled = true;
  $('logout').disabled = true;
  direction.disabled = true;
  for (const button of $('lessons').children) button.disabled = true;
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
    addProgress(exercise.id, outcome);
    drawProgress();
    drawReferences();
    finished = true;
    answer.readOnly = true;
    feedback.dataset.result = correct ? 'correct' : 'solution';
    feedback.textContent = correct
      ? `Richtig! Musterlösung: ${exercise.pair[exercise.target]}`
      : `So lautet die Lösung: ${exercise.pair[exercise.target]}`;
    showNextButton('Weiter', 'next');
    if (!$('practice').hidden) {
      if (exercise.target === 'lb') exerciseAudio();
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
    direction.disabled = false;
    for (const button of $('lessons').children) button.disabled = false;
  }
}

async function syncProgress(account, version, initial = false) {
  try {
    const { data, error } = await db.from('language_progress')
      .select('exercise_id, outcome').eq('owner_id', account);
    if (version !== sessionVersion) return;
    if (error) throw error;
    for (const row of data) addProgress(row.exercise_id, row.outcome);
    if (initial || $('learn').hidden) {
      lesson = lessons.find(({ id }) => exercises.some(
        (exercise) => exercise.pair.lesson === id && !isSolved(exercise)
      ))?.id ?? lessons[0].id;
      direction.value = 'mixed';
      $('vocab-search').value = '';
      showView('practice');
      selectGroup();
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
      selectGroup();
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
  direction.onchange = () => selectGroup();
  $('vocab-search').oninput = drawReferences;
  $('answer-form').onsubmit = (event) => {
    event.preventDefault();
    submitAnswer(false);
  };
  $('reveal').onclick = () => submitAnswer(true);
  $('next').onclick = advance;
  $('listen').onclick = exerciseAudio;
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
    $('signin').hidden = Boolean(account);
    $('learn').hidden = true;
    $('logout').hidden = !account;
    showStatus(account ? 'Lernfortschritt wird geladen …' : '');
    if (account) setTimeout(() => syncProgress(account, version, true), 0);
  });

  window.addEventListener('focus', () => {
    if (userId && !pending && !$('learn').hidden) syncProgress(userId, sessionVersion);
  });
}

start().catch(() => showStatus('Die App konnte nicht geladen werden. Lade die Seite bitte neu.', true));
