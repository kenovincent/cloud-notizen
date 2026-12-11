import * as C from './course.js?v=aufgabenmix';
import {buildCourse,skillId,pathRounds,dailyItems,phaseComplete} from './practice.js?v=lernfolge';
import {projectUrl,publishableKey} from './trainer-config.js';

const course=buildCourse(C.lessons,C.exercises,C.listeningExercises,C.dialogueExercises,C.speakingExercises,C.activities);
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
function table(parent,heads,rows){const wrap=el('div',null,parent);wrap.className='scroll';const t=el('table',null,wrap),h=el('tr',null,el('thead',null,t));heads.forEach(s=>el('th',s,h));const b=el('tbody',null,t);for(const row of rows){const r=el('tr',null,b);row.forEach(s=>el('td',s,r))}}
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
function mechanics(){const b=box('So entsteht eine Tagesrunde');const ol=el('ol',null,b);for(const s of ['Jede Antwort aktualisiert eine FSRS-Karte. Lesen und Hörverstehen können eine Karte teilen, ebenso Formulieren und Mini-Dialog. Nachsprechen, Zuordnen, Satzbau und Hördialog haben eigene Karten.','Direkt richtig ohne Hilfe → Good. Fehler im ersten Versuch oder Hilfe → Again. Der Trainer nutzt ts-fsrs 5.2.3 mit 90 % Ziel-Behalten und ohne Zufallsstreuung.','FSRS berechnet aus dem letzten Lernstand, der verstrichenen Zeit und der Bewertung den nächsten Termin. Stabilität beschreibt die Haltbarkeit der Erinnerung, Schwierigkeit die geschätzte Lernschwierigkeit.','Beim ersten Öffnen pro Berliner Kalendertag nimmt der Trainer bereits gesehene, jetzt fällige Karten in den Tagesplan auf. Bei geteilten Karten wechselt die Aufgabe anhand der Speicherrevision. Für ältere Lernstände wird ein vorhandener früherer Termin verwendet.','Der gespeicherte Plan enthält Runden mit höchstens acht Aufgaben. Fehler aus den ersten Runden bilden einen zweiten Durchgang. Später am Tag fällige Karten kommen beim nächsten Tagesplan zum Zug.'])el('li',s,ol)}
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
 el('small','Gespeicherte nächste Termine · Zeitzone Berlin',b);
 const rows=[...memory].sort((a,b)=>Date.parse(a[1].card.due)-Date.parse(b[1].card.due));
 const counts=new Map();for(const [,r] of rows){const key=Date.parse(r.card.due)<=now?'Fällig':day(r.card.due);counts.set(key,(counts.get(key)??0)+1)}
 const bars=el('div',null,b);bars.className='bars';const max=Math.max(1,...counts.values());for(const [k,v] of counts){const col=el('div',null,bars);col.className='bucket';el('b',v,col);el('i',null,col).style.height=(v/max*75)+'px';el('span',k==='Fällig'?k:k.slice(8)+'.'+k.slice(5,7)+'.',col);col.title=k}
 const candidates=details(b,'Jetzt fällige Aufgaben ('+due.length+')');table(candidates,['Aufgabe','Karte'],due.map(e=>[name(e.id),skillId(e)]));
 const p=box('Gespeicherte Tagespläne'); if(!plans.length)el('p','Noch kein Tagesplan gespeichert.',p);
 const select=el('select',null,p);select.setAttribute('aria-label','Tag auswählen');for(const plan of plans)el('option',plan.day,select).value=plan.day;
 const rounds=el('div',null,p);function drawPlan(){rounds.replaceChildren();const plan=plans.find(x=>x.day===select.value);if(!plan)return;const blocks=pathRounds(plan);if(!blocks.length)el('p','Beim Anlegen dieses Plans war keine Aufgabe fällig.',rounds);blocks.forEach((part,i)=>{const d=details(rounds,'Runde '+(i+1)+(part.retry?' · zweiter Versuch':'')+' · '+part.answered+'/'+part.ids.length);table(d,['Aufgabe','Ergebnis'],part.ids.map((id,j)=>[name(id),['Fehler / Hilfe','Richtig'][Number(plan.answers[part.offset+j])]??'Offen']))})} select.onchange=drawPlan;drawPlan();
 const cards=box('Karten im Detail');el('p','Wähle eine Karte für eine Vorschau. Beide Termine gelten für eine gedachte Antwort zum jetzigen Zeitpunkt.',cards);
 const picker=el('select',null,cards);picker.setAttribute('aria-label','FSRS-Karte');for(const [id] of rows)el('option',id,picker).value=id;const out=el('div',null,cards);
 function project(){out.replaceChildren();const row=memory.get(picker.value);if(!row)return;const c=row.card;
 el('p','Planposition heute · '+(positions.get(picker.value)?.map(slot=>slot.label).join(' / ')??'Keine'),out);
 el('p','Letzte gespeicherte Bewertung · '+(data.last.get(picker.value)??'Kein Versuch im geladenen Verlauf'),out);el('p',(bySkill.get(picker.value)??[]).map(e=>name(e.id)).join(' / '),out);table(out,['Zustand','Letzte Antwort','Fällig','Intervall (Tage)','Stabilität','Schwierigkeit','Antworten','Rückfälle'],[[stages[c.state],fmt(c.last_review),fmt(c.due),c.scheduled_days,num(c.stability),num(c.difficulty),c.reps,c.lapses]]);const t=new Date();table(out,['Bei einer Antwort jetzt','Nächster Termin'],[['Fehler / Hilfe',engine.Rating.Again],['Direkt richtig',engine.Rating.Good]].map(([label,r])=>[label,fmt(engine.scheduler.next(c,t,r).card.due)]))}
 picker.onchange=project;project();
 const all=details(cards,'Alle Karten nach Fälligkeit');table(all,['Karte','Aufgabe(n)','Fällig am'],rows.map(([id,r])=>[id,(bySkill.get(id)??[]).map(e=>name(e.id)).join(' / '),fmt(r.card.due)]));mechanics()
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
 const blocks=plan?pathRounds(plan):[],open=blocks.find(b=>!b.done);
 for(const [label,correct] of [['Planaufgabe richtig',true],['Planaufgabe mit Hilfe',false]]){
  action(label,()=>{answer(catalog.get(open.ids[open.answered]),correct);plan.answers.push(correct)}).disabled=!open;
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
 async function load(uid){const seq=++version;data=undefined;render();if(!uid){status.textContent='Für persönliche Termine bitte im Trainer anmelden und diese Seite neu laden.';return}status.textContent='Persönlichen Lernstand laden …';
 try{const results=await Promise.all([['trainer_memory','skill,card'],['language_progress','exercise_id,outcome'],['trainer_paths','day,initial_tasks,answers'],['language_review_cards','exercise_id,due_at'],['trainer_attempts','exercise,correct,practiced_at']].map(([t,cols])=>{const q=db.from(t).select(cols).eq('owner_id',uid);if(t==='trainer_attempts')return q.order('practiced_at',{ascending:false}).limit(1000);return t==='trainer_paths'?q.order('day',{ascending:false}).limit(730):q}));if(seq!==version)return;for(const r of results)if(r.error)throw r.error;
 const [mem,prog,paths,old,attempts]=results.map(r=>r.data);const progress=new Map();for(const r of prog)if(!progress.has(r.exercise_id)||r.outcome==='solved')progress.set(r.exercise_id,r.outcome);const last=new Map();
 for(const a of attempts){const e=catalog.get(a.exercise);if(e&&!last.has(skillId(e)))last.set(skillId(e),(a.correct?'Good':'Again')+' · '+fmt(a.practiced_at))}
 data={last,memory:new Map(mem.map(r=>[r.skill,r])),progress,plans:paths,legacy:new Map(old.map(r=>[r.exercise_id,r]))};status.textContent='Dein Lernkonto · Stand '+fmt(Date.now())+' Uhr';render()}catch{if(seq===version){status.textContent='Lernstand konnte nicht geladen werden. Bitte neu laden.'}}}
 db.auth.onAuthStateChange((event,session)=>{if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))setTimeout(()=>load(session?.user.id),0)})
}
connect().catch(()=>{status.textContent='Persönliche Daten derzeit nicht erreichbar. Der Kurskatalog ist verfügbar.'});
