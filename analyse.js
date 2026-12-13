import * as C from './course.js?v=aufgabenmix';
import {recordPlanAnswer,buildCourse,skillId,pathRounds,dailyItems,phaseComplete} from './practice.js?v=fsrs-only';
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
const tabs=['Tagesplan','Kurs','Testlabor','Vokabeln','Grammatik','Kartenstatistik'];
let metric='Lernzustand',scope='Lernpfad',search='',answerCount='',picked=null,planDay='';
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
     ['ID',e.id],['Aufgabenstellung',prompt],['Ziel / Varianten',answers.join(' · ')],
     ['Audio / Clip-IDs',(e.turns??(e.scene?[e.scene.clip,e.pair.clip??e.pair.id]:e.mode==='match'?[]:[e.pair.clip??e.pair.id])).join(' → ')||'–'],
     ['Vokabeln',vocab(e)],['Grammatik',(e.pair.rules??[]).map(k=>C.rules[k].title).join(' · ')||'–'],
     ...(e.choices?[['Auswahl',e.choices.join(' · ')]]:[]),...(e.tokens?[['Bausteine',e.tokens.join(' · ')]]:[])
    ]);
   }
  }
 }
}
function refs(grammar){const b=box(grammar?'Grammatikregeln':'Vokabelverzeichnis');for(const [id,value] of Object.entries(grammar?C.rules:C.words)){const entries=active.filter(e=>(grammar?e.pair.rules??[]:e.pair.words).includes(id));const d=details(b,grammar?value.title:value.join(' · '));if(grammar){el('p',value.text,d);el('p',value.example,d)}table(d,['Station','Aufgabentyp','Inhalt'],entries.map(e=>[C.lessons.find(l=>l.id===e.pair.lesson)?.title,type(e),e.prompt??e.pair.lb]))}}
function schedule(){
 if(!data)return
 const {memory,progress,plans}=data, now=Date.now();
 const due=dailyItems(active.filter(e=>pathIds.has(e.id)),progress,null,memory,now);
 const today=plans.find(p=>p.day===day(now));
 const positions=new Map();

 for(const [i,part] of (today?pathRounds(today):[]).entries()){
  for(const [j,id] of part.ids.entries()){
   const key=catalog.has(id)?skillId(catalog.get(id)):id;
   if(!positions.has(key))positions.set(key,[]);
   const result=today.answers[part.offset+j];

   positions.get(key).push({open:result===undefined,label:'R'+(i+1)+' / '+(j+1)+' · '+(result===undefined?'offen':result?'richtig':'Fehler / Hilfe')});
  }
 }
 const diff=due.filter(e=>!positions.get(skillId(e))?.some(slot=>slot.open));
 if(tab===tabs[0]){
 const dueIds=new Set(due.map(e=>skillId(e)));
 const extra=[];
 for(const [id,slots] of positions){
  const open=slots.filter(s=>s.open);
  if(open.length>(dueIds.has(id)?1:0))extra.push([name(id),open.map(s=>s.label).join(', '),dueIds.has(id)?'Doppelt eingeplant':'Nicht fällig']);
 }
 const b=box('Heute'),stats=el('div',null,b);stats.className='stats';
 const done=today?.answers.length??0;
 const total=done+due.length;
 const percent=total?Math.round(done/total*100):0;
 for(const [v,k] of [[done,'Bearbeitet'],[due.length,'Fällig'],[percent+' %','Fortschritt']]){const n=el('div',null,stats);el('strong',v,n);el('span',k,n)}
 const bar=el('progress',null,b);bar.max=total||1;bar.value=done;bar.setAttribute('aria-label','Bearbeitete Aufgaben');
 if(diff.length){const why=details(b,diff.length+' fällig, noch nicht eingeplant');why.className='warning';
 for(const e of diff){
  const key=skillId(e), row=details(why,key+' · '+name(e.id)),card=memory.get(key)?.card;
  table(row,['Gespeicherter Plan','Letzte Bewertung am','FSRS-Termin','Planungsstatus'],[[
   positions.get(key)?.map(s=>s.label).join(' / ')??'Keine Position',fmt(card?.last_review),fmt(card?.due),
   positions.has(key)?'Bereits bearbeitet und aktuell fällig':today?'Im heutigen Plan nicht enthalten':'Kein Tagesplan'
  ]]);
 }
 }
 if(extra.length){const warning=details(b,'Abweichung · Überzählige Planpositionen');warning.className='warning';table(warning,['Aufgabe','Position','Grund'],extra)}
 const candidates=details(b,'Fällige Aufgaben · '+due.length);if(due.length)table(candidates,['Aufgabe','Karte'],due.map(e=>[name(e.id),skillId(e)]),due.map(e=>e.id));else el('p','Keine Aufgabe fällig.',candidates);
 const p=box('Runden'); if(!plans.length)el('p','Noch kein Tagesplan gespeichert.',p);
 const select=el('select',null,p);select.setAttribute('aria-label','Tag auswählen');for(const plan of plans)el('option',plan.day,select).value=plan.day;
 const rounds=el('div',null,p);function drawPlan(){rounds.replaceChildren();const plan=plans.find(x=>x.day===select.value);if(!plan)return;const blocks=pathRounds(plan);if(!blocks.length)el('p','Keine Runden an diesem Tag.',rounds);blocks.forEach((part,i)=>{const d=details(rounds,'Runde '+(i+1)+(part.retry?' · zweiter Versuch':'')+' · '+part.answered+'/'+part.ids.length);table(d,['Aufgabe','Ergebnis'],part.ids.map((id,j)=>[name(id),['Fehler / Hilfe','Richtig'][Number(plan.answers[part.offset+j])]??'Offen']),part.ids)})} if(plans.some(x=>x.day===planDay))select.value=planDay;select.onchange=()=>{planDay=select.value;drawPlan()};drawPlan();

 return;
 }
 const entries = [...new Set([...active.map(e => e.id), ...memory.keys(), ...data.counts.keys()])].map(id => ({
  id, correct: data.correctCounts.get(id) ?? 0, card: memory.get(id)?.card, count: data.counts.get(id) ?? 0
 }));
 const charts = box('Kartenstatistik');
 function picker(values,current,title,change){const field=el('select',null,charts);field.setAttribute('aria-label',title);for(const v of values)el('option',v,field);field.value=current;field.onchange=()=>{picked=null;answerCount='';search='';change(field.value);render()}}
 picker(['Lernpfad','Archiv','Alle Karten'],scope,'Kartenbestand',v=>scope=v);
 picker(['Lernzustand','Antwortbilanz','Antwortanzahl','FSRS-Termine'],metric,'Diagramm',v=>metric=v);
 const pool=entries.filter(x=>scope==='Alle Karten'||pathIds.has(x.id)===(scope==='Lernpfad'));
 if(!pool.length)el('p','Keine Karten vorhanden.',charts);
 function chart(title, groups, exact = false) {
  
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
 if(metric==='Antwortbilanz' && pool.length){
 const pathEntries=pool;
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
 }else if(metric==='Antwortanzahl'){
 chart(metric,group(pool,x=>x.count,(a,b)=>a-b).map(g=>({...g,label:g.label+'×'})),true);
 }else if(metric==='Lernzustand')chart(metric,group(pool,x=>x.card?stages[x.card.state]:'Ohne FSRS-Stand',(a,b)=>a.localeCompare(b,'de')));
 else if(metric==='FSRS-Termine'){
 const dates=group(pool.filter(x=>x.card?.due),x=>Date.parse(x.card.due)<=now?'Fällig':day(x.card.due),(a,b)=>a===b?0:a==='Fällig'?-1:b==='Fällig'?1:a.localeCompare(b));
 if(dates.length)chart(metric,dates);else if(pool.length)el('p','Keine FSRS-Termine gespeichert.',charts);
 el('small','Berlin · Nur gespeicherte FSRS-Termine',charts);
 }
 const cards = box('Karten im Detail');
 const heading = cards.querySelector('h2');
 heading.tabIndex = -1;
 const query=el('input',null,cards);query.type='search';query.placeholder='Aufgabe oder ID suchen';query.setAttribute('aria-label',query.placeholder);query.value=search;query.oninput=drawCards;
 const label=el('label','Antworten exakt ',cards);
 const filter = el('input',null,label);
 filter.type = 'number'; filter.min = '0'; filter.step = '1'; filter.placeholder = 'Alle';
 filter.value=answerCount;
 if(scope!=='Lernpfad')el('small','Rot markierte Aufgaben gehören zum früheren Kurs.',cards).className = 'archive-legend';
 const reset = el('button','Filter zurücksetzen',cards);
 const result = el('p',null,cards);
 result.setAttribute('role','status');
 const list = el('div',null,cards);
 let selected = picked;
 function drawCards() {
  list.replaceChildren();
  const valid = filter.validity.valid;
  search=query.value;answerCount=filter.value;picked=selected;
  const matches = (selected?.items ?? pool).filter(x => valid && (name(x.id)+' '+x.id).toLowerCase().includes(search.trim().toLowerCase()) && (filter.value === '' || x.count === filter.valueAsNumber));
  result.textContent = valid ? (selected ? selected.label+' · ' : '') + matches.length+' Karten' : 'Bitte eine ganze Zahl ab 0 eingeben.';
  reset.hidden = !search && !selected && !filter.value && valid;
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
 reset.onclick = () => { selected = null; query.value=''; filter.value = ''; drawCards(); filter.focus(); };
 drawCards();

}
let sandbox;
function freshLab(){
 return {time:Date.now(),progress:new Map(data.progress),memory:structuredClone(data.memory),plans:new Map(structuredClone(data.plans).map(p=>[p.day,p])),log:[],selected:null};
}
function labView(){
 sandbox??=freshLab();
 const sim=sandbox, panel=box('Testlabor · Simulation');
 const date=new Date(sim.time),key=day(date);
 const pool=active.filter(e=>pathIds.has(e.id));
 const due=dailyItems(pool,sim.progress,null,sim.memory,sim.time);
 const plan=sim.plans.get(key)??{day:key,answers:[],rounds:[]};
 sim.plans.set(key,plan);
 const previous=pathRounds(plan).flatMap(r=>r.ids);
 const done=plan.answers.length;
 const waiting=new Set(due.map(e=>e.id));
 const queue=previous.slice(done).filter(id=>waiting.delete(id)).concat([...waiting]);
 const ids=previous.slice(0,done).concat(queue);
 function pack(){
  plan.rounds=[];
  for(let i=0;i<ids.length;i+=8)plan.rounds.push({ids:ids.slice(i,i+8),retry:false});
 }
 pack();
 el('p',fmt(date)+' Uhr · '+done+' bearbeitet · '+due.length+' fällig',panel);
 const select=el('select',null,panel);select.setAttribute('aria-label','Aufgabe simulieren');select.style.width='100%';
 for(const [label,items] of [['Jetzt fällig',queue.map(id=>catalog.get(id))],['Weitere Aufgaben',pool.filter(e=>!queue.includes(e.id))]]){
  if(!items.length)continue;
  const group=el('optgroup',null,select);group.label=label;
  for(const e of items)el('option',name(e.id)+' · '+e.id,group).value=e.id;
 }
 sim.selected??=queue[0]??pool[0].id;
 select.value=sim.selected;select.onchange=()=>{sim.selected=select.value};
 const actions=el('div',null,panel);actions.className='actions';
 function action(label,fn,parent=actions){const b=el('button',label,parent);b.onclick=()=>{fn();render()};return b}
 function answer(correct,id=sim.selected){
  const prior=sim.memory.get(id);
  const c=engine.scheduler.next(prior?.card??engine.createEmptyCard(date),date,correct?engine.Rating.Good:engine.Rating.Again).card;
  sim.memory.set(id,{card:c,revision:(prior?.revision??0)+1});
  if(correct||!sim.progress.has(id))sim.progress.set(id,correct?'solved':'revealed');
  const index=ids.indexOf(id,plan.answers.length);
  if(index>=plan.answers.length){
   ids.splice(index,1);ids.splice(plan.answers.length,0,id);pack();recordPlanAnswer(plan,correct);sim.selected=null;
  }
  sim.log.unshift([fmt(date),id,correct?'Good':'Again',fmt(prior?.card.due),fmt(c.due)]);
 }
 action('Richtig',()=>answer(true)).style.cssText='background:#075e50;color:white';
 action('Fehler / Hilfe',()=>answer(false));
 el('small','Lokale Simulation · Nur fällige Aufgaben zählen zum Tagesfortschritt.',panel);
 const tools=details(panel,'Simulationsoptionen');
 const extra=el('div',null,tools);extra.className='actions';
 action('+3 Tage',()=>{sim.time+=3*86400000;sim.selected=null},extra);
 const first=course[0].phases[0];
 action('Ersten Abschnitt lösen',()=>{for(const e of first.items)answer(true,e.id);sim.progress.set(first.marker,'solved')},extra);
 action('Kursupdate testen',()=>{
  const updated={...first,items:[...first.items,{...first.items[0],id:'match-testlabor:de'}]};
  const state=p=>phaseComplete(p,sim.progress)?'abgeschlossen':'offen';
  sim.updateResult='Erster Abschnitt vor dem Update · '+state(first)+' · Danach · '+state(updated);
 },extra);
 if(sim.updateResult)el('p',sim.updateResult,panel);
 action('Simulation zurücksetzen',()=>{sandbox=freshLab()},extra);
 if(sim.log.length)table(panel,['Zeit','Karte','Bewertung','Termin vorher','Termin danach'],sim.log);
 if(ids.length){const rounds=details(panel,'Runden · '+plan.rounds.length);table(rounds,['Runde','Aufgaben','Bearbeitet'],pathRounds(plan).map((b,i)=>[i+1,b.ids.join(', '),b.answered+'/'+b.ids.length]))}
}
const nav=document.querySelector('nav');
const accountBar=el('div',null,nav);accountBar.className='accountBar';
const accountLabel=el('label','Lernkonto',accountBar);accountLabel.htmlFor='account';
const account=el('select',null,accountBar);account.id='account';account.disabled=true;
const personal=el('div',null,nav);personal.className='personal';
const shared=el('div',null,nav);shared.className='shared';
el('span','Kursinhalte',shared);
function render(){
 view.replaceChildren();
 const personalView=[tabs[0],tabs[5],tabs[2]].includes(tab);
 status.hidden=!personalView;
 for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.textContent===tab));
 if(personalView&&!data)return;
 if(tab===tabs[0]||tab===tabs[5])schedule();else if(tab===tabs[1])lessonView();else if(tab===tabs[2])labView();else refs(tab===tabs[4]);
}
for(const [parent,items] of [[personal,[tabs[0],tabs[5],tabs[2]]],[shared,[tabs[1],tabs[3],tabs[4]]]]){
 for(const t of items){const b=el('button',t,parent);b.onclick=()=>{tab=t;render()}}
}
const style=el('style',null,document.head);
style.textContent=`
body{background:#f4f7f6;font-size:15px;color:#18342f;--line:#dce5e1;font-variant-numeric:tabular-nums}
main,header{max-width:1000px;padding-block:16px}header{font-size:14px;color:#48645c}header a{text-decoration:none}h1{font-size:clamp(26px,4vw,36px);margin:0 0 22px}h2{font-size:20px;margin:0 0 14px}h3{font-size:16px}
nav{gap:4px;border-bottom:1px solid var(--line);padding-bottom:10px}nav button{background:transparent;border:0;color:#435e56;font-weight:600;padding:10px 13px}nav button[aria-pressed=true]{background:#075e50}button:hover,summary:hover{background:#e8f4ef}#status{font-size:13px;color:#536961;margin:12px 0}.panel{margin:12px 0;padding:clamp(16px,3vw,26px)}.stats{display:grid;grid-template-columns:repeat(3,1fr);margin:10px 0}.stats div,.stats div:last-child{border:0;min-width:0;padding:0;color:#506961;font-size:13px}.stats strong{font:650 30px/1.3 system-ui;color:#075e50}progress{width:100%;height:10px;accent-color:#087961;margin-bottom:12px}details{margin:0;padding:0;border-color:#e7eeeb}summary{font-size:14px;font-weight:560;padding:13px 4px;overflow-wrap:anywhere}summary::marker{color:#68887f}.warning{color:#a44919}select,input[type=search]{margin:0 10px 12px 0}input[type=search]{width:min(310px,100%)}.bucket{border-color:transparent;background:#f6faf8}.bucket:first-child i{background:var(--green)}.bucket span{color:#405e56;overflow-wrap:anywhere}.answer-levels{margin:auto}.answer-levels caption{font-size:13px;margin:6px 0}.scroll{margin-bottom:10px}.panel p{font-size:14px}h2:focus{outline:none}
@media(max-width:600px){nav{display:grid;grid-template-columns:repeat(3,1fr)}nav button{padding:10px 2px;font-size:14px}main{padding-top:6px}.panel select{max-width:100%;font-size:16px}input{font-size:16px}.stats span{font-size:12px}.bucket{min-width:72px}header{padding-top:20px}}
nav{display:grid;grid-template-columns:1fr auto;gap:0;border:0;padding:0;align-items:center}
.accountBar,.personal,.shared{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.accountBar,.personal{background:white;border:1px solid var(--line);grid-column:1;padding:12px 16px;min-width:0}
.accountBar{border-radius:14px 14px 0 0;border-bottom:0;padding-bottom:4px}.personal{border-radius:0 0 14px 14px;border-top:0}
.accountBar label,.shared span{font-size:12px;letter-spacing:.07em;color:#526c64;font-weight:650;text-transform:uppercase}
.accountBar select{margin:0;min-width:0;max-width:100%;font-weight:600;background:#eff7f3;border:0;color:#095944}
.shared{grid-column:2;grid-row:1/3;padding-left:28px}.shared span{width:100%;padding:0 12px}.shared button[aria-pressed=true]{background:#354b65}
@media(max-width:850px){nav{grid-template-columns:1fr}.shared{grid-column:1;grid-row:auto;padding:12px 0 4px;border-bottom:1px solid var(--line)}.shared span{width:auto;padding:0 6px}.personal,.accountBar{padding-inline:10px}.personal button,.shared button{flex:1;padding:10px 4px}.shared span{font-size:10px}}
@media(max-width:450px){.shared span{width:100%}.accountBar select{flex:1}}
`;
render();
async function connect(){
 const [{createClient},{fsrs,Rating,createEmptyCard}]=await Promise.all([import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm'),import('https://cdn.jsdelivr.net/npm/ts-fsrs@5.2.3/dist/index.mjs')]);
 engine={scheduler:fsrs({request_retention:.9,enable_fuzz:false}),Rating,createEmptyCard};const db=createClient(projectUrl,publishableKey);
 let timer,viewer;
 function clearAccount(){
  clearTimeout(timer);version++;data=undefined;sandbox=undefined;picked=null;answerCount=search=planDay='';scope='Lernpfad';render();
 }
 async function read(target){
  const response=await db.rpc('trainer_console_read',{target});
  if(response.error)throw response.error;
  return response.data;
 }
 async function load(quiet=false){
  clearTimeout(timer);
  if(!quiet){clearAccount();status.textContent='Lernstand laden …'}
  const seq=++version,uid=account.value;
  try{
   const snapshot=await read(uid);
   if(seq!==version||uid!==account.value)return;
   const progress=new Map(),counts=new Map(),correctCounts=new Map(),last=new Map();
   for(const [id,value] of snapshot.progress)if(!progress.has(id)||value==='solved')progress.set(id,value);
   for(const r of snapshot.stats){counts.set(r.exercise,r.total);correctCounts.set(r.exercise,r.good);last.set(r.exercise,(r.last_good?'Good':'Again')+' · '+fmt(r.latest))}
   const memory=new Map(snapshot.memory.map(r=>[r.skill,r]));
   const now=Date.now(),due=snapshot.memory.map(r=>Date.parse(r.card.due));
   const signature=JSON.stringify([snapshot,day(now),due.filter(t=>t<=now).length]);
   const changed=data?.signature!==signature;
   data={progress,counts,correctCounts,last,memory,plans:snapshot.plans,signature};
   status.textContent='Stand '+fmt(now)+' Uhr';
   if(changed){picked=null;if(!quiet||tab===tabs[0]||tab===tabs[5])render()}
   timer=setTimeout(()=>load(true),Math.min(60000,...due.filter(t=>t>now).map(t=>t-now+100)));
  }catch(error){if(seq===version){clearAccount();status.textContent='Lernstand nicht verfügbar. Bitte neu laden.'}}
 }
 account.onchange=()=>{if(![tabs[0],tabs[2],tabs[5]].includes(tab))tab=tabs[0];load()};
 async function start(uid){
  if(uid&&viewer===uid&&account.options.length)return;
  viewer=uid;clearAccount();account.replaceChildren();account.disabled=true;
  if(!uid){status.textContent='Für Kontodaten im Trainer als Entwickler anmelden.';return}
  const seq=version;
  try{
   const users=await read(null);if(seq!==version)return;
   for(const u of users)el('option',u.label,account).value=u.id;
   if(!users.length){status.textContent='Keine Lernkonten vorhanden.';return}
   account.value=users.some(u=>u.id===uid)?uid:users[0].id;
   account.disabled=false;await load();
  }catch(error){if(seq===version)status.textContent=error.code==='42501'?'Kontodaten sind nur für das Entwicklerkonto sichtbar.':'Konten konnten nicht geladen werden.'}
 }
 db.auth.onAuthStateChange((event,session)=>{if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))setTimeout(()=>start(session?.user.id),0)})
}
connect().catch(()=>{status.textContent='Lernkonten derzeit nicht erreichbar.'});
