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
const tabs=['Wiederholung','Lektionen','Vokabeln','Grammatik'];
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
function lessonView(){for(const l of course){const b=box(l.title);for(const p of l.phases){const d=details(b,p.label+' · '+p.items.length+' Aufgaben'+(data&&phaseComplete(p,data.progress)?' · abgeschlossen':''));table(d,['Nr.','Typ','Aufgabe','Ziel / Lösung','Karte'],p.items.map((e,i)=>[i+1,type(e),e.prompt??e.scene?.cue??(e.mode==='speak'?e.pair.lb:e.pair[e.target==='lb'?'de':'lb']),e.solution??e.pair[e.target],skillId(e)]))}}}
function refs(grammar){const b=box(grammar?'Grammatikregeln':'Vokabelverzeichnis');for(const [id,value] of Object.entries(grammar?C.rules:C.words)){const entries=active.filter(e=>(grammar?e.pair.rules??[]:e.pair.words).includes(id));const used=data&&entries.some(e=>grammar?data.progress.get(e.id)==='solved':data.progress.has(e.id));const d=details(b,(grammar?value.title:value.join(' · '))+(data?(used?' · geübt':' · offen'):''));if(grammar){el('p',value.text,d);el('p',value.example,d)}table(d,['Station','Aufgabentyp','Inhalt'],entries.map(e=>[C.lessons.find(l=>l.id===e.pair.lesson)?.title,type(e),e.prompt??e.pair.lb]))}}
function mechanics(){const b=box('So entsteht eine Tagesrunde');const ol=el('ol',null,b);for(const s of ['Jede Antwort aktualisiert eine FSRS-Karte. Lesen und Hörverstehen können eine Karte teilen, ebenso Formulieren und Mini-Dialog. Nachsprechen, Zuordnen, Satzbau und Hördialog haben eigene Karten.','Direkt richtig ohne Hilfe → Good. Fehler im ersten Versuch oder Hilfe → Again. Der Trainer nutzt ts-fsrs 5.2.3 mit 90 % Ziel-Behalten und ohne Zufallsstreuung.','FSRS berechnet aus dem letzten Lernstand, der verstrichenen Zeit und der Bewertung den nächsten Termin. Stabilität beschreibt die Haltbarkeit der Erinnerung, Schwierigkeit die geschätzte Lernschwierigkeit.','Beim ersten Öffnen pro Berliner Kalendertag nimmt der Trainer bereits gesehene, jetzt fällige Karten in den Tagesplan auf. Bei geteilten Karten wechselt die Aufgabe anhand der Speicherrevision. Für ältere Lernstände wird ein vorhandener früherer Termin verwendet.','Der gespeicherte Plan enthält Runden mit höchstens acht Aufgaben. Fehler aus den ersten Runden bilden einen zweiten Durchgang. Später am Tag fällige Karten kommen beim nächsten Tagesplan zum Zug.'])el('li',s,ol)}
function schedule(){
 if(!data){mechanics();return}
 const {memory,progress,plans,legacy}=data, now=Date.now();
 const due=dailyItems(active,progress,legacy,memory,now);
 const b=box('Fälligkeiten'),stats=el('div',null,b);stats.className='stats';
 for(const [v,k] of [[memory.size,'FSRS-Karten'],[due.length,'jetzt fällige Aufgaben']]){const n=el('div',null,stats);el('strong',v,n);el('span',k,n)}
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
 function project(){out.replaceChildren();const row=memory.get(picker.value);if(!row)return;const c=row.card;el('p',(bySkill.get(picker.value)??[]).map(e=>name(e.id)).join(' / '),out);table(out,['Zustand','Letzte Antwort','Fällig','Intervall (Tage)','Stabilität','Schwierigkeit','Antworten','Rückfälle'],[[stages[c.state],fmt(c.last_review),fmt(c.due),c.scheduled_days,num(c.stability),num(c.difficulty),c.reps,c.lapses]]);const t=new Date();table(out,['Bei einer Antwort jetzt','Nächster Termin'],[['Fehler / Hilfe',engine.Rating.Again],['Direkt richtig',engine.Rating.Good]].map(([label,r])=>[label,fmt(engine.scheduler.next(c,t,r).card.due)]))}
 picker.onchange=project;project();
 const all=details(cards,'Alle Karten nach Fälligkeit');table(all,['Karte','Aufgabe(n)','Fällig am'],rows.map(([id,r])=>[id,(bySkill.get(id)??[]).map(e=>name(e.id)).join(' / '),fmt(r.card.due)]));mechanics()
}
function render(){view.replaceChildren();for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.textContent===tab));if(tab===tabs[0])schedule();else if(tab===tabs[1])lessonView();else refs(tab===tabs[3])}
for(const t of tabs){const b=el('button',t,document.querySelector('nav'));b.onclick=()=>{tab=t;render()}}
render();
async function connect(){
 const [{createClient},{fsrs,Rating}]=await Promise.all([import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm'),import('https://cdn.jsdelivr.net/npm/ts-fsrs@5.2.3/dist/index.mjs')]);
 engine={scheduler:fsrs({request_retention:.9,enable_fuzz:false}),Rating};const db=createClient(projectUrl,publishableKey);
 async function load(uid){const seq=++version;data=undefined;render();if(!uid){status.textContent='Für persönliche Termine bitte im Trainer anmelden und diese Seite neu laden.';return}status.textContent='Persönlichen Lernstand laden …';
 try{const results=await Promise.all([['trainer_memory','skill,card'],['language_progress','exercise_id,outcome'],['trainer_paths','day,initial_tasks,answers'],['language_review_cards','exercise_id,due_at']].map(([t,cols])=>{const q=db.from(t).select(cols).eq('owner_id',uid);return t==='trainer_paths'?q.order('day',{ascending:false}).limit(730):q}));if(seq!==version)return;for(const r of results)if(r.error)throw r.error;
 const [mem,prog,paths,old]=results.map(r=>r.data);const progress=new Map();for(const r of prog)if(!progress.has(r.exercise_id)||r.outcome==='solved')progress.set(r.exercise_id,r.outcome);data={memory:new Map(mem.map(r=>[r.skill,r])),progress,plans:paths,legacy:new Map(old.map(r=>[r.exercise_id,r]))};status.textContent='Dein Lernkonto · Stand '+fmt(Date.now())+' Uhr';render()}catch{if(seq===version){status.textContent='Lernstand konnte nicht geladen werden. Bitte neu laden.'}}}
 db.auth.onAuthStateChange((event,session)=>{if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))setTimeout(()=>load(session?.user.id),0)})
}
connect().catch(()=>{status.textContent='Persönliche Daten derzeit nicht erreichbar. Der Kurskatalog ist verfügbar.'});
