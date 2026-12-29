/* OnPanel voice log (beta): tap Log, say it, done. Shared by the Sat (index.html) and Air (air.html) screens.
   Self-contained on purpose: it has its own storage key and never touches the timers, stamps or alarms.
   The time logged is the moment Log was tapped, not when the words were worked out.
   Off until switched on under "Voice log (beta)". If speech can't be used, the same box takes typing. */
(function(){
'use strict';
const KEY='onpanel.voice.v1',AIRSCREEN=/air\.html$/.test(location.pathname)||!document.getElementById('i-depth'),SCREEN=AIRSCREEN?'air':'sat';
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const MAX_LISTEN=20000,SHOW_DONE=6000,DROP_EMPTY=60000;
let V={on:false,sat:[],air:[]};
try{const x=JSON.parse(localStorage.getItem(KEY));if(x&&typeof x==='object'){V.on=!!x.on;for(const k of['sat','air'])if(Array.isArray(x[k]))V[k]=x[k].filter(e=>e&&isFinite(e.t)&&typeof e.x==='string')}}catch(e){}
const store=()=>{try{localStorage.setItem(KEY,JSON.stringify(V));return true}catch(e){return false}};
const list=()=>V[SCREEN];
const p2=n=>String(n).padStart(2,'0'),hhmm=t=>{const d=new Date(t);return p2(d.getHours())+':'+p2(d.getMinutes())};
const E=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const tidy=s=>{s=String(s||'').replace(/\s+/g,' ').trim();return s?s[0].toUpperCase()+s.slice(1):''};

const css=document.createElement('style');
css.textContent=`
#vl-mic{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;min-width:78px;padding:6px 10px;white-space:nowrap;font-family:var(--f-display);font-weight:700;font-size:1.05rem;letter-spacing:.03em;text-transform:uppercase}
#vl-mic svg{width:16px;height:16px;flex:0 0 auto}
.barrow:has(#vl-mic){flex-wrap:nowrap;gap:8px}
#vl-pop .in.ty{flex-wrap:wrap;row-gap:4px}#vl-pop .in.ty small{flex:1 0 100%;color:var(--muted);font-size:.85rem}
#vl-mic.rec{background-color:#c8321c;color:#fff;border-color:#fff}
#vl-pop{position:absolute;left:0;right:0;top:100%;padding:6px 16px 0;pointer-events:none}
#vl-pop .in{pointer-events:auto;max-width:560px;margin:0 auto;display:flex;align-items:center;gap:10px;background:var(--raise);color:var(--fg);border:2px solid var(--line);border-radius:12px;padding:8px 8px 8px 12px;box-shadow:0 6px 24px rgba(0,0,0,.4)}
#vl-pop .in.rec{border-color:#c8321c}#vl-pop .in.ok{border-color:var(--ok)}
#vl-pop b{font-family:var(--f-display);font-size:1.3rem;font-variant-numeric:tabular-nums}
#vl-pop span{flex:1;min-width:0;font-weight:600;overflow-wrap:anywhere;max-height:4.2em;overflow:auto}
#vl-pop span.dim{color:var(--muted);font-weight:500}
#vl-pop input{flex:1;min-width:0;min-height:44px;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:6px 10px;font-size:1rem}
#vl-pop button{flex:0 0 auto;min-height:44px;min-width:44px;border-radius:10px;border:1px solid var(--line);background:var(--panel);padding:0 12px;font-weight:600;cursor:pointer}
.vl-row{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.vl-row b{font-family:var(--f-display);font-size:1.2rem;font-variant-numeric:tabular-nums}
.vl-row input{flex:1;min-width:0;min-height:44px;background:var(--raise);border:1px solid var(--line);border-radius:8px;padding:6px 10px}
.vl-row button{min-width:44px;min-height:44px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--crit);cursor:pointer}`;
document.head.appendChild(css);

/* ---------- the button (top row, beside the clock) and the drop-down strip ---------- */
const MIC='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';
const mic=document.createElement('button');mic.type='button';mic.id='vl-mic';mic.className='chipbtn';
const bar=document.getElementById('bar'),clk=document.getElementById('clock');clk.parentNode.insertBefore(mic,clk);
const pop=document.createElement('div');pop.id='vl-pop';pop.hidden=true;pop.setAttribute('aria-live','polite');bar.appendChild(pop);
function paintMic(){mic.hidden=!V.on;mic.classList.toggle('rec',!!rec);mic.innerHTML=MIC+(rec?'Stop':'Log');mic.setAttribute('aria-label',rec?'Stop listening and log it':'Voice log: tap, then speak')}
let popT=null;
function hidePop(){clearTimeout(popT);pop.hidden=true;pop.innerHTML='';pend=null}
function showPop(cls,html){clearTimeout(popT);pop.innerHTML=`<div class="in ${cls}">${html}</div>`;pop.hidden=false}

/* ---------- speech ---------- */
let rec=null,pend=null,heard='',cancelled=false,recErr='',maxT=null;
// offline (on-phone) speech where the browser has it; localLang is set once a language pack is on the phone
let localLang='',localState='';
async function checkLocal(){localLang='';localState='';if(!SR||typeof SR.available!=='function')return;
  for(const l of['en-GB','en-US']){let s='';try{s=await SR.available({langs:[l],processLocally:true})}catch(e){}
    if(s==='available'){localLang=l;localState='available';break}
    if((s==='downloadable'||s==='downloading')&&!localState)localState=s+'|'+l}
  paintCard()}
// Android Chrome can repeat the words so far in every result: keep the longest run instead of joining repeats
function words(results){let a='';for(let i=0;i<results.length;i++){const w=results[i][0].transcript.replace(/\s+/g,' ').trim();if(!w)continue;
    if(w.toLowerCase().startsWith(a.toLowerCase()))a=w;else if(!a.toLowerCase().endsWith(w.toLowerCase()))a+=' '+w}
  return a}
function start(){const t=pend?pend.t:Date.now();pend={t};heard='';cancelled=false;recErr='';
  if(!SR){typeIt('Speech isn’t available in this browser');return}
  listen(t,!!localLang)}
function listen(t,local){let r;try{r=new SR();r.lang=local?localLang:'en-GB';r.interimResults=true;r.continuous=false;r.maxAlternatives=1;if(local)r.processLocally=true}catch(e){typeIt('Speech didn’t start');return}
  r.onresult=e=>{if(rec!==r)return;heard=words(e.results);const s=pop.querySelector('span');if(s&&heard){s.textContent=heard;s.className=''}};
  r.onerror=e=>{if(rec===r)recErr=e.error||'error'};
  r.onend=()=>{if(rec!==r)return;clearTimeout(maxT);rec=null;paintMic();if(cancelled){hidePop();return}
    if(tidy(heard)){add(t,heard);return}
    if(local&&(recErr==='language-not-supported'||recErr==='service-not-allowed')){localLang='';recErr='';listen(t,false);return}
    typeIt({'network':'No signal for speech','not-allowed':'Microphone is blocked','service-not-allowed':'Speech is blocked','audio-capture':'No microphone found'}[recErr]||'Didn’t catch that')};
  rec=r;
  try{r.start()}catch(e){rec=null;paintMic();typeIt('Speech didn’t start');return}
  clearTimeout(maxT);maxT=setTimeout(()=>{if(rec===r)try{r.stop()}catch(e){}},MAX_LISTEN);
  paintMic();showPop('rec',`<b>${hhmm(t)}</b><span class="dim">Listening…</span><button type="button" data-vl="cancel" aria-label="Cancel">✕</button>`)}
// speech failed: keep the time and take typing (the keyboard's own mic works here too). Log tries again with the same time.
function typeIt(why){if(!pend)return;const t=pend.t;
  showPop('ty',`<small>${E(why)}. Type it, or tap Log at the top to try again.</small><b>${hhmm(t)}</b><input type="text" id="vl-type" autocomplete="off" autocapitalize="sentences" enterkeyhint="done" placeholder="What happened?" aria-label="Log entry for ${hhmm(t)}"><button type="button" data-vl="typed">Log</button><button type="button" data-vl="cancel" aria-label="Cancel">✕</button>`);
  // an empty box left open would give the next entry an old time, so it closes itself
  const wait=()=>{popT=setTimeout(()=>{const i=document.getElementById('vl-type');if(!i)return;if(i.value.trim())wait();else hidePop()},DROP_EMPTY)};wait()}
function add(t,x){x=tidy(x);if(!x)return;const e={t,x};list().push(e);list().sort((a,b)=>a.t-b.t);const ok=store();paintCard();pend=null;
  try{navigator.vibrate&&navigator.vibrate(40)}catch(err){}
  if(!ok){list().splice(list().indexOf(e),1);paintCard();showPop('',`<b>${hhmm(t)}</b><span>Not saved: phone storage is full</span>`)}
  else{showPop('ok',`<b>${hhmm(t)}</b><span>${E(x)}</span><button type="button" data-vl="undo">Delete</button>`);pop.last=e}
  popT=setTimeout(hidePop,SHOW_DONE)}

mic.addEventListener('click',()=>{if(rec){try{rec.stop()}catch(e){}return}start()});
pop.addEventListener('click',e=>{const b=e.target.closest('[data-vl]');if(!b)return;const a=b.dataset.vl;
  if(a==='cancel'){if(rec){cancelled=true;const r=rec;try{r.abort()}catch(err){}setTimeout(()=>{if(rec===r){rec=null;clearTimeout(maxT);paintMic();hidePop()}},400)}else hidePop();return}
  if(a==='typed'){typed();return}
  if(a==='undo'){const i=list().indexOf(pop.last);if(i>=0)list().splice(i,1);store();paintCard();hidePop()}});
function typed(){const i=document.getElementById('vl-type');if(i&&pend&&i.value.trim())add(pend.t,i.value);else if(i)i.focus()}
pop.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='vl-type'){e.preventDefault();typed()}});
window.addEventListener('pagehide',()=>{if(rec){cancelled=true;try{rec.abort()}catch(e){}}});

/* ---------- the card: switch, entries, share ---------- */
const card=document.createElement('details');card.className='card';card.id='voicecard';
const logCard=document.getElementById('hist').closest('details');logCard.parentNode.insertBefore(card,logCard);
card.innerHTML='<summary><span>Voice log (beta)</span></summary><div id="vl-body"></div>';
const body=card.querySelector('#vl-body'),RUN=AIRSCREEN?'dive':'run';
function paintCard(){if(body.contains(document.activeElement)&&document.activeElement.tagName==='INPUT')return;
  const L=list(),[st,lg]=localState.split('|');
  body.innerHTML=(V.on?`<div>${L.map((e,i)=>`<div class="vl-row"><b>${hhmm(e.t)}</b><input type="text" value="${E(e.x)}" data-vi="${i}" autocomplete="off" aria-label="Entry at ${hhmm(e.t)}"><button type="button" data-vc="del" data-i="${i}" aria-label="Delete entry at ${hhmm(e.t)}">✕</button></div>`).join('')||'<p class="hint">Nothing logged yet. Tap Log at the top, say it, and stop. It logs itself with the time you tapped.</p>'}</div>
    <div class="actions" style="margin-top:8px">${L.length?'<button class="act alt" type="button" data-vc="share">Share voice log</button>':''}<button class="act ghost" type="button" data-vc="off">Turn off</button></div>
    ${st==='downloadable'?`<div class="actions" style="margin-top:8px"><button class="act ghost" type="button" data-vc="local" data-l="${lg}">Download offline speech</button></div>`:''}
    <p class="hint" style="margin-top:8px">${localLang?'Offline speech is on: your voice stays on this phone.':'Your browser may send what you say to its speech service (Google, in Chrome) to turn it into text, and that needs a signal.'} Entries go in the ${RUN} log when you save, and are cleared when the ${RUN} is saved or deleted.</p>`
   :`<div class="actions"><button class="act alt" type="button" data-vc="on">Turn on</button></div>
    <p class="hint" style="margin-top:8px">Adds a Log button beside the clock. Tap it and speak, and it writes the entry with the time. Your browser may send what you say to its speech service (Google, in Chrome).</p>`)
   +'<p class="hint" style="margin-top:8px">Speech can be misheard. Check every entry. The official dive log takes priority.</p>'}
card.addEventListener('click',async e=>{const b=e.target.closest('[data-vc]');if(!b)return;const a=b.dataset.vc;
  if(a==='on'||a==='off'){if(rec){cancelled=true;try{rec.abort()}catch(err){}}V.on=a==='on';store();hidePop();paintMic();paintCard();if(V.on){toast('Log button is at the top, beside the clock');checkLocal()}return}
  if(a==='del'){if(!confirm2(b,'Sure?'))return;list().splice(+b.dataset.i,1);store();paintCard();return}
  if(a==='share'){const x='VOICE LOG\n'+lines();try{if(!navigator.share)throw 0;await navigator.share({title:'Voice log',text:x})}
    catch(err){if(err&&err.name==='AbortError')return;try{await navigator.clipboard.writeText(x);toast('Copied')}catch(e2){toast('Could not share')}}return}
  if(a==='local'){b.disabled=true;b.textContent='Downloading…';let ok=false;try{ok=await SR.install({langs:[b.dataset.l],processLocally:true})}catch(err){}
    await checkLocal();toast(localLang?'Offline speech is ready':ok?'Download started. Check back shortly':'Could not download offline speech')}});
card.addEventListener('change',e=>{const i=e.target.dataset.vi;if(i==null||!list()[i])return;const v=tidy(e.target.value);if(v)list()[i].x=v;else e.target.value=list()[i].x;store()});

const lines=()=>list().map(e=>`${hhmm(e.t)}  ${e.x}`).join('\n');
// used by the Sat and Air logs: a section of its own, so it is never mixed up with the stamped times
window.VL={text:()=>list().length?'\n\nVOICE LOG (speech to text, not checked)\n'+lines():'',clear(){if(rec){cancelled=true;try{rec.abort()}catch(e){}}V[SCREEN]=[];store();hidePop();paintCard()}};
paintMic();paintCard();if(V.on)checkLocal();
})();
