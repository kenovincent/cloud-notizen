import { fsrs, createEmptyCard, Rating } from 'https://cdn.jsdelivr.net/npm/ts-fsrs@5.2.3/dist/index.mjs';
import { mountActivity } from './activity-controls.js?v=wortpaare';
import { activities, speakingExercises, matchesSpeech, allExercises, dialogueExercises, exercises, isCorrect, lessons, listeningExercises, normalize, pairs, rules, words } from './course.js?v=aufgabenmix';
import { projectUrl, publishableKey } from './trainer-config.js';
import { createPronunciation } from './pronunciation.js?v=aufgabenmix';
import { buildCourse, calculateScore, refreshDailyPlan, recordPlanAnswer, pathRounds, skillId, lessonComplete, makeRound, nextPathAction, phaseComplete, POINTS_PER_ANSWER, recordAnswer, wordSkill } from './practice.js?v=tagesnachschub';

const $ = (id) => document.getElementById(id);
const login = $('login');
const status = $('status');
const answer = $('answer');
const feedback = $('feedback');
const tabs = [...document.querySelectorAll('[data-view]')];
const titles = { practice: 'Dein Lernpfad', vocabulary: 'Vokabeln', grammar: 'Grammatik' };
const isSpoken = e => e?.mode === 'produce' || e?.mode === 'speak';
const isInteractive = e => ['match','puzzle','story'].includes(e?.mode);
const solution = e => e.solution ?? e.pair[e.target];
let interaction;
const course = buildCourse(lessons, exercises, listeningExercises, dialogueExercises, speakingExercises, activities);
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
const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const pathDate = new Intl.DateTimeFormat('de-DE', {day:'numeric', month:'short', timeZone:'UTC'});
const dayKey = () => berlinDay.format(new Date());
let memory = new Map();
const exercisesById = new Map(allExercises.map(e => [e.id, e]));
let paths = [];
let todayPath;
let planRequest = 0;
let dueTimer;
function schedulePlanCheck() {
  clearTimeout(dueTimer);
  if (!todayPath || document.hidden) return;
  const now = Date.now();
  const next = [...memory.values()].map(row => Date.parse(row.card.due))
    .concat([...reviewCards].filter(([id]) => !memory.has(id)).map(([,row]) => Date.parse(row.due_at)))
    .filter(time => time > now);
  dueTimer = setTimeout(checkPlan, Math.min(60000,...next.map(time => time-now+80)));
}
async function checkPlan() {
  if (!userId || !todayPath || document.hidden) return;
  if (pending) { clearTimeout(dueTimer); dueTimer=setTimeout(checkPlan,500); return; }
  if (todayPath.day !== dayKey()) {
    if (!current) await syncProgress(userId,sessionVersion,true);
    schedulePlanCheck();
    return;
  }
  const seq = ++planRequest, version = sessionVersion;
  try {
    const plan = await refreshDailyPlan(db,dayKey(),course,progress);
    if (seq!==planRequest || version!==sessionVersion || pending) return;
    if (JSON.stringify(plan.rounds)!==JSON.stringify(todayPath.rounds) || JSON.stringify(plan.answers)!==JSON.stringify(todayPath.answers)) {
      paths = paths.map(p => p.day===plan.day ? plan : p);
      todayPath = plan;
      drawProgress();
    }
  } catch {
    if (version===sessionVersion) showStatus('Tagesplan konnte nicht aktualisiert werden. Neuer Versuch folgt.',true);
  } finally { if (seq===planRequest && version===sessionVersion) schedulePlanCheck(); }
}
function nextDailyIndex() {
  return todayPath ? pathRounds(todayPath).findIndex(r => !r.done) : -1;
}
function dailyId(index) {
  return `daily-${todayPath.day}-${index + 1}`;
}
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
  if (current.mode === 'story') return current.turns;
  if (current.mode === 'dialogue' && !finished) return current.scene.clip;
  return current.pair.clip ?? current.pair.id;
}

function updateExerciseAudio(autoplay = false, delay = 0) {
  const hasLebanese = current && current.mode !== 'match' && (current.target === 'de' || current.mode === 'dialogue' || finished);
  $('listen').hidden = !current || (!hasLebanese && !newMaterial && current.mode !== 'speak');
  $('new-words').hidden = !current || !newMaterial || finished;
  const audioLabel = current?.mode === 'dialogue' && finished ? 'Antwort anhören' : 'Anhören';
  $('listen').title = audioLabel;
  $('listen').setAttribute('aria-label', audioLabel);
  if (autoplay && hasLebanese) pronunciation.play(playbackClip(), delay);
  else if (!hasLebanese) pronunciation.stop();
}

function playExercise() {
  if (!current || pending) return;
  if (recognition) {
    stopSpeaking();
    $('speak').disabled = false;
    $('speech-status').textContent = '';
  }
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
  if (view === 'vocabulary' || view === 'grammar') drawReferences();
  $('page-title').textContent = titles[view];
  if (focus) $('page-title').focus();
}

const launchDialog = $('start-dialog');
function selectedRound(id) {
  const index = nextDailyIndex();
  if (index >= 0 && (id === dailyId(index) || id === 'daily')) {
    const part = pathRounds(todayPath)[index];
    return { kind: 'review', title: `Tagesrunde ${index + 1}`, day: todayPath.day,
      offset: part.offset, answered: part.answered, retryRound: part.retry,
      items: part.ids.map(id => exercisesById.get(id)) };
  }
  const repeat = /^repeat-(\d{4}-\d{2}-\d{2})-([1-9]\d*)$/.exec(id);
  if (repeat) {
    const [, day, number] = repeat;
    const path = paths.find(entry => entry.day === day);
    const part = path && pathRounds(path)[Number(number) - 1];
    if (!part?.done) return;
    const items = part.ids.map(key => exercisesById.get(key));
    if (items.some(item => !item)) return;
    return { kind: 'review-replay', title: `Tagesrunde ${number}`, day, items };
  }
  const next = nextPathAction(course, progress);
  if (index < 0 && next.phase?.marker === id) return next;
  for (const lesson of course) {
    const index = lesson.phases.findIndex(unit => unit.marker === id);
    if (index >= 0 && phaseComplete(lesson.phases[index], progress)) {
      return nextPathAction(course, progress, { lesson, index });
    }
  }
}

function confirmStart(id) {
  const action = selectedRound(id);
  if (!action) return;
  const daily = action.kind === 'review';
  $('launch-title').textContent = action.title ?? action.lesson.title;
  $('launch-detail').textContent = daily
    ? `${action.answered} von ${action.items.length} bearbeitet${action.retryRound ? ' · Zweiter Versuch' : ''}`
    : action.kind === 'review-replay' ? `${action.items.length} Aufgaben`
    : `${action.phase.label} · ${action.items.length} Aufgaben`;
  const link = $('launch-link');
  link.textContent = action.kind === 'review-replay' ? 'Wiederholen' : 'Starten';
  const url = new URL(location.href);
  url.searchParams.set('runde', id);
  link.href = url.href;
  link.hidden = !action.items.length;
  launchDialog.showModal();
  (link.hidden ? launchDialog.querySelector('button') : link).focus();
}

const appTitle = document.title;
let routePending = false;
function displayRoute() {
  if (pending) { routePending = true; return; }
  routePending = false;
  if (!todayPath || $('learn').hidden) return;
  stopSpeaking();
  pronunciation.stop();
  if (launchDialog.open) launchDialog.close();
  current = undefined;
  round = undefined;
  replay = undefined;
  const url = new URL(location.href);
  const id = url.searchParams.get('runde');
  if (todayPath.day !== dayKey()) {
    syncProgress(userId, sessionVersion, true);
    return;
  }
  const action = id && selectedRound(id);
  document.body.classList.toggle('round-window', Boolean(action));
  document.title = action?.lesson?.title ?? (action ? 'Tagesrunde' : appTitle);
  showView('practice');
  if (action?.items.length) {
    if (action.kind === 'phase' && !action.marker) {
      replay = { lesson: action.lesson, index: action.lesson.phases.indexOf(action.phase) };
    }
    startRound(action);
  } else {
    if (id) {
      url.searchParams.delete('runde');
      history.replaceState(null, '', url);
    }
    showReady();
  }
}

function returnToPath() {
  const url = new URL(location.href);
  url.searchParams.delete('runde');
  history.replaceState(null, '', url);
  displayRoute();
}

function drawProgress() {
  if (round) $('round-points').textContent = `${calculateScore(round).points} Punkte`;
  if (document.body.classList.contains('round-window')) return;
  const completed = course.filter((lesson) => lessonComplete(lesson, progress));
  const nextUnit = nextPathAction(course, progress).phase;
  const running = Boolean(current);
  $('total-progress').textContent = `${completed.length} / ${course.length} Stationen`;
  $('course-progress').max = course.length;
  $('course-progress').value = completed.length;
  drawPath(nextUnit, running);
}

function drawPath(nextUnit, running) {
  const container = $('lessons');
  const fragment = document.createDocumentFragment();
  function section(title, color, icon) {
    const station = document.createElement('section');
    station.style.setProperty('--station-color', color);
    const heading = document.createElement('h3');
    const ns = 'http://www.w3.org/2000/svg';
    const badge = document.createElementNS(ns, 'svg');
    const glyph = document.createElementNS(ns, 'use');
    glyph.setAttribute('href', `#icon-${icon}`);
    badge.setAttribute('class', 'control-icon station-icon');
    badge.setAttribute('aria-hidden', 'true');
    badge.append(glyph);
    heading.append(badge, document.createTextNode(title));
    const list = document.createElement('ol');
    list.className = 'station-units';
    list.setAttribute('aria-label', title);
    station.append(heading, list);
    fragment.append(station);
    return list;
  }
  function point(list, label, state, id) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lesson';
    button.dataset.state = state;
    button.disabled = !id || running;
    button.title = label;
    button.setAttribute('aria-label', label);
    if (state === 'active') button.setAttribute('aria-current', 'step');
    if (id) button.onclick = () => confirmStart(id);
    row.append(button);
    list.append(row);
  }
  const active = nextDailyIndex();
  function dailySections(anchor) {
    let inserted = false;
    for (const path of paths.filter(path => path.anchor === anchor)) {
      const today = path.day === todayPath.day;
      const rounds = pathRounds(path);
      if (!rounds.some(part => today || part.done)) continue;
      const date = pathDate.format(new Date(path.day));
      const list = section(today ? 'Heute wiederholen' : `Wiederholt am ${date}`, '#316a89', 'repeat');
      rounds.forEach((part, i) => {
        if (!today && !part.done) return;
        const enabled = today && i === active;
        const state = part.done ? 'done' : enabled ? 'active' : 'locked';
        const id = part.done ? `repeat-${path.day}-${i + 1}` : enabled ? dailyId(i) : null;
        const detail = part.done ? 'Wiederholen' : `${part.answered} von ${part.ids.length} bearbeitet`;
        point(list, `Tagesrunde ${i + 1} · ${detail}`, state, id);
      });
      inserted = true;
    }
    return inserted;
  }
  for (const lesson of course) {
    let list;
    for (const unit of lesson.phases) {
      if (dailySections(unit.marker)) list = undefined;
      list ??= section(lesson.title, ['#166c61', '#74519a', '#a44c34', '#336d9e', '#896519'][course.indexOf(lesson)],
        ({ greetings: 'chat', 'intro-words': 'cards', intro: 'pin', 'cafe-words': 'cards', cafe: 'cup' })[lesson.id]);
      const done = phaseComplete(unit, progress);
      const next = unit === nextUnit && active < 0;
      point(list, `${lesson.title}, ${unit.label}, ${done ? 'Wiederholen' : next ? 'Starten' : 'Gesperrt'}`,
        done ? 'done' : next ? 'active' : 'locked', done || next ? unit.marker : null);
    }
  }
  dailySections('end');
  container.replaceChildren(fragment);
}

function drawReferences() {
  if (!$('grammar').hidden) {
    const practiced = new Set(allExercises.filter(isSolved).flatMap(exercise => exercise.pair.rules ?? []));
    for (const badge of $('rules').querySelectorAll('[data-rule]')) {
      const seen = practiced.has(badge.dataset.rule);
      badge.dataset.practiced = String(seen);
      badge.textContent = seen ? 'Geübt' : 'Noch offen';
    }
  }
  if ($('vocabulary').hidden) return;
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
  empty.textContent = learnedWords.size ? 'Keine passenden Vokabeln gefunden.' : 'Deine ersten Wörter erscheinen nach dem Üben.';


}

const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
let recognition;
function stopSpeaking() {
  const active = recognition;
  recognition = undefined;
  if (active) active.abort();
}
// Use the course spelling for known phrases and letter transliteration for other guesses.
function speechSpelling(text) {
  const known = speakingExercises.filter(exercise => matchesSpeech(exercise, text));
  if (known.length) return known.map(exercise => exercise.pair.lb.replace(/[!?.]+$/, '')).join(' / ');
  const letters = {ا:'a',أ:'a',إ:'i',آ:'aa',ب:'b',ت:'t',ث:'th',ج:'j',ح:'h',خ:'kh',د:'d',ذ:'dh',ر:'r',ز:'z',س:'s',ش:'sch',ص:'s',ض:'d',ط:'t',ظ:'z',ع:'3',غ:'gh',ف:'f',ق:'q',ك:'k',ل:'l',م:'m',ن:'n',ه:'h',و:'w',ي:'y',ى:'a',ة:'e',ء:'2',ؤ:'2',ئ:'2',پ:'p',ڤ:'v',چ:'tsch',گ:'g'};
  return text.normalize('NFKC').replace(/[ـ\u064B-\u065F\u0670]/gu, '')
    .replace(/[\u0621-\u064Aپڤچگ]/gu, letter => letters[letter] ?? letter);
}
function speak() {
  if (!Recognition || recognition || !isSpoken(current) || finished || pending) return;
  pronunciation.stop();
  const status = $('speech-status');
  const mic = $('speak');
  const active = new Recognition();
  recognition = active;
  active.lang = 'ar-LB';
  active.continuous = false;
  active.interimResults = true;
  active.maxAlternatives = 1;
  const words = $('speech-words');
  words.hidden = true;
  words.textContent = '';
  $('speech-details').hidden = true;
  $('speech-details').open = false;
  $('speech-original').textContent = '';
  mic.disabled = true;
  feedback.textContent = '';
  status.textContent = 'Mikrofon startet …';
  active.onstart = () => { if (recognition === active) status.textContent = 'Sprich jetzt.'; };
  const reset = () => {
    if (recognition !== active) return false;
    recognition = undefined;
    mic.disabled = false;
    return true;
  };
  active.onresult = event => {
    if (recognition !== active) return;
    const segments = Array.from(event.results, result => ({
      text: result[0]?.transcript?.trim() ?? '', final: result.isFinal,
    })).filter(segment => segment.text);
    if (!segments.length) {
      words.hidden = true;
      $('speech-details').hidden = true;
      return;
    }
    const transcript = segments.map(segment => segment.text).join(' ');
    const final = segments.every(segment => segment.final);
    words.textContent = (final ? 'Erkannt: ' : 'Vorläufig: ') + speechSpelling(transcript);
    words.hidden = false;
    $('speech-original').textContent = transcript;
    $('speech-reference').hidden = current.mode === 'produce' && !finished;
    $('speech-target').textContent = current.arabicTargets[0];
    $('speech-details').hidden = false;
    if (!final || !reset()) return;
    status.textContent = '';
    submitAnswer(false, transcript);
  };
  active.onerror = event => {
    if (!reset()) return;
    status.textContent = ({
      'not-allowed': 'Erlaube den Mikrofonzugriff und versuche es erneut.',
      'network': 'Der Sprachdienst ist nicht erreichbar. Versuche es erneut.',
      'service-not-allowed': 'Der Browser erlaubt diesen Sprachdienst nicht.',
      'audio-capture': 'Kein Mikrofon verfügbar.',
      'no-speech': 'Nichts gehört. Versuche es erneut.',
      'language-not-supported': 'Arabische Spracherkennung ist hier nicht verfügbar.',
    })[event.error] ?? 'Spracherkennung nicht verfügbar. Versuche es erneut.';
  };
  active.onnomatch = () => { if (reset()) status.textContent = 'Kein Wort erkannt. Tippe erneut auf das Mikrofon.'; };
  active.onend = () => { if (reset()) status.textContent = words.hidden ? 'Keine Wörter vom Browser empfangen. Versuche es erneut.' : 'Keine endgültige Erkennung. Versuche es erneut.'; };
  try { active.start(); } catch { reset(); status.textContent = 'Die Aufnahme konnte nicht starten.'; }
}

function drawExercise(focus = false) {
  stopSpeaking();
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
  const speaking = isSpoken(current);
  const tiles = isInteractive(current);
  const controls = $('activity-controls');
  controls.hidden = !tiles;
  interaction = undefined;
  if (tiles) {
    $('check').disabled = true;
    mountActivity(controls, current, words, (text, correct) => {
      interaction = { text, correct };
      $('check').disabled = !text;
    });
  } else controls.replaceChildren();
  $('speak').hidden = !speaking;
  $('speak').disabled = !Recognition;
  $('speech-details').hidden = true;
  $('speech-words').hidden = true;
  $('speech-words').textContent = '';
  $('speech-status').hidden = !speaking;
  $('speech-status').textContent = speaking && !Recognition ? 'Dieser Browser unterstützt keine Spracherkennung.' : '';
  answer.hidden = speaking || tiles;
  answer.required = !speaking && !tiles;
  $('check').hidden = speaking;
  const isListening = current.mode === 'listen';
  const isDialogue = current.mode === 'dialogue';
  $('exercise').dataset.mode = isListening ? 'listen' : isDialogue ? 'dialogue' : 'translate';
  $('translation-direction').hidden = current.mode === 'speak' || tiles || isListening || isDialogue;
  $('translation-direction').textContent = current.target === 'lb' ? 'Deutsch → Libanesisch' : 'Libanesisch → Deutsch';
  $('position').textContent = item.retry ? 'Noch einmal' : `${round.index + 1} / ${round.items.length}`;
  $('lesson-progress').max = round.items.length;
  $('lesson-progress').value = round.results.size;
  $('prompt').textContent = current.prompt ?? (current.mode === 'speak' ? `Sag „${current.pair.lb.replace(/[!?.]+$/, '')}“.` : isListening ? 'Übersetze ins Deutsche.' : current.scene?.cue ?? current.pair[current.target === 'lb' ? 'de' : 'lb']);
  $('context').textContent = isListening || isDialogue ? '' : current.pair.context ?? '';
  const instructions = { produce: 'Sag es auf Libanesisch.', puzzle: 'Tippe die Wörter in der richtigen Reihenfolge an.', match: 'Tippe je ein Wort pro Spalte an.', story: 'Hör zu und wähle die Antwort.' };
  if (instructions[current.mode]) $('context').textContent = [instructions[current.mode], current.pair.context].filter(Boolean).join(' ');
  $('answer-label').textContent = isDialogue ? 'Deine Antwort auf Libanesisch' : 'Deine Übersetzung';
  $('show-transcript').hidden = speaking || tiles || !current.mode;
  $('exercise-transcript').hidden = true;
  $('exercise-transcript').textContent = '';
  answer.placeholder = current.target === 'lb' ? 'Auf Libanesisch (Umschrift)' : 'Auf Deutsch';
  const seen = learnedVocabulary();
  const { id, words: wordKeys } = current.pair;
  const newSentence = wordKeys.length > 1 && !progress.has(`${id}:lb`) && !progress.has(`${id}:de`);
  newMaterial = !current.mode && (newSentence || wordKeys.some((word) => !seen.has(word)));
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
  pronunciation.stop();
  drawProgress();
}

function startRound(action) {
  if (pending || current || !action.items?.length) return;
  if (action.kind !== 'phase') replay = undefined;
  const title = action.title ?? `${action.lesson.title} · ${action.phase.label}`;
  round = { ...makeRound(crypto.randomUUID(), action.items, title), action, complete: false };
  if (action.kind === 'review') {
    for (let i = 0; i < action.answered; i++) {
      const correct = todayPath.answers[action.offset + i];
      recordAnswer(round, correct, false, '');
      round.results.get(action.items[i].id).resumed = true;
      round.index++;
    }
  }
  $('round-summary').hidden = true;
  $('exercise').hidden = false;
  drawExercise(true);
  drawProgress();
}

function endRound() {
  stopSpeaking();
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
    : round.complete ? (round.action.kind === 'review-replay' ? 'Tagesrunde wiederholt' : round.action.kind === 'review' ? 'Tagesrunde beendet' : phaseComplete(round.action.phase, progress) ? 'Abschnitt abgeschlossen' : 'Abschnitt weiter üben') : 'Runde pausiert';
  $('summary-title').textContent = round.title;
  $('summary-score').textContent = `${points} / ${round.items.length * POINTS_PER_ANSWER}`;
  $('summary-correct').textContent = correctCount;
  $('summary-practice').textContent = difficult.length;
  $('summary-details').textContent = round.complete ? '' : `${results.length} / ${round.items.length} bearbeitet`;
  const list = $('summary-results');
  list.replaceChildren();
  for (const result of results) {
    const { exercise, status, submitted, recalled } = result;
    const row = document.createElement('li');
    const prompt = document.createElement('strong');
    const mark = document.createElement('span');
    const detail = document.createElement('p');
    row.dataset.result = status;
    prompt.textContent = exercise.prompt ?? (exercise.scene ? `${exercise.scene.title} · ${exercise.scene.spoken}`
      : exercise.pair[exercise.target === 'lb' ? 'de' : 'lb']);
    mark.className = 'result-mark';
    mark.textContent = { correct: 'Richtig · +10 Punkte', incorrect: 'Erste Antwort falsch', supported: 'Mit Lösungshilfe' }[status];
    if (result.resumed && status !== 'correct') mark.textContent = 'Noch nicht selbstständig gelöst';
    const response = !isSpoken(exercise) && submitted && status !== 'correct' ? `Deine Antwort: ${submitted} · ` : '';
    const retry = status !== 'correct' && recalled ? ' · Bei der Wiederholung richtig' : '';
    detail.textContent = `${response}Musterlösung: ${solution(exercise)}${retry}`;
    if (round.action.kind === 'review' && status !== 'correct') {
      detail.textContent += round.action.retryRound ? ' · Wird an einem späteren Tag wiederholt.' : ' · Zweiter Versuch folgt im Tagespfad.';
    }
    row.append(prompt, mark, detail);
    list.append(row);
  }
  $('back-to-lessons').textContent = 'Zum Lernpfad';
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
    if (routePending) displayRoute();
  }
}

async function submitAnswer(reveal, transcript) {
  const spoken = isSpoken(current);
  const submitted = spoken ? transcript ?? '' : isInteractive(current) ? interaction?.text ?? '' : answer.value.trim();
  if (!current || finished || pending || (!reveal && !submitted)) return;
  const exercise = current;
  stopSpeaking();
  const correct = !reveal && (spoken ? matchesSpeech(exercise, submitted) : interaction?.correct ?? isCorrect(exercise, submitted));
  if (!reveal && !correct && round.action.kind !== 'review') {
    firstWrong ??= submitted;
    feedback.removeAttribute('data-result');
    requestAnimationFrame(() => { if (current === exercise && !finished) feedback.dataset.result = 'wrong'; });
    feedback.textContent = spoken ? 'Der Browser hat ein anderes Wort erkannt. Sprich noch einmal.' : 'Versuch es noch einmal.';
    tone('wrong');
    (spoken ? $('speak') : isInteractive(current) ? $('activity-controls').querySelector('button') : answer)?.focus();
    return;
  }
  
  const firstCorrect = correct && firstWrong === undefined && !usedHelp;
  const outcome = firstCorrect ? 'solved' : 'revealed';
  const helped = usedHelp || (reveal && firstWrong === undefined);
  const account = userId;
  const version = sessionVersion;
  pending = true;
  $('activity-controls').disabled = true;
  $('check').disabled = true;
  $('reveal').disabled = true;
  $('logout').disabled = true;
  $('end-round').disabled = true;
  try {
    const key = skillId(exercise);
    const step = round.queue[round.index];
    step.token ??= crypto.randomUUID();
    ++planRequest;
    const previous = memory.get(key);
    const now = new Date();
    const card = scheduler.next(previous?.card ?? createEmptyCard(now), now, firstCorrect ? Rating.Good : Rating.Again).card;
    const daily = round.action.kind === 'review';
    const { data, error } = await db.rpc(daily ? 'answer_trainer_path' : 'save_trainer_attempt', {
      p_token: step.token, p_exercise: exercise.id, p_skill: key, p_correct: firstCorrect,
      ...(daily ? { p_day: round.action.day, p_position: round.action.offset + round.index } : { p_daily: false }),
      p_card: card, p_revision: previous?.revision ?? 0,
    });
    if (error) throw error;
    if (version !== sessionVersion) return;
    if (data !== 'saved') {
      pending = false;
      await syncProgress(account, version);
      if (daily || data === 'limit') { returnToPath(); return; }
      throw new Error('Review changed');
    }
    memory.set(key, { card, revision: (previous?.revision ?? 0) + 1 });
    if (daily) recordPlanAnswer(todayPath, firstCorrect);
    recordAnswer(round, round.queue[round.index].retry ? correct && !usedHelp : firstCorrect,
      helped, firstWrong ?? (reveal ? '' : submitted));
    addProgress(exercise.id, outcome);
    drawProgress();
    drawReferences();
    finished = true;
    if (spoken) $('speak').disabled = true;
    else if (['dialogue','listen'].includes(exercise.mode)) showTranscript();
    answer.readOnly = true;
    feedback.dataset.result = firstCorrect ? 'correct' : 'solution';
    feedback.textContent = firstCorrect && normalize(submitted) === normalize(solution(exercise))
      ? 'Richtig!' : correct
      ? `${firstCorrect && !round.queue[round.index].retry ? 'Richtig! +10 Punkte.' : usedHelp ? 'Mit Hilfe · als nicht gewusst gewertet.' : 'Richtig!'} Musterlösung: ${solution(exercise)}`
      : `${reveal ? 'Mit Hilfe' : 'Noch nicht gewusst'}. Musterlösung: ${solution(exercise)}`;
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
    $('activity-controls').disabled = finished;
    $('check').disabled = finished || (isInteractive(current) && !interaction?.text);
    $('reveal').disabled = finished;
    $('logout').disabled = false;
    $('end-round').disabled = false;
    if (routePending) displayRoute();
  }
}

async function syncProgress(account, version, initial = false) {
  try {
    const today = dayKey();
    const [saved, reviews, memories, plans] = await Promise.all([
      db.from('language_progress').select('exercise_id, outcome').eq('owner_id', account),
      db.from('language_review_cards').select('exercise_id, stage, due_at').eq('owner_id', account),
      db.from('trainer_memory').select('skill,card,revision').eq('owner_id', account),
      db.from('trainer_paths').select('day,anchor,initial_tasks,answers,rounds').eq('owner_id', account).order('day', {ascending:false}).limit(730),
    ]);
    if (version !== sessionVersion || pending) return;
    if (saved.error || reviews.error) throw saved.error ?? reviews.error;
    if (memories.error) throw memories.error;
    memory = new Map(memories.data.map(row => [row.skill,row]));
    if (plans.error) throw plans.error;
    for (const row of saved.data) addProgress(row.exercise_id, row.outcome);
    reviewCards = new Map(reviews.data.map((card) => [card.exercise_id, card]));
    const history = plans.data.reverse();
    const plan = await refreshDailyPlan(db,today,course,progress);
    if (version !== sessionVersion || pending) return;
    paths = [...history.filter(p => p.day !== today), plan];
    todayPath = plan;
    schedulePlanCheck();
    if (initial || $('learn').hidden) {
      replay = undefined;
      $('vocab-search').value = '';
      $('learn').hidden = false;
      displayRoute();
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
  const sounds = $('practice-sounds');
  try { sounds.checked = localStorage.getItem('trainer-game-sounds') !== 'off'; } catch {}
  sounds.onchange = () => {
    try { localStorage.setItem('trainer-game-sounds', sounds.checked ? 'on' : 'off'); } catch {}
  };
  $('launch-link').onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    history.pushState(null, '', event.currentTarget.href);
    displayRoute();
  };
  window.addEventListener('popstate', displayRoute);
  $('end-round').onclick = () => { if (!pending) endRound(); };
  $('back-to-lessons').onclick = returnToPath;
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
  $('speak').onclick = speak;
  window.addEventListener('pagehide', stopSpeaking);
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
    stopSpeaking();
    userId = account;
    pronunciation.stop();
    paths = [];
    todayPath = undefined;
    memory = new Map();
    progress = new Map();
    reviewCards = new Map();
    current = undefined;
    round = undefined;
    replay = undefined;
    if (launchDialog.open) launchDialog.close();
    document.body.classList.remove('round-window');
    $('signin').hidden = Boolean(account);
    $('learn').hidden = true;
    $('logout').hidden = !account;
    showStatus(account ? 'Lernfortschritt wird geladen …' : '');
    if (account) setTimeout(() => syncProgress(account, version, true), 0);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(dueTimer);
    else checkPlan();
  });
  window.addEventListener('focus', () => {
    if (userId && !pending && !current && !$('learn').hidden) syncProgress(userId, sessionVersion);
  });
}

start().catch(() => showStatus('Die App konnte nicht geladen werden. Lade die Seite bitte neu.', true));
