import * as C from './course.js?v=cms1';
import {recordPlanAnswer,buildCourse,skillId,pathRounds,dailyItems,phaseComplete} from './practice.js?v=fsrs-only';
import {projectUrl,publishableKey} from './trainer-config.js';

const course=C.path;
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
 if(tab==='Studio'||(personalView&&!data))return;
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
 engine={scheduler:fsrs({request_retention:.9,enable_fuzz:false}),Rating,createEmptyCard};const db=createClient(projectUrl,publishableKey);const studioSession=installStudio(db);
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
   if(changed){picked=null;if(tab!=='Studio'&&(!quiet||tab===tabs[0]||tab===tabs[5]))render()}
   timer=setTimeout(()=>load(true),Math.min(60000,...due.filter(t=>t>now).map(t=>t-now+100)));
  }catch(error){if(seq===version){clearAccount();status.textContent='Lernstand nicht verfügbar. Bitte neu laden.'}}
 }
 account.onchange=()=>{if(tab==='Studio'){account.value=viewer;return;}if(![tabs[0],tabs[2],tabs[5]].includes(tab))tab=tabs[0];load()};
 async function start(uid){
  if(uid&&viewer===uid&&account.options.length)return;
  viewer=uid;studioSession(uid);clearAccount();account.replaceChildren();account.disabled=true;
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

import {createPronunciation} from './pronunciation.js?v=cms1';
import {mountActivity} from './activity-controls.js?v=wortpaare';
function installStudio(client){
 const entry=el('button','Inhalte bearbeiten',shared);entry.className='studioEntry';entry.hidden=true;
 const css=el('style',null,document.head);css.textContent=`
 .demo .pair-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.demo .pair-grid>div{display:grid;gap:6px}.demo .tile-line{min-height:54px;border-bottom:2px solid #175849;margin:10px 0}.demo button{margin:3px}.demo [data-pair='2']{background:#ffdf92}.demo [data-pair='3']{background:#e2d4f8}.pair-number{padding-left:5px}.studioEntry,.studio .primary{background:#075e50;color:white;border:0}.studioEntry{margin-left:5px}.studio h2{margin-bottom:6px}.studio .line{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:8px 0}.studio .line>*{margin:0}.studio .row{display:flex;gap:6px;align-items:center;border-top:1px solid #e3ebe5;padding:8px 0}.studio .row>button:first-child{flex:1;min-width:0;overflow-wrap:anywhere;text-align:left;border:0;font-weight:600}.studio small{display:block}.studio .bad{color:#a53624}.studio .tags{display:flex;flex-wrap:wrap;gap:5px}.studio .tags label{background:#eff6f2;border-radius:8px;padding:6px 10px;margin:0;font-size:14px}.studio .field{display:grid;gap:5px;margin:14px 0;font-weight:600}.studio .field>*{width:100%;margin:0;font-weight:400}.studio .toolbar{position:sticky;bottom:0;background:#fff;padding:10px 0;border-top:1px solid var(--line);z-index:2}.studio .notice{background:#eef6f1;padding:12px;border-radius:10px}.studio details{margin-top:12px}.studio [aria-pressed=true]{background:#e2f4ec;border-color:#087961}.studio textarea{min-height:84px;font:inherit;border:1px solid var(--line);border-radius:8px;padding:8px}.studio button{min-height:42px}.studio .danger{color:#aa3c31;margin-left:auto}.studio progress{accent-color:#14715b}.studio .field input{min-width:0}.studio .row small{font-weight:400}.studio h3{margin-top:1.3rem}
 `;
 const kinds={course:'Kurse',station:'Stationen',phase:'Lektionen',task:'Aufgaben',word:'Vokabeln',rule:'Grammatik',clip:'Audio'};
 const singular={course:'Kurs',station:'Station',phase:'Lektion',task:'Aufgabe',word:'Vokabel',rule:'Regel',clip:'Audio'};
 const parents={station:'course',phase:'station',task:'phase'};
 const modes=Object.entries(types).filter(([id])=>id!=='listen');
 const copy=structuredClone, rows=C.rows;
 let state,doc,page='station',parent='',panel,msg,busy=false,dirty=false,rec,undo=[],generation=0;
 const player=createPronunciation(t=>{if(msg&&t)msg.textContent=t},id=>doc?.['clip/'+id],()=>client);
 const key=x=>x.kind+'/'+x.id;
 const label=x=>x?.title||x?.lb+' · '+x?.de;
 const title=x=>x?.kind==='task'?types[x.mode]+' · '+(x.prompt||x.scene?.cue||x.pair.lb)+' · '+x.pair.de:label(x);
 const nameOf=x=>x?.parent?nameOf(doc[parents[x.kind]+'/'+x.parent])+' / '+title(x):x?title(x):'Fehlt';
 const line=p=>{const n=el('div',null,p);n.className='line';return n};
 function button(p,t,fn,cls=''){const b=el('button',t,p);b.type='button';b.className=cls;b.onclick=async()=>{if(busy)return;try{await fn()}catch(err){notice(err.message||'Aktion fehlgeschlagen',true)}};return b}
 function notice(t,bad=false){if(!msg)return;msg.textContent=t;msg.className=bad?'notice bad':'notice';if(bad)msg.scrollIntoView({block:'center'})}
 function choose(p,values,v,change,aria){const s=el('select',null,p);s.setAttribute('aria-label',aria);for(const [id,t] of values)el('option',t,s).value=id;s.value=v??'';s.onchange=()=>change(s.value);return s}
 async function rpc(op,params={}){const epoch=generation;const {data,error}=await client.rpc('course_manage',{op,expected:state?.rev??-1,...params});if(epoch!==generation)throw Error('Sitzung gewechselt');if(error)throw Error(error.message);return data}
 function accept(s){state=s;doc=copy(s.draft);dirty=false}
 async function change(next,after=()=>list()){
  busy=true;const old=doc;
  try{const saved=await rpc('save',{doc:next});undo.push(old);if(undo.length>15)undo.shift();accept(saved);after();notice('Entwurf gespeichert · Live-Version unverändert')}finally{busy=false}
 }
 function safe(){return !dirty||confirm('Ungespeicherte Eingaben verwerfen?')}
 function clear(t){player.stop();if(rec?.state==='recording')rec.stop();view.replaceChildren();panel=box(t);panel.classList.add('studio');msg=el('p','',panel);msg.setAttribute('role','status');dirty=false;window.scrollTo(0,0)}
 function diff(){return [...new Set([...Object.keys(state.live),...Object.keys(doc)])].filter(k=>JSON.stringify(doc[k])!==JSON.stringify(state.live[k]))}
 async function start(){if(!safe())return;tab='Studio';render();clear('Kurseditor');notice('Entwurf laden …');accept(await rpc('read'));if(!state.ver){
 const errors=C.validate(C.baseDocument);if(errors.length){notice(errors.join(' · '),true);return}
 notice(rows(C.baseDocument,'task').length+' Aufgaben · Ausgangsversion noch nicht gesichert');
 if(state.publisher)button(panel,'Version 1 sichern',async()=>{accept(await rpc('init',{doc:C.baseDocument,note_text:'Ausgangsversion · bestehender Lernpfad'}));list()},'primary');return}
 list()}
 entry.onclick=()=>start().catch(e=>notice(e.message,true));
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
 nav.addEventListener('click',e=>{if(tab==='Studio'&&e.target.closest('button')!==entry&&e.target.closest('button')){if(!safe()){e.stopPropagation();return}dirty=false;player.stop();if(rec?.state==='recording')rec.stop()}},true);
 function header(){clear('Kurseditor');const changes=diff();notice('Live · V'+state.ver+'   /   '+(changes.length?changes.length+' Änderungen im Entwurf':'Entwurf aktuell'));
 const bar=line(panel);button(bar,'Prüfen & veröffentlichen',review,'primary');button(bar,'Versionen',historyView);button(bar,'Papierkorb',trash);
 if(undo.length)button(bar,'Rückgängig',async()=>{const old=undo.at(-1);await change(old,()=>{undo.splice(-2);list()})});
 const tabs=line(panel);for(const [id,t] of Object.entries(kinds)){const b=button(tabs,t+' · '+rows(doc,id).length,()=>{page=id;parent='';list()});b.setAttribute('aria-pressed',String(page===id))}
 }
 function list(){header();let pk=parents[page];if(parent&&!doc[pk+'/'+parent])parent='';const bar=line(panel);
 if(pk)choose(bar,[['','Alle '+kinds[pk]],...rows(doc,pk).map(x=>[x.id,nameOf(x)])],parent,v=>{parent=v;list()},kinds[pk]);
 const q=el('input',null,bar);q.placeholder='Suchen …';q.type='search';q.setAttribute('aria-label','Inhalte durchsuchen');
 button(bar,'+ '+singular[page],()=>form({kind:page,id:(page==='phase'?'unit-':'item-')+crypto.randomUUID().replaceAll('-','').replace(/[0-9]/g,n=>'ghijklmnop'[Number(n)])+(page==='phase'?':lb':page==='task'?':de':''),parent:pk?(parent||rows(doc,pk)[0]?.id||''):undefined,rank:rows(doc,page).reduce((n,x)=>Math.max(n,x.rank??0),0)+1,...(page==='task'?{mode:'read',pair:{words:[],rules:[]}}:{})}),'primary');
 const listBox=el('div',null,panel);
 async function move(x,other){if(!other)return;const d=copy(doc),siblings=rows(d,page,x.parent);let i=siblings.findIndex(v=>v.id===x.id),j=siblings.findIndex(v=>v.id===other.id);[siblings[i],siblings[j]]=[siblings[j],siblings[i]];siblings.forEach((v,n)=>v.rank=n);await change(d)}
 function draw(){listBox.replaceChildren();const all=rows(doc,page,parent||undefined);for(const x of all){if(![nameOf(x),x.id,x.pair?.lb,x.pair?.de].join(' ').toLowerCase().includes(q.value.toLowerCase()))continue;
 const row=el('div',null,listBox);row.className='row';const b=button(row,title(x),()=>form(copy(x)));if(pk)el('small',nameOf(doc[pk+'/'+x.parent]),b);
 const sub=Object.keys(parents).find(k=>parents[k]===page);
 if(sub)button(row,rows(doc,sub,x.id).length+' '+kinds[sub]+' ›',()=>{parent=x.id;page=sub;list()});
 if(page==='clip')button(row,'▶',()=>play(x.id));
 if(page==='task')button(row,'Vorschau',()=>preview(x));
 if(sub||page==='task'){
 const siblings=rows(doc,page,x.parent),idx=siblings.findIndex(v=>v.id===x.id);
 for(const [delta,icon] of [[-1,'↑'],[1,'↓']]){const n=button(row,icon,()=>move(x,siblings[idx+delta]));n.disabled=!siblings[idx+delta];n.title=delta<0?'Nach oben':'Nach unten'}
 row.draggable=true;row.ondragstart=e=>e.dataTransfer.setData('text/plain',key(x));row.ondragover=e=>e.preventDefault();row.ondrop=e=>{e.preventDefault();const v=doc[e.dataTransfer.getData('text/plain')];if(v?.kind===x.kind&&v.parent===x.parent&&v.id!==x.id)move(v,x).catch(e=>notice(e.message,true))};
 }
 }if(!listBox.children.length)el('p','Keine Einträge.',listBox)}q.oninput=draw;draw()}
 function play(id){player.unlock();player.play(id)}
 function form(x,changed=false){
 clear(singular[x.kind]+' bearbeiten');dirty=changed;const k=key(x),existing=doc[k],kind=x.kind;
 notice('Entwurf · '+(existing?'ID '+x.id:'Neuer Eintrag'));
 const fields=el('div',null,panel);fields.oninput=()=>dirty=true;fields.onchange=()=>dirty=true;
 function field(t){const l=el('label',t,fields);l.className='field';return l}
 function input(o,id,t,multi=false,arr=false){const n=el(multi?'textarea':'input',null,field(t));n.value=arr?(o[id]??[]).join(' | '):o[id]??'';n.oninput=()=>{o[id]=arr?n.value.split('|').map(v=>v.trim()).filter(Boolean):n.value.trim()};return n}
 function pick(o,id,kind,label){choose(field(label),[['','–'],...rows(doc,kind).map(y=>[y.id,nameOf(y)])],o[id],v=>{o[id]=v;dirty=true},label)}
 function many(o,id,kind,t){const d=details(fields,t+' · '+(o[id]?.length??0));const area=el('div',null,d);area.className='tags';for(const r of rows(doc,kind)){const l=el('label',null,area),n=el('input',null,l);n.type='checkbox';n.checked=o[id]?.includes(r.id)??false;l.append(' '+title(r));n.onchange=()=>{o[id]=[...(o[id]??[]).filter(v=>v!==r.id),...(n.checked?[r.id]:[])];d.querySelector('summary').textContent=t+' · '+o[id].length}}}
 function audioSequence(o,id,labels){o[id]??=[];const seq=el('div',null,fields);function draw(){seq.replaceChildren();o[id].forEach((a,i)=>{const l=line(seq);if(labels){const txt=el('input',null,l);txt.placeholder='Beschriftung';txt.value=a.label;txt.oninput=()=>a.label=txt.value}
 choose(l,[['','Audio auswählen'],...rows(doc,'clip').map(v=>[v.id,v.title])],labels?a.clip:a,v=>{if(labels)a.clip=v;else o[id][i]=v;dirty=true},'Audio '+(i+1));button(l,'Entfernen',()=>{o[id].splice(i,1);dirty=true;draw()})});button(seq,'+ Audio',()=>{o[id].push(labels?{label:'',clip:''}:'');dirty=true;draw()})}draw()}
 if(parents[kind])pick(x,'parent',parents[kind],singular[parents[kind]]);
 if(!['task','word'].includes(kind))input(x,'title','Titel');
 if(kind==='word'){input(x,'lb','Libanesisch');input(x,'de','Deutsch');pick(x,'clip','clip','Aussprache')}
 if(kind==='rule'){input(x,'text','Erklärung',true);input(x,'example','Beispiel');audioSequence(x,'audios',true)}
 if(kind==='task'){
 const p=x.pair;
 if(existing)el('h3',types[x.mode],fields);else choose(field('Aufgabentyp'),modes,x.mode,v=>{x.mode=v;x.id=x.id.split(':')[0]+(['read','match','story'].includes(v)?':de':':lb');delete x.prompt;delete x.scene;delete x.solution;form(x,true)},'Aufgabentyp');
 input(p,'lb','Libanesisch');input(p,'de','Deutsch');input(p,'context','Hinweis (optional)');
 if(['speak','produce'].includes(x.mode))input(x,'arabicTargets','Arabische Spracherkennung · Varianten mit | trennen',true,true);
 if(x.mode==='read')input(p,'deAlt','Weitere deutsche Lösungen · mit | trennen',false,true);
 if(x.mode==='dialogue'){x.scene??={};input(x.scene,'title','Szene');input(x.scene,'spoken','Gesprochener Satz');pick(x.scene,'clip','clip','Dialogaufnahme');input(x.scene,'cue','Arbeitsauftrag');input(p,'lbAlt','Weitere Antworten · mit | trennen',false,true)}
 if(x.mode==='story'){input(x,'prompt','Verständnisfrage');input(x,'choices','Antworten · richtige zuerst · mit | trennen',false,true);audioSequence(x,'turns',false)}
 if(x.mode==='match')input(x,'prompt','Arbeitsauftrag');
 if(x.mode!=='match')pick(p,'clip','clip','Aussprache');
 many(p,'words','word',x.mode==='match'?'Wortpaare':'Vokabeln');many(p,'rules','rule','Grammatik');
 if(existing)el('small','Bei einem anderen Lernziel eine neue Aufgabe anlegen. Diese ID behält ihren FSRS-Stand.',fields);
 }
 let file;
 if(kind==='clip'){
 if(existing)button(fields,'▶ Aktuelle Aufnahme',()=>play(x.id));
 const upload=el('input',null,field('Audiodatei · maximal 5 MB'));upload.type='file';upload.accept='audio/*';const audio=el('audio',null,fields);audio.controls=true;audio.hidden=true;
 function attach(blob){if(!blob)return;file=blob;dirty=true;audio.hidden=false;audio.src=URL.createObjectURL(blob)}upload.onchange=()=>attach(upload.files[0]);
 if(window.MediaRecorder&&navigator.mediaDevices){const record=button(fields,'Aufnehmen',async()=>{
 if(rec?.state==='recording'){rec.stop();return}
 const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(!fields.isConnected){stream.getTracks().forEach(t=>t.stop());return}
 try{const r=rec=new MediaRecorder(stream),parts=[];r.ondataavailable=e=>parts.push(e.data);r.onstop=()=>{stream.getTracks().forEach(t=>t.stop());record.textContent='Aufnehmen';if(fields.isConnected)attach(new Blob(parts,{type:r.mimeType}))};r.start();record.textContent='Aufnahme stoppen';setTimeout(()=>{if(r.state==='recording')r.stop()},90000)}catch(e){stream.getTracks().forEach(t=>t.stop());throw e}
 })}
 }
 const refs=Object.values(doc).filter(y=>key(y)!==k&&((parents[y.kind]===kind&&y.parent===x.id)||(kind==='word'&&y.pair?.words.includes(x.id))||(kind==='rule'&&y.pair?.rules?.includes(x.id))||(kind==='clip'&&[y.clip,y.pair?.clip,y.scene?.clip,...(y.turns??[]),...(y.audios??[]).map(t=>t.clip)].includes(x.id))));
 if(refs.length){const d=details(panel,'Verwendet in · '+refs.length);for(const r of refs)el('p',title(r),d)}
 const bar=line(panel);bar.classList.add('toolbar');
 button(bar,'Entwurf speichern',async()=>{
 if(rec?.state==='recording')throw Error('Aufnahme zuerst stoppen.');
 if(kind==='task'){
 const p=x.pair;p.id??=x.id.split(':')[0];p.rules??=[];x.target=['read','match','story'].includes(x.mode)?'de':'lb';
 if(x.mode==='match'){x.prompt||='Welche Wörter gehören zusammen?';x.members=p.words.map(w=>x.members?.find(m=>m.words[0]===w)??{lb:doc['word/'+w].lb,words:[w]});x.solution=x.members.map(m=>m.lb+' – '+doc['word/'+m.words[0]].de).join(' · ')}
 if(x.mode==='puzzle'){x.prompt=p.de;x.tokens=p.lb.toLowerCase().replace(/[.!?]/g,'').trim().split(/\s+/)}
 if(x.mode==='story'){x.choices??=[];x.solution=x.choices[0]}
 }
 if(kind==='clip'&&file){
 if(file.size>5242880||!file.size)throw Error('Dateigröße prüfen.');
 const mime=file.type.split(';')[0],ext={'audio/mpeg':'mp3','audio/webm':'webm','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/aac':'aac'}[mime];if(!ext)throw Error('Bitte MP3, M4A, WebM, Ogg oder WAV wählen.');
 const ctx=new AudioContext();try{await ctx.decodeAudioData(await file.arrayBuffer())}finally{await ctx.close()}
 const path=crypto.randomUUID()+'.'+ext;const {error}=await client.storage.from('course-audio').upload(path,new Blob([file],{type:mime}),{contentType:mime,cacheControl:'31536000'});if(error)throw error;x.file=path;delete x.builtin;
 }
 const d=copy(doc);d[k]=x;
 if(kind==='word'&&existing)for(const task of rows(d,'task').filter(t=>t.mode==='match'&&t.pair.words.includes(x.id))){for(const m of task.members)if(m.words[0]===x.id&&x.lb!==existing.lb)m.lb=x.lb;task.solution=task.members.map(m=>m.lb+' – '+d['word/'+m.words[0]].de).join(' · ')}
 if(!['task','word'].includes(kind)&&!x.title)throw Error('Titel eingeben.');
 const before=new Set(C.validate(doc));const issues=C.validate(d).filter(t=>!t.endsWith('Inhalt fehlt')&&!before.has(t));if(issues.length)throw Error(issues.join(' · '));
 await change(d,()=>{parent=x.parent??'';page=kind;list()})
 },'primary');button(bar,'Abbrechen',()=>{if(safe())list()});
 if(existing)button(bar,'Entfernen',async()=>{if(refs.length)throw Error('Zuerst die '+refs.length+' Verknüpfungen lösen oder verschieben.');if(!confirm('Aus dem Entwurf entfernen? Frühere Versionen bleiben erhalten.'))return;const d=copy(doc);delete d[k];await change(d)},'danger');
 }
 function preview(t){
 clear('Aufgabenvorschau');notice(nameOf(doc['phase/'+t.parent])+' · '+types[t.mode]);const p=t.pair;
 el('h3',t.prompt||t.scene?.cue||(t.mode==='speak'?'Sag „'+p.lb+'“':t.target==='lb'?p.de:p.lb),panel);if(p.context)el('p',p.context,panel);
 const audio=t.turns??t.scene?.clip??p.clip;if(audio)button(panel,'▶ Anhören',()=>play(audio));
 const area=el('div',null,panel),result=el('p','',panel),bar=line(panel);area.className='demo';
 const grade=ok=>result.textContent=ok?'Richtig ✓':'Lösung · '+(t.solution??p[t.target]);
 if(['match','story','puzzle'].includes(t.mode)){
 const words=Object.fromEntries(rows(doc,'word').map(w=>[w.id,[w.lb,w.de]]));let ok=false;
 mountActivity(area,t,words,(value,correct)=>{ok=correct;result.textContent=value});button(bar,'Prüfen',()=>grade(ok),'primary');
 }else if(['speak','produce'].includes(t.mode)){
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(Speech)button(bar,'Einsprechen',()=>{player.stop();const r=new Speech();r.lang='ar-LB';r.maxAlternatives=5;r.onresult=e=>grade(Array.from(e.results[0]).some(a=>C.matchesSpeech(t,a.transcript)));r.onerror=()=>notice('Keine Spracherkennung verfügbar.',true);r.start()});
 const n=el('input',null,area);n.placeholder='Arabisches Transkript';button(bar,'Prüfen',()=>grade(C.matchesSpeech(t,n.value)));
 }else{const n=el('input',null,area);n.placeholder='Antwort';button(bar,'Prüfen',()=>grade(C.isCorrect(t,n.value)),'primary')}
 button(bar,'Lösung',()=>grade(false));button(bar,'Bearbeiten',()=>form(copy(t)));button(bar,'Zurück',list);
 }
 function trash(){clear('Papierkorb');button(panel,'Zurück',list);const gone=Object.keys(state.live).filter(k=>!doc[k]);notice('Im Entwurf entfernt · '+gone.length+' Einträge. Ältere Inhalte findest du unter Versionen.');for(const k of gone)button(panel,'Wiederherstellen · '+title(state.live[k]),()=>change({...doc,[k]:state.live[k]},trash))}
 function review(){clear('Entwurf prüfen');const changes=diff(),errors=C.validate(doc);
 button(panel,'Zurück',list);notice(errors.length?errors.join(' · '):changes.length+' Änderungen · '+rows(doc,'task').length+' Aufgaben · Prüfung bestanden',!!errors.length);
 for(const k of changes){const x=doc[k]??state.live[k],d=details(panel,(!doc[k]?'− Entfernt':!state.live[k]?'+ Neu':'Bearbeitet')+' · '+singular[x.kind]+' · '+title(x));
 for(const [t,v] of [['Bisher',state.live[k]],['Entwurf',doc[k]]])if(v){el('strong',t,d);el('pre',JSON.stringify(v,null,2),d)}
 if(state.live[k])button(d,'Live-Fassung übernehmen',()=>change({...doc,[k]:state.live[k]},review))}
 if(changes.length&&!errors.length&&state.publisher){const bar=line(panel),n=el('input',null,bar);n.placeholder='Versionsbeschreibung';button(bar,'Veröffentlichen',async()=>{
 if(!n.value.trim())throw Error('Bitte die Änderung beschreiben.');const removed=changes.filter(k=>!doc[k]).length;
 if(!confirm(changes.length+' Änderungen veröffentlichen? Davon entfernt: '+removed+'. Die bisherige Version bleibt gespeichert.'))return;
 if(removed>=5&&!confirm('Wirklich '+removed+' Einträge entfernen?'))return;
 busy=true;try{accept(await rpc('publish',{note_text:n.value}));location.reload()}finally{busy=false}
 },'primary')}
 el('h3','Kursvorschau',panel);if(!errors.length)for(const l of C.materialize(doc)){const d=details(panel,l.title);for(const p of l.phases){el('h3',p.label,d);for(const t of p.items){const x=doc['task/'+t.id];button(line(d),title(x),()=>preview(x))}}}
 }
 function historyView(){clear('Versionen');button(panel,'Zurück',list);notice('Eine Wiederherstellung ändert nur den Entwurf.');
 for(const h of state.history){const d=details(panel,'V'+h.v+(h.v===state.ver?' · Live':'')+' · '+h.note+' · '+fmt(h.time));button(d,'Version ansehen',async()=>{const v=await rpc('version',{wanted:h.v});d.replaceChildren(d.querySelector('summary'));const bar=line(d);
 button(bar,'Als Entwurf übernehmen',async()=>{if(confirm('Entwurf durch V'+h.v+' ersetzen?'))await change(v)});
 button(bar,'JSON exportieren',()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(v,null,2)],{type:'application/json'}));a.download='kurs-v'+h.v+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)});
 for(const x of Object.values(v)){const r=details(d,singular[x.kind]+' · '+title(x));if(JSON.stringify(doc[key(x)])!==JSON.stringify(x))button(r,'Einzeln übernehmen',()=>change({...doc,[key(x)]:x}));el('pre',JSON.stringify(x,null,2),r)}
 })}
 el('h3','Speicher',panel);for(const [t,b,max] of [['Projektdatenbank',state.dbsize,500],['Neue Kursaudios',state.bytes,1000]]){const mb=b/1e6;el('p',t+' · '+mb.toFixed(2)+' MB / '+max+' MB'+(mb>=max*.8?' · Speicher prüfen':''),panel);const bar=el('progress',null,panel);bar.max=max;bar.value=mb}
 el('small','Richtwerte. Audios belegen einen Teil des gemeinsamen Dateispeichers. Der JSON-Export enthält Dateiverweise.',panel);
 }
 return async uid=>{const epoch=++generation;entry.hidden=true;player.stop();if(rec?.state==='recording')rec.stop();doc=state=null;undo=[];dirty=false;if(tab==='Studio'){tab=tabs[0];render()}if(uid)try{await rpc('read');if(epoch===generation)entry.hidden=false}catch{}}
}
