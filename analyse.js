import * as C from './course.js?v=aufgabenmix';
import {refreshDailyPlan,recordPlanAnswer,buildCourse,skillId,pathRounds,dailyItems,phaseComplete} from './practice.js?v=tagesnachschub';
import {projectUrl,publishableKey} from './trainer-config.js';

const course=buildCourse(C.lessons,C.exercises,C.listeningExercises,C.dialogueExercises,C.speakingExercises,C.activities);
const pathIds = new Set(course.flatMap(lesson => lesson.phases.flatMap(phase => phase.items.map(item => item.id))));
const types={read:'Lesen und Verstehen',produce:'Selbst formulieren',speak:'Nachsprechen',story:'Hördialog',dialogue:'Mini-Dialog',match:'Zuordnung',puzzle:'Satzbau',listen:'Hören (Altbestand)'};
const type=e=>types[e.mode??'read'];
const catalog=new Map(C.allExercises.map(e=>[e.id,e]));
const active=C.allExercises.filter(e=>e.mode!=='listen');
const bySkill=new Map();
for(const e of active){const id=skillId(e);if(!bySkill.has(id))bySkill.set(id,[]);bySkill.get(id).push(e)}
const view=document.querySelector('#view'),status=document.querySelector('#status');
const tabs=['Scheduler-Debugger','Kursinspektor','Testlabor','Vokabeln','Grammatik'];
const day=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date(d));
const fmt=d=>d?new Date(d).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}):'–';
const num=n=>Number.isFinite(n)?n.toFixed(2):'–';
const stages=['Neu','Lernen','Wiederholung','Wiederlernen'];
let tab=tabs[0],data,engine,version=0;
function el(tag,text,parent){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(parent)parent.append(n);return n}
function box(title){const n=el('section',null,view);n.className='panel';el('h2',title,n);return n}
function details(parent,title){const d=el('details',null,parent);el('summary',title,d);return d}
function table(parent,heads,rows,ids=[]){const wrap=el('div',null,parent);wrap.className='scroll';const t=el('table',null,wrap),h=el('tr',null,el('thead',null,t));heads.forEach(s=>el('th',s,h));const b=el('tbody',null,t);for(const [index,row] of rows.entries()){const r=el('tr',null,b);if(ids[index])markArchived(r,ids[index]);row.forEach(s=>el('td',s,r))}}
function markArchived(node,id) {
 if (pathIds.has(id)) return;
 node.classList.add('archived-task');
 node.title = 'Außerhalb des aktuellen Lernpfads';
}
function name(id){const e=catalog.get(id);return e?type(e)+' · '+(e.prompt??e.scene?.cue??e.pair.lb):id}
function vocab(e){return e.pair.words.map(k=>C.words[k][0]).join(', ')}
function lessonView(){
 for(const lesson of course){
  const section=box(lesson.title);
  for(const phase of lesson.phases){
   const group=details(section,phase.label+' · '+phase.items.length+' Aufgaben');
   el('code',phase.marker,group);
   for(const [index,e] of phase.items.entries()){
    const item=details(group,(index+1)+'. '+name(e.id));
    const prompt=e.prompt??e.scene?.cue??(e.mode==='speak'?'Sag „'+e.pair.lb+'“.':e.pair[e.target==='lb'?'de':'lb']);
    const answers=e.arabicTargets??(e.solution?[e.solution]:[e.pair[e.target],...(e.pair[e.target+'Alt']??[])]);
    table(item,['Feld','Wert'],[
     ['Aufgaben-ID',e.id],['Karten-ID',skillId(e)],['Aufgabenstellung',prompt],['Ziel / Varianten',answers.join(' · ')],
     ['Audio / Clip-IDs',(e.turns??(e.scene?[e.scene.clip,e.pair.clip??e.pair.id]:e.mode==='match'?[]:[e.pair.clip??e.pair.id])).join(' → ')||'–'],
     ['Vokabeln',vocab(e)],['Grammatik',(e.pair.rules??[]).map(k=>C.rules[k].title).join(' · ')||'–'],
     ...(e.choices?[['Auswahl',e.choices.join(' · ')]]:[]),...(e.tokens?[['Bausteine',e.tokens.join(' · ')]]:[])
    ]);
   }
  }
 }
}
function refs(grammar){const b=box(grammar?'Grammatikregeln':'Vokabelverzeichnis');for(const [id,value] of Object.entries(grammar?C.rules:C.words)){const entries=active.filter(e=>(grammar?e.pair.rules??[]:e.pair.words).includes(id));const used=data&&entries.some(e=>grammar?data.progress.get(e.id)==='solved':data.progress.has(e.id));const d=details(b,(grammar?value.title:value.join(' · '))+(data?(used?' · geübt':' · offen'):''));if(grammar){el('p',value.text,d);el('p',value.example,d)}table(d,['Station','Aufgabentyp','Inhalt'],entries.map(e=>[C.lessons.find(l=>l.id===e.pair.lesson)?.title,type(e),e.prompt??e.pair.lb]))}}
function mechanics(){const b=box('So entsteht eine Tagesrunde');const ol=el('ol',null,b);for(const s of ['Jede Aufgabe hat eine eigene Karte mit derselben ID. Wiederholungen dieser Aufgabe aktualisieren genau diese Karte.','Direkt richtig ohne Hilfe → Good. Fehler im ersten Versuch oder Hilfe → Again. Der Trainer nutzt ts-fsrs 5.2.3 mit 90 % Ziel-Behalten und ohne Zufallsstreuung.','FSRS berechnet aus dem letzten Lernstand, der verstrichenen Zeit und der Bewertung den nächsten Termin. Stabilität beschreibt die Haltbarkeit der Erinnerung, Schwierigkeit die geschätzte Lernschwierigkeit.','Beim Öffnen und während der Nutzung nimmt der Trainer fällige Aufgaben in den heutigen Plan auf. Jede Aufgabe wird anhand ihres eigenen Termins ausgewählt. Für ältere Lernstände wird ein vorhandener früherer Termin verwendet.','Der gespeicherte Plan enthält Runden mit höchstens acht Aufgaben. Fehler aus den ersten Runden bilden einen zweiten Durchgang. Im Tagesverlauf fällig werdende Karten kommen in zusätzliche Runden. Bereits offene Karten werden übersprungen.'])el('li',s,ol)}
function schedule(){
 if(!data){mechanics();return}
 const {memory,progress,plans,legacy}=data, now=Date.now();
 const due=dailyItems(active,progress,legacy,memory,now);
 const today=plans.find(p=>p.day===day(now));
 const positions=new Map();
 let remaining=0;
 for(const [i,part] of (today?pathRounds(today):[]).entries()){
  for(const [j,id] of part.ids.entries()){
   const key=catalog.has(id)?skillId(catalog.get(id)):id;
   if(!positions.has(key))positions.set(key,[]);
   const result=today.answers[part.offset+j];
   if(result===undefined)remaining++;
   positions.get(key).push({open:result===undefined,label:'R'+(i+1)+' / '+(j+1)+' · '+(result===undefined?'offen':result?'richtig':'Fehler / Hilfe')});
  }
 }
 const diff=due.filter(e=>!positions.get(skillId(e))?.some(slot=>slot.open));
 const b=box('FSRS und Tagesplan'),stats=el('div',null,b);stats.className='stats';
 for(const [v,k] of [[due.length,'jetzt fällige Karten'],[remaining,'offene Planaufgaben'],[diff.length,'fällig ohne offene Planposition']]){const n=el('div',null,stats);el('strong',v,n);el('span',k,n)}
 const why=details(b,'Fälligkeit ohne offene Planposition untersuchen');why.open=true;
 el('p',today?'Vergleich mit dem gespeicherten Plan vom '+today.day+'.':'Für heute wurde noch kein Plan gespeichert.',why);
 el('small','Der bisherige Plan speichert Aufgaben und Ergebnisse. Frühere Fälligkeitswerte lassen sich daraus allein nicht rekonstruieren.',why);
 if(!diff.length)el('p','Keine Abweichungen.',why);
 for(const e of diff){
  const key=skillId(e), row=details(why,key+' · '+name(e.id)),card=memory.get(key)?.card;
  table(row,['Gespeicherter Plan','Letzte Bewertung am','FSRS-Termin','Planungsstatus'],[[
   positions.get(key)?.map(s=>s.label).join(' / ')??'Keine Position',fmt(card?.last_review),fmt(card?.due??legacy.get(e.id)?.due_at),
   positions.has(key)?'Bereits bearbeitet und aktuell fällig':today?'Im heutigen Plan nicht enthalten':'Kein Tagesplan'
  ]]);
 }
 const entries = [...new Set([...active.map(e => e.id), ...memory.keys(), ...data.counts.keys()])].map(id => ({
  id, correct: data.correctCounts.get(id) ?? 0, card: memory.get(id)?.card, count: data.counts.get(id) ?? 0
 }));
 const charts = box('Kartenstatistik');
 function chart(title, groups, exact = false) {
  el('h3', title, charts);
  const bars = el('div', null, charts);
  bars.className = 'bars';
  const max = Math.max(1, ...groups.map(g => g.items.length));
  for (const {label, items} of groups) {
   const button = el('button', null, bars);
   button.className = 'bucket';
   button.setAttribute('aria-label', label + ' · ' + items.length + ' Karten anzeigen');
   el('b', items.length, button);
   el('i', null, button).style.height = Math.round(items.length / max * 64) + 'px';
   el('span', label, button);
   button.onclick = () => {
    filter.value = exact ? String(items[0].count) : '';
    selected = exact ? null : {label, items};
    drawCards();
    cards.scrollIntoView({block:'start'});
    heading.focus({preventScroll:true});
   };
  }
 }
 function group(records, key, compare) {
  const groups = new Map();
  for (const record of records) {
   const k = key(record);
   if (!groups.has(k)) groups.set(k, []);
   groups.get(k).push(record);
  }
  return [...groups].sort(([a],[b]) => compare(a,b)).map(([label,items]) => ({label,items}));
 }
 el('h3','Antwortstufen im aktuellen Lernpfad',charts);
 el('p','Jedes Feld zählt Aufgaben mit derselben Antwortbilanz. Eine Antwort mit Hilfe zählt als Fehler. Tippe auf eine Zahl, um die Karten und ihre FSRS-Termine zu sehen.',charts);
 const pathEntries = entries.filter(entry => pathIds.has(entry.id));
 const columns = [...new Set(pathEntries.map(entry => entry.correct))].sort((a,b) => a-b);
 const levels = group(pathEntries, entry => entry.count-entry.correct, (a,b) => a-b);
 const wrap = el('div',null,charts);
 wrap.className = 'scroll';
 const grid = el('table',null,wrap);
 grid.className = 'answer-levels';
 el('caption','Spalten: direkt richtig · Zeilen: Fehler / Hilfe',grid);
 const header = el('tr',null,el('thead',null,grid));
 el('th','Fehler ↓ / Richtig →',header);
 for (const correct of columns) el('th',correct,header).scope='col';
 const body = el('tbody',null,grid);
 const peak = Math.max(1,...levels.flatMap(level => columns.map(correct => level.items.filter(entry => entry.correct === correct).length)));
 for (const level of levels) {
  const row = el('tr',null,body);
  el('th',level.label,row).scope='row';
  for (const correct of columns) {
   const cell = el('td',null,row);
   const items = level.items.filter(entry => entry.correct === correct);
   if (!items.length) { cell.textContent='–'; continue; }
   const label = correct+' richtig · '+level.label+' Fehler / Hilfe';
   const button = el('button',items.length,cell);
   button.style.backgroundColor = 'hsl(160 38% '+(96-34*items.length/peak)+'%)';
   button.setAttribute('aria-label',label+' · '+items.length+' Karten anzeigen');
   button.onclick = () => {
    selected = {label,items};
    filter.value = '';
    drawCards();
    cards.scrollIntoView({block:'start'});
    heading.focus({preventScroll:true});
   };
  }
 }
 el('small','FSRS berücksichtigt zusätzlich Zeitpunkt und Reihenfolge der Antworten. Karten derselben Antwortstufe können deshalb unterschiedliche Termine haben.',charts);
 const byCount = group(entries, x => x.count, (a,b) => a-b);
 chart('Bewertete Antworten je Aufgabe', byCount.map(g => ({...g,label:g.label+'×'})), true);
 const byState = group(entries, x => x.card ? stages[x.card.state] : 'Ohne FSRS-Stand', (a,b) => a.localeCompare(b,'de'));
 chart('Karten nach Lernzustand', byState);
 const dates = group(entries.filter(x => x.card?.due), x => Date.parse(x.card.due)<=now ? 'Fällig' : day(x.card.due),
  (a,b) => a===b ? 0 : a==='Fällig' ? -1 : b==='Fällig' ? 1 : a.localeCompare(b));
 if (dates.length) chart('Gespeicherte Wiederholungstermine · Berlin', dates);
 const candidates=details(b,'Jetzt fällige Aufgaben ('+due.length+')');table(candidates,['Aufgabe','Karte'],due.map(e=>[name(e.id),skillId(e)]));
 const p=box('Gespeicherte Tagespläne'); if(!plans.length)el('p','Noch kein Tagesplan gespeichert.',p);
 const select=el('select',null,p);select.setAttribute('aria-label','Tag auswählen');for(const plan of plans)el('option',plan.day,select).value=plan.day;
 const rounds=el('div',null,p);function drawPlan(){rounds.replaceChildren();const plan=plans.find(x=>x.day===select.value);if(!plan)return;const blocks=pathRounds(plan);if(!blocks.length)el('p','Beim Anlegen dieses Plans war keine Aufgabe fällig.',rounds);blocks.forEach((part,i)=>{const d=details(rounds,'Runde '+(i+1)+(part.retry?' · zweiter Versuch':'')+' · '+part.answered+'/'+part.ids.length);table(d,['Aufgabe','Ergebnis'],part.ids.map((id,j)=>[name(id),['Fehler / Hilfe','Richtig'][Number(plan.answers[part.offset+j])]??'Offen']),part.ids)})} select.onchange=drawPlan;drawPlan();
 const cards = box('Karten im Detail');
 const heading = cards.querySelector('h2');
 heading.tabIndex = -1;
 const label = el('label','Anzahl der Antworten (genau) ',cards);
 const filter = el('input',null,label);
 filter.type = 'number'; filter.min = '0'; filter.step = '1'; filter.placeholder = 'Alle';
 el('p','Gezählt werden gespeicherte Bewertungen pro Aufgaben-ID, einschließlich Fehlern und Antworten mit Hilfe.',cards);
 el('small','Rot markierte Aufgaben gehören zum früheren Kurs.',cards).className = 'archive-legend';
 const reset = el('button','Filter zurücksetzen',cards);
 const result = el('p',null,cards);
 result.setAttribute('role','status');
 const list = el('div',null,cards);
 let selected = null;
 function drawCards() {
  list.replaceChildren();
  const valid = filter.validity.valid;
  const matches = (selected?.items ?? entries).filter(x => valid && (filter.value === '' || x.count === filter.valueAsNumber));
  result.textContent = valid ? (selected ? selected.label+' · ' : '') + matches.length+' Karten' : 'Bitte eine ganze Zahl ab 0 eingeben.';
  reset.hidden = !selected && !filter.value && valid;
  for (const {id,card:c,count} of matches) {
   const d = details(list,name(id)+' · '+count+'×');
   markArchived(d,id);
   d.ontoggle = () => {
    if (!d.open || d.childElementCount > 1) return;
    el('code',id,d);
    const correct = data.correctCounts.get(id) ?? 0;
    el('p','Antwortbilanz · '+correct+' richtig · '+(count-correct)+' Fehler / Hilfe',d);
    el('p','Planposition heute · '+(positions.get(id)?.map(slot=>slot.label).join(' / ')??'Keine'),d);
    el('p','Letzte gespeicherte Bewertung · '+(data.last.get(id)??'Keine'),d);
    if (!c) { el('p','Für diese Aufgabe ist noch kein eigener FSRS-Stand gespeichert.',d); return; }
    table(d,['Zustand','Fällig','Intervall (Tage)','Stabilität','Schwierigkeit','FSRS-Bewertungen','Rückfälle'],
     [[stages[c.state],fmt(c.due),c.scheduled_days,num(c.stability),num(c.difficulty),c.reps,c.lapses]]);
    const t = new Date();
    table(d,['Bei einer Antwort jetzt','Nächster Termin'],[['Fehler / Hilfe',engine.Rating.Again],['Direkt richtig',engine.Rating.Good]].map(([label,r])=>[label,fmt(engine.scheduler.next(c,t,r).card.due)]));
   };
  }
 }
 filter.oninput = drawCards;
 reset.onclick = () => { selected = null; filter.value = ''; drawCards(); filter.focus(); };
 drawCards();
 mechanics();
}
let sandbox;
function freshLab(){
 return {time:Date.now(),progress:new Map(),memory:new Map(),plans:new Map(),log:[],selected:course[0].phases[0].items[0].id};
}
function labView(){
 sandbox??=freshLab();
 const sim=sandbox, panel=box('Testlabor · fiktives Lernkonto');
 if(!engine){el('p','FSRS wird geladen.',panel);return}
 const date=new Date(sim.time),key=day(date),plan=sim.plans.get(key);
 el('p','Simulationszeit '+fmt(date)+' Uhr. Alle Änderungen bleiben in diesem Tab.',panel);
 const select=el('select',null,panel);select.setAttribute('aria-label','Aufgabe simulieren');
 for(const e of active)el('option',name(e.id)+' · '+e.id,select).value=e.id;
 select.value=sim.selected;select.onchange=()=>{sim.selected=select.value};
 const actions=el('div',null,panel);actions.className='actions';
 function action(label,fn){const b=el('button',label,actions);b.onclick=()=>{fn();render()};return b}
 function answer(e,correct){
  const id=skillId(e),prior=sim.memory.get(id);
  const c=engine.scheduler.next(prior?.card??engine.createEmptyCard(date),date,correct?engine.Rating.Good:engine.Rating.Again).card;
  sim.memory.set(id,{card:c,revision:(prior?.revision??0)+1});
  if(correct||!sim.progress.has(e.id))sim.progress.set(e.id,correct?'solved':'revealed');
  sim.log.unshift([fmt(date),id,correct?'Good':'Again',fmt(prior?.card.due),fmt(c.due)]);
 }
 action('Aufgabe richtig',()=>answer(catalog.get(sim.selected),true));
 action('Antwort mit Hilfe',()=>answer(catalog.get(sim.selected),false));
 const first=course[0].phases[0];
 action('Ersten Abschnitt lösen',()=>{first.items.forEach(e=>answer(e,true));sim.progress.set(first.marker,'solved')});
 action('Kursupdate testen',()=>{
  const extra={...first.items[0],id:'match-testlabor:de'};
  const updated={...first,items:[...first.items,extra]};
  const state=p=>phaseComplete(p,sim.progress)?'abgeschlossen':'offen';
  sim.updateResult='Erster Abschnitt vor dem Update: '+state(first)+'. Mit zusätzlicher Zuordnung: '+state(updated)+'. Abschlussmarker: '+(sim.progress.get(first.marker)??'fehlt')+'.';
 });
 if(sim.updateResult)el('p',sim.updateResult,panel);
 action('+3 Tage',()=>{sim.time+=3*86400000});
 const due=dailyItems(active,sim.progress,new Map(),sim.memory,sim.time);
 action('Tagesplan öffnen',()=>{sim.plans.set(key,{day:key,initial_tasks:due.map(e=>e.id),answers:[]})}).disabled=!!plan;
 if(plan){
  plan.rounds??=pathRounds(plan).map(({ids,retry})=>({ids,retry}));
  const queued=new Set(pathRounds(plan).flatMap(r=>r.ids.slice(r.answered)));
  const extra=due.filter(e=>!queued.has(e.id)).map(e=>e.id);
  const tail=pathRounds(plan).at(-1);
  if(tail && !tail.retry && !tail.answered) tail.ids.push(...extra.splice(0,8-tail.ids.length));
  for(let i=0;i<extra.length;i+=8)plan.rounds.push({ids:extra.slice(i,i+8),retry:false});
 }
 const blocks=plan?pathRounds(plan):[],open=blocks.find(b=>!b.done);
 for(const [label,correct] of [['Planaufgabe richtig',true],['Planaufgabe mit Hilfe',false]]){
  action(label,()=>{answer(catalog.get(open.ids[open.answered]),correct);recordPlanAnswer(plan,correct)}).disabled=!open;
 }
 action('Simulation zurücksetzen',()=>{sandbox=freshLab()});
 el('p',sim.memory.size+' Karten · '+due.length+' fällig · '+(plan?blocks.length+' geplante Runden':'kein Tagesplan')+' · erster Abschnitt '+(phaseComplete(first,sim.progress)?'abgeschlossen':'offen'),panel);
 if(plan)table(panel,['Runde','Aufgaben','Bearbeitet'],blocks.map((b,i)=>[i+1,b.ids.join(', '),b.answered+'/'+b.ids.length]));
 if(sim.log.length)table(panel,['Simulationszeit','Karte','Bewertung','Termin vorher','Termin danach'],sim.log);
}
function render(){view.replaceChildren();for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.textContent===tab));if(tab===tabs[0])schedule();else if(tab===tabs[1])lessonView();else if(tab===tabs[2])labView();else refs(tab===tabs[4])}
for(const t of tabs){const b=el('button',t,document.querySelector('nav'));b.onclick=()=>{tab=t;render()}}
render();
async function connect(){
 const [{createClient},{fsrs,Rating,createEmptyCard}]=await Promise.all([import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm'),import('https://cdn.jsdelivr.net/npm/ts-fsrs@5.2.3/dist/index.mjs')]);
 engine={scheduler:fsrs({request_retention:.9,enable_fuzz:false}),Rating,createEmptyCard};const db=createClient(projectUrl,publishableKey);
 async function loadAttempts(uid) {
  const correctCounts = new Map(), counts = new Map(), last = new Map();
  let cursor;
  for (;;) {
   let query = db.from('trainer_attempts').select('token,exercise,correct,practiced_at').eq('owner_id',uid).order('token').limit(500);
   if (cursor) query = query.gt('token',cursor);
   const {data:page,error} = await query;
   if (error) throw error;
   for (const row of page) {
    if (row.correct) correctCounts.set(row.exercise,(correctCounts.get(row.exercise) ?? 0)+1);
    counts.set(row.exercise,(counts.get(row.exercise) ?? 0)+1);
    if (!last.has(row.exercise) || Date.parse(last.get(row.exercise).practiced_at)<Date.parse(row.practiced_at)) last.set(row.exercise,row);
   }
   if (page.length < 500) break;
   cursor = page[page.length-1].token;
  }
  return {correctCounts,counts,last:new Map([...last].map(([id,row])=>[id,(row.correct?'Good':'Again')+' · '+fmt(row.practiced_at)]))};
 }
 let timer;
 async function load(uid,quiet=false){const seq=++version;clearTimeout(timer);if(!quiet){data=undefined;render();}if(!uid){status.textContent='Für persönliche Termine bitte im Trainer anmelden und diese Seite neu laden.';return}if(!quiet)status.textContent='Persönlichen Lernstand laden …';
 try{const [history,results]=await Promise.all([loadAttempts(uid),Promise.all([['trainer_memory','skill,card'],['language_progress','exercise_id,outcome'],['trainer_paths','day,initial_tasks,answers,rounds'],['language_review_cards','exercise_id,due_at']].map(([t,cols])=>{const q=db.from(t).select(cols).eq('owner_id',uid);return t==='trainer_paths'?q.order('day',{ascending:false}).limit(730):q}))]);if(seq!==version)return;for(const r of results)if(r.error)throw r.error;
 const [mem,prog,paths,old]=results.map(r=>r.data);const progress=new Map();for(const r of prog)if(!progress.has(r.exercise_id)||r.outcome==='solved')progress.set(r.exercise_id,r.outcome);
 const todayPlan=await refreshDailyPlan(db,day(Date.now()),course,progress);
 if(seq!==version)return;
 const plans=[todayPlan,...paths.filter(p=>p.day!==todayPlan.day)];
 const nextData={...history,memory:new Map(mem.map(r=>[r.skill,r])),progress,plans,legacy:new Map(old.map(r=>[r.exercise_id,r]))};const changed=!quiet || !data || JSON.stringify([...nextData.memory])!==JSON.stringify([...data.memory]) || JSON.stringify(plans)!==JSON.stringify(data.plans) || JSON.stringify([...nextData.counts])!==JSON.stringify([...data.counts]);
 data=nextData;
 status.textContent='Dein Lernkonto · Stand '+fmt(Date.now())+' Uhr';
 if(changed)render();
 const now=Date.now();
 const future=mem.map(r=>Date.parse(r.card.due)).concat(old.filter(r=>!data.memory.has(r.exercise_id)).map(r=>Date.parse(r.due_at))).filter(t=>t>now);
 timer=setTimeout(()=>load(uid,true),Math.min(60000,...future.map(t=>t-now+80)))}catch{if(seq===version){status.textContent='Lernstand konnte nicht geladen werden. Bitte neu laden.'}}}
 db.auth.onAuthStateChange((event,session)=>{if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))setTimeout(()=>load(session?.user.id),0)})
}
connect().catch(()=>{status.textContent='Persönliche Daten derzeit nicht erreichbar. Der Kurskatalog ist verfügbar.'});
