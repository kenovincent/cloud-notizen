import { mountActivity } from './activity-controls.js?v=wortpaare';

// IDs are persistent. Retire a type via deprecated, then archived after migrating content.
// Experimental types are preview-only. Difficulty is editorial, independent of FSRS.
const defaults = {
  status: 'active', instruction: '',
  prompt: e => e.prompt ?? e.scene?.cue ?? e.pair[e.target === 'lb' ? 'de' : 'lb'],
  audio: e => e.pair.clip,
  solution: e => e.solution ?? e.pair[e.target],
  fields() {}, prepare() {}, validate() {},
  check(e, answer, api, correct) {
    if (this.input === 'tiles') return correct === true;
    return this.input === 'speech' ? api.matchesSpeech(e, answer) : api.isCorrect(e, answer);
  },
  mount: mountActivity
};
const definitions = {
  read: {
    label: 'Lesen und Verstehen', icon: '📖', difficulty: 2, target: 'de', input: 'text',
    fields(x, p, {input, pick, audioSequence}) { input(p,'deAlt','Weitere deutsche Lösungen · mit | trennen',false,true); },
  },
  produce: {
    label: 'Selbst formulieren', icon: '🎙', difficulty: 7, target: 'lb', input: 'speech',
    instruction: 'Sag es auf Libanesisch.',
    fields(x, p, {input, pick, audioSequence}) { input(x,'arabicTargets','Arabische Spracherkennung · Varianten mit | trennen',true,true); },
    validate(x, p, {link, text, fail}) { if(!p.clip||!x.arabicTargets?.length)fail('Audio oder arabische Referenz fehlt') },
  },
  speak: {
    label: 'Nachsprechen', icon: '🔊', difficulty: 3, target: 'lb', input: 'speech',
    prompt: e => 'Sag „'+e.pair.lb.replace(/[!?.]+$/, '')+'“.',
    fields(x, p, {input, pick, audioSequence}) { input(x,'arabicTargets','Arabische Spracherkennung · Varianten mit | trennen',true,true); },
    validate(x, p, {link, text, fail}) { if(!p.clip||!x.arabicTargets?.length)fail('Audio oder arabische Referenz fehlt') },
  },
  story: {
    label: 'Hördialog', icon: '🎧', difficulty: 5, target: 'de', input: 'tiles',
    audio: e => e.turns,
    instruction: 'Hör zu und wähle die Antwort.',
    fields(x, p, {input, pick, audioSequence}) { input(x,'prompt','Verständnisfrage');input(x,'choices','Antworten · richtige zuerst · mit | trennen',false,true);audioSequence(x,'turns',false) },
    prepare(x, p, doc) { x.choices??=[];x.solution=x.choices[0] },
    validate(x, p, {link, text, fail}) { if(!x.turns?.length||!text(x.prompt)||new Set(x.choices).size<2||!x.choices?.includes(x.solution))fail('Frage, Auswahl oder Audio fehlt');for(const t of x.turns??[])link('clip',t) },
  },
  dialogue: {
    label: 'Mini-Dialog', icon: '💬', difficulty: 6, target: 'lb', input: 'text',
    audio: (e, finished) => finished ? e.pair.clip : e.scene?.clip, hideContext: true,
    fields(x, p, {input, pick, audioSequence}) { x.scene??={};input(x.scene,'title','Szene');input(x.scene,'spoken','Gesprochener Satz');pick(x.scene,'clip','clip','Dialogaufnahme');input(x.scene,'cue','Arbeitsauftrag');input(p,'lbAlt','Weitere Antworten · mit | trennen',false,true) },
    validate(x, p, {link, text, fail}) { link('clip',x.scene?.clip);if(!text(x.scene?.cue)||!text(x.scene?.spoken))fail('Dialog fehlt') },
  },
  match: {
    label: 'Zuordnung', icon: '🧩', difficulty: 1, target: 'de', input: 'tiles',
    pairs: true, audio: () => null,
    instruction: 'Tippe je ein Wort pro Spalte an.',
    fields(x, p, {input, pick, audioSequence}) { input(x,'prompt','Arbeitsauftrag'); },
    prepare(x, p, doc) { x.prompt||='Welche Wörter gehören zusammen?';x.members=p.words.map(w=>x.members?.find(m=>m.words[0]===w)??{lb:doc['word/'+w].lb,words:[w]});x.solution=x.members.map(m=>m.lb+' – '+doc['word/'+m.words[0]].de).join(' · ') },
    validate(x, p, {link, text, fail}) { if((x.members?.length??0)<2||new Set(x.members.map(m=>m.words[0])).size!==x.members.length)fail('Mindestens zwei unterschiedliche Paare');for(const m of x.members??[])link('word',m.words[0]) },
  },
  puzzle: {
    label: 'Satzbau', icon: '🧱', difficulty: 4, target: 'lb', input: 'tiles',
    instruction: 'Tippe die Wörter in der richtigen Reihenfolge an.',
    prepare(x, p, doc) { x.prompt=p.de;x.tokens=p.lb.toLowerCase().replace(/[.!?]/g,'').trim().split(/\s+/) },
    validate(x, p, {link, text, fail}) { if((x.tokens?.length??0)<2)fail('Mindestens zwei Wörter erforderlich') },
  },
  listen: {
    label: 'Hören (Altbestand)', icon: '🎧', difficulty: 3, target: 'de', input: 'text',
    status: 'archived', prompt: () => 'Übersetze ins Deutsche.', hideContext: true,
  },
};
export const registry = Object.freeze(Object.fromEntries(Object.entries(definitions).map(([id,d]) =>
  [id, Object.freeze({...defaults, ...d, id})])));
export function spec(e) {
  const id = typeof e === 'string' ? e : e?.mode ?? 'read';
  return Object.hasOwn(registry,id) ? registry[id] : undefined;
}
export const runnable = e => ['active','deprecated'].includes(spec(e)?.status);
export const available = Object.values(registry).filter(d => ['active','experimental'].includes(d.status));
export function presentation(e) {
  const d = spec(e);
  return {prompt: d.prompt(e), context: d.hideContext ? '' : [d.instruction,e.pair.context].filter(Boolean).join(' ')};
}
