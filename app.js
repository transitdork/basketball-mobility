import {buildTimeline, countdownNumber, sessionRemaining} from './timing.mjs';

const app = document.querySelector('#app');
const data = await fetch('./library.json').then(r => {
  if (!r.ok) throw Error('Library unavailable');
  return r.json();
}).catch(() => null);
if (!data) {
  app.textContent = 'The library could not load. Check your connection and reload.';
} else {
  initialise(data);
}

function initialise({exercises, sessions}) {
  const byId = new Map(exercises.map(e => [e.id,e]));
  const canonicalExercises = exercises.filter(e=>!e.aliasOf);
  const overrides = new Map();
  const blobURLs = [];
  let timer = null;
  let demoTimer = null;
  let installPrompt;
  const AudioEngine=window.AudioContext||window.webkitAudioContext;
  const audioAvailable=Boolean(AudioEngine||'speechSynthesis' in window);
  let audio=audioAvailable;
  let audioContext;
  const audioOwnerKey='boomers-active-session-tab';
  const tabId=crypto.randomUUID();
  let ownsAudio=false;
  try {audio=audioAvailable&&localStorage.getItem('boomers-audio')!=='off';} catch {}
  let database;
  let state = null;
  let renderVersion = 0;
  const viewer = document.querySelector('#storyboard-viewer');
  const enlarged = document.querySelector('#storyboard-enlarged');
  const zoom = document.querySelector('#storyboard-zoom');
  let pausedForViewer = null;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = s => Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
  const duration = s => s % 60 ? fmt(s) + ' min' : s / 60 + ' min';
  const btn = (text,action,classes='secondary') => `<button type="button" class="${classes}" data-action="${action}">${text}</button>`;
  const progress = () => { try { return JSON.parse(localStorage.getItem('boomers-completions') || '{}'); } catch { return {}; } };
  const url = (exercise,kind) => {
    const entry = overrides.get(exercise.id + ':' + kind);
    if (!entry) return exercise[kind] ? './'+exercise[kind] : '';
    const link = URL.createObjectURL(entry.blob);
    blobURLs.push(link);
    return link;
  };
  const audioButton=()=>audioAvailable
    ? `<button type="button" class="secondary" data-action="audio" aria-pressed="${audio}">Audio ${audio?'on':'off'}</button>`
    : '';
  function claimAudio() {
    ownsAudio=true;
    try {localStorage.setItem(audioOwnerKey,tabId);} catch {}
  }
  function canAnnounce() {
    if(!audio||!ownsAudio||document.visibilityState==='hidden') return false;
    try {return localStorage.getItem(audioOwnerKey)===tabId;} catch {return true;}
  }
  function yieldAudio() {
    if(!ownsAudio) return;
    ownsAudio=false;
    window.speechSynthesis?.cancel();
    if(state?.end) {
      refreshTime();
      state.end=null;
      clearInterval(timer);
      render();
    }
  }
  function readyAudio() {
    if (!audio||!AudioEngine) return;
    try {
      audioContext??=new AudioEngine();
      audioContext.resume().catch(()=>{});
    } catch {}
  }
  function countSound(count) {
    if(!canAnnounce()) return;
    if(window.speechSynthesis?.getVoices().length || audioContext?.state!=='running') {
      speak(String(count));
      return;
    }
    const now=audioContext.currentTime;
    const tone=audioContext.createOscillator();
    const gain=audioContext.createGain();
    tone.frequency.value=count===1?880:620;
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(0.18,now+0.01);
    gain.gain.exponentialRampToValueAtTime(0.001,now+0.16);
    tone.connect(gain).connect(audioContext.destination);
    tone.start(now);
    tone.stop(now+0.17);
  }
  const speak = message => {
    if (!canAnnounce() || !('speechSynthesis' in window)) return false;
    window.speechSynthesis.cancel();
    const announcement = new SpeechSynthesisUtterance(message);
    announcement.lang = 'en-AU';
    window.speechSynthesis.speak(announcement);
    return true;
  };
  const safetyText=`<p>Move slowly and stay within a comfortable range. A gentle pulling sensation is fine. Stop if you feel pain or an injury feels worse. Breathe normally and avoid bouncing. If pain continues or you’re returning from an injury, seek advice from a health professional before continuing.</p><a href="https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/stretching/art-20546848" target="_blank" rel="noopener noreferrer">Mayo Clinic Stretching Safety</a>`;
  const safety=`<aside class="safety-note" aria-label="Stretching safety"><strong>Stretching safety</strong>${safetyText}</aside>`;
  const safetyDisclosure=`<details class="safety-note"><summary>Stretching safety</summary>${safetyText}</details>`;
  function completion(value) {
    return {checked:value===true||value?.checked===true,runs:Number.isSafeInteger(value?.runs)&&value.runs>0?value.runs:0};
  }
  function runLabel(count) {
    return count===1?'Completed once':`Completed ${count} times`;
  }
  function setComplete(id, checked, finished=false) {
    const done = progress();
    const current=completion(done[id]);
    const runs=current.runs+Number(finished);
    if(checked||runs) done[id]={checked,runs};
    else delete done[id];
    try { localStorage.setItem('boomers-completions', JSON.stringify(done)); }
    catch { throw Error('Completion could not be saved on this device.'); }
    return runs;
  }
  function homeProgress(done) {
    const count=sessions.filter(s=>completion(done[s.id]).checked).length;
    const next=sessions.find(s=>!completion(done[s.id]).checked)||sessions[0];
    return {count,next,label:count===sessions.length?'Redo a session':count?'Next session':'Start with session 1'};
  }
  const tell = message => { const status = document.querySelector('.status'); if(status) status.textContent=message; };

  function sessionList() {
    const done = progress();
    const {count,next,label}=homeProgress(done);
    return `<section class="hero"><div class="copy"><div class="tag">BETA</div><h1>Basketball mobility</h1><p>Follow 35 short basketball mobility sessions, with a demonstration for every exercise.</p><a class="primary" id="home-start" href="#session/${next.id}">${label}</a></div><img src="./hero-full-body.jpg" width="1000" height="1000" alt="Athlete demonstrating a lateral lunge"></section>
      ${safetyDisclosure}
      <div class="sectionHead"><h2>Sessions</h2><span class="meta">${count} / ${sessions.length} completed</span></div>
      <label>Find a session <input class="search" id="session-search" type="search" placeholder="Search by name or number"></label>
      <div class="grid" id="session-results">${sessionCards()}</div>`;
  }
  function sessionCards(query='') {
    const done=progress();
    const q=query.trim().toLowerCase();
    const matches=sessions.filter(s=>!q || (`Session ${s.id} ${s.name} ${s.focus}`).toLowerCase().includes(q));
    return matches.map(s=>{
      const {checked,runs}=completion(done[s.id]);
      return `<article class="card session-card${checked?' completed-card':''}">
        <a href="#session/${s.id}"><span class="meta">Session ${s.id}</span><strong>${esc(s.name)}</strong>
        <span class="meta">${duration(s.seconds)} including transitions</span><span class="meta">${s.ids.length} exercises</span><p>${esc(s.description)}</p></a>
        <label class="completion"><input type="checkbox" data-complete="${s.id}" ${checked?'checked':''}> Complete</label>
        ${runs?`<span class="run-count">${runLabel(runs)}</span>`:''}</article>`;
    }).join('') || '<p>No sessions match.</p>';
  }
  function media(e, guided=false, transition=false, otherSide=false) {
    const gif=url(e,'gif'), board=url(e,'storyboard');
    const pose=(otherSide&&e.holdPoseOther)||e.holdPose;
    const hold=pose&&!overrides.has(e.id+':gif')?'./'+pose:'';
    const showingHold=Boolean(guided&&hold&&!transition&&!e.loopWithHold);
    return `<div><div class="frame"><img data-demonstration src="${esc(showingHold?hold:gif)}" alt="${esc(e.name)} ${showingHold?'hold position':'demonstration'}"></div>
      ${hold?`<button type="button" class="secondary demo-control" data-action="toggle-demo" data-gif="${esc(gif)}" data-hold="${esc(hold)}" data-hold-delay="${e.holdAfterMs??''}" data-showing="${showingHold?'hold':'gif'}">${showingHold?'Play demonstration':'Show hold position'}</button>`:''}</div>
      <div><div class="movement ${e.holdPose?'hold':''}">${esc(e.movement)} · ${esc(e.pace)}</div><h2>${esc(e.name)}</h2>
      <h3>How to do it</h3>${e.setup?`<p>${esc(e.setup)}</p>`: ''}<ol class="steps">${e.steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol>
      <p><strong>Technique cue</strong><br>${esc(e.cue)}</p><p><strong>Why it helps in basketball</strong><br>${esc(e.benefit)}</p>
      ${board ? `<details><summary>Storyboard</summary><button type="button" class="board" data-action="open-storyboard" aria-haspopup="dialog" aria-label="Enlarge ${esc(e.name)} storyboard"><img src="${esc(board)}" alt="" loading="lazy"><span>Enlarge storyboard</span></button></details>` : '<p class="muted">Storyboard pending</p>'}</div>`;
  }

  function sessionPage(s) {
    const {checked,runs}=completion(progress()[s.id]);
    if (state?.id !== s.id) state=null;
    if (state?.done) return `<a class="back" href="#sessions">All sessions</a><section class="panel"><h1>Session complete</h1><p>${esc(s.name)}</p>${state.runs?`<p class="run-count">${runLabel(state.runs)}</p>`: ''}<div class="actions">${btn('Redo session','start')}<a class="primary" href="#sessions">Back to sessions</a></div></section>`;
    if (!state) return `<a class="back" href="#sessions">All sessions</a><p class="meta">Session ${s.id}</p><h1>${esc(s.name)}</h1>${safety}
      <dl class="session-stats"><div><dt>Total time</dt><dd>${duration(s.seconds)}</dd><small>Includes transitions</small></div><div><dt>Exercises</dt><dd>${s.ids.length}</dd></div></dl>
      <p>${esc(s.description)}</p><p><strong>Focus</strong> ${esc(s.focus)}</p>
      <div class="actions">${btn(checked||runs?'Redo session':'Start session','start','primary')}${btn('Save session for offline','offline')}${audioButton()}</div>
      <label class="completion"><input type="checkbox" data-complete="${s.id}" ${checked?'checked':''}> Mark session complete</label>
      ${runs?`<p class="run-count">${runLabel(runs)}</p>`:''}<p class="status" role="status"></p>
      <h2>Exercise order</h2>${s.ids.map((id,i)=>{
        const e=byId.get(id);
        return `<details class="session-exercise"><summary><span>${i+1}. ${esc(e.name)}</span><span class="meta">${fmt(s.exerciseSeconds[i])}</span></summary>
          <div class="exercise-preview"><img src="${esc(url(e,'gif'))}" alt="${esc(e.name)} demonstration" loading="lazy">
          <div><p><strong>${esc(e.pace)}</strong></p><p>${esc(e.instruction)}</p><p>${esc(e.benefit)}</p><a href="#exercise/${id}">View exercise guide</a></div></div></details>`;
      }).join('')}`;
    const phase=state.phases[state.phase], index=phase.index;
    const e=byId.get(s.ids[index]);
    if(phase.ready) return `<div class="sectionHead"><div><p class="meta">Session ${s.id}</p><h2>${esc(s.name)}</h2></div>${btn('Close session','close')}</div>
      <section class="ready-countdown" aria-label="Session starting countdown"><h1>Ready</h1><div class="clock" aria-label="Seconds until first exercise">${state.remaining}</div><p>First exercise · ${esc(e.name)}</p></section>
      <div class="actions">${btn(state.end?'Pause timer':'Resume timer','pause')}${audioButton()}${btn('Start exercise now','next')}</div>${safetyDisclosure}<p class="status" role="status"></p>`;
    const previous=index>0;
    return `<div class="sectionHead"><div><p class="meta">Session ${s.id} · Exercise ${index+1} of ${s.ids.length}</p><h2>${esc(s.name)}</h2></div>${btn('Close session','close')}</div>
      <section class="timer-bar"><div><strong>${esc(phase.label)}</strong><div class="clock" aria-label="Current interval time remaining">${phase.countdown?state.remaining:fmt(state.remaining)}</div></div><div><span class="meta">Session time left</span><div class="session-clock">${fmt(sessionRemaining(state))}</div></div><div class="actions timer-actions">${btn(state.end?'Pause':'Resume','pause')}${audioButton()}${btn('Restart','start')}${!phase.transition&&audio&&'speechSynthesis' in window?btn('Hear cue','cue'):''}</div></section>
      ${safetyDisclosure}<progress class="progress" max="${s.ids.length}" value="${index+1}" aria-label="Exercise progress"></progress>
      ${phase.transition?`<p class="transition" role="status">Next up · ${esc(byId.get(s.ids[index+1]).name)}</p>`:''}
      <section class="panel player">${media(phase.transition?byId.get(s.ids[index+1]):e,true,phase.transition,phase.label==='Other side')}</section><div class="actions">
      ${previous?btn('Previous exercise','prev'):''}${btn(phase.transition?'Start next exercise':index===s.ids.length-1?'Finish session':'Next exercise','next','primary')}</div><p class="status" role="status"></p>`;
  }

  function exerciseList() {
    const query=app.querySelector('#search').value.trim().toLowerCase();
    const type=app.querySelector('#movement-filter').value;
    const matches=exercises.filter(e=>(!query||(e.id+' '+e.name).toLowerCase().includes(query))&&(!type||(byId.get(e.aliasOf)||e).movement===type));
    app.querySelector('#results').innerHTML=matches.length ? matches.map(e=>{
      const target=byId.get(e.aliasOf)||e;
      const detail=e.aliasOf?`Opens ${target.id} · ${target.name}`:`${target.movement} · ${target.pace}`;
      return `<a class="row" href="#exercise/${target.id}"><span><strong>${esc(e.name)}</strong> <small class="meta">${e.id}</small></span><span class="meta">${esc(detail)}</span></a>`;
    }).join('') : '<p>No exercises match.</p>';
  }
  function exercisePage(e) {
    const index=canonicalExercises.indexOf(e);
    const adjacent=(exercise,label)=>exercise
      ? `<a class="secondary" href="#exercise/${exercise.id}">${label}</a>`
      : `<button class="secondary" type="button" disabled>${label}</button>`;
    return `<nav class="actions exercise-navigation" aria-label="Exercise navigation">
      ${adjacent(canonicalExercises[index-1],'Previous exercise')}
      <a class="secondary" href="#library">Exercise library</a>
      ${adjacent(canonicalExercises[index+1],'Next exercise')}
    </nav><p class="meta">${e.id}</p><section class="panel player">${media(e)}</section>
      <details class="panel asset-controls"><summary>Update exercise media</summary><p class="muted">Changes are saved on this device. Export a backup from Settings to transfer them.</p>
      ${['gif','storyboard'].map(kind=>`<div class="editor"><label>${kind==='gif'?'Upload replacement GIF':'Upload storyboard'} <input type="file" name="${kind}" data-exercise="${e.id}" accept="${kind==='gif'?'image/gif':'image/png,image/jpeg,image/webp'}"></label>${overrides.has(e.id+':'+kind)?btn(kind==='gif'?'Restore bundled GIF':'Remove local storyboard','reset-'+kind):''}</div>`).join('')}</details><p class="status" role="status"></p>`;
  }
  function settings() {
    return `<h1>Settings</h1><section class="panel"><h2>Install the app</h2><p>On iPhone or iPad, open this page in Safari and choose Share → Add to Home Screen. On other browsers, use the install option in the browser menu when available.</p>${installPrompt?btn('Install app','install','primary'):''}</section><section class="panel"><h2>Media backups</h2><p>${overrides.size} local media updates. Backups carry your replacement GIFs and storyboards to another device. Import merges updates by exercise and media type.</p>${btn('Export media backup','export')}<label>Import media backup <input type="file" name="backup" accept=".json,application/json"></label><p class="status" role="status"></p></section>`;
  }

  function render() {
    renderVersion++;
    clearInterval(timer);
    clearTimeout(demoTimer);
    while (blobURLs.length) URL.revokeObjectURL(blobURLs.pop());
    const [page,key] = (location.hash.slice(1)||'sessions').split('/');
    for(const a of document.querySelectorAll('.bar nav a')) {
      const section = page==='exercise'?'library':page==='session'?'sessions':page;
      if (a.hash==='#'+section) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
    }
    const session=sessions.find(s=>String(s.id)===key);
    const entry=byId.get(key);
    const exercise=byId.get(entry?.aliasOf)||entry;
    if(page==='exercise' && entry?.aliasOf) {
      history.replaceState(null,'','#exercise/'+exercise.id);
    }
    if(page!=='session' && state?.done) state=null;
    if(page!=='session' && state?.end) { refreshTime();state.end=null;window.speechSynthesis?.cancel(); }
    if(page==='session' && session) app.innerHTML=sessionPage(session);
    else if(page==='exercise' && exercise) app.innerHTML=exercisePage(exercise);
    else if(page==='library') {
      const types=[...new Set(canonicalExercises.map(e=>e.movement))];
      app.innerHTML=`<h1>Exercise library</h1><div class="actions"><label>Search by exercise name or ID <input class="search" id="search" type="search"></label><label>Movement type <select id="movement-filter"><option value="">All movement types</option>${types.map(t=>`<option>${esc(t)}</option>`).join('')}</select></label></div><div id="results"></div>`;
      exerciseList();
    }
    else if(page==='settings') app.innerHTML=settings();
    else app.innerHTML=sessionList();
    if(page==='session' && state?.id===session?.id && state.end) timer=setInterval(tick,200);
  }
  function refreshTime() {
    if (!state?.end) return;
    state.remaining=Math.max(0,Math.ceil((state.end-Date.now())/1000));
  }
  function finish() {
    state.end=null;
    state.done=true;
    let failure;
    try {state.runs=setComplete(state.id,true,true);} catch(error) {failure=error;}
    speak('Session complete.');
    render();
    if(failure) app.querySelector('.panel').append(document.createTextNode(failure.message));
  }
  function announceExercise(phase, replay=false) {
    if(phase.ready||phase.transition) return;
    const session=sessions.find(s=>s.id===state.id);
    const exercise=byId.get(session.ids[phase.index]);
    if(replay) {
      speak(exercise.cue);
    } else if(state.announcedIndex!==phase.index) {
      const movement=exercise.sequence?phase.label+'. ':'';
      if(speak(`${exercise.name}. ${movement}${exercise.cue}`)) state.announcedIndex=phase.index;
    } else if(phase.label==='Other side'||exercise.sequence?.[1]===phase.label) {
      speak(phase.label==='Other side'?'Change sides.':phase.label+'.');
    }
  }
  function selectPhase(index, running) {
    if(index<0) return;
    if(index>=state.phases.length) { finish(); return; }
    state.phase=index;
    const phase=state.phases[index];
    state.remaining=phase.seconds;
    state.end=running?Date.now()+state.remaining*1000:null;
    if(running) {
      if(phase.countdown) countSound(state.remaining);
      else announceExercise(phase);
    }
    render();
  }
  function tick() {
    const previous=state.remaining;
    refreshTime();
    if(!state.remaining) {selectPhase(state.phase+1,true);return;}
    const count=countdownNumber(state.phases,state.phase,state.remaining);
    if(count!==null&&previous!==state.remaining) countSound(count);
    const clock=app.querySelector('.clock');
    clock.textContent=count??fmt(state.remaining);
    clock.classList.toggle('final-count',count!==null);
    const sessionClock=app.querySelector('.session-clock');
    if(sessionClock) sessionClock.textContent=fmt(sessionRemaining(state));
  }

  async function openDB() {
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('bulleen-mobility-media',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('media',{keyPath:'key'});
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>resolve(req.result);
    });
  }
  function readDB() {
    return new Promise((resolve,reject)=>{
      const req=database.transaction('media').objectStore('media').getAll();
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function writeDB(entries,remove=null) {
    if(!database) throw Error('Local storage is unavailable in this browser.');
    await new Promise((resolve,reject)=>{
      const tx=database.transaction('media','readwrite');
      const store=tx.objectStore('media');
      if(remove) store.delete(remove);
      for(const entry of entries) store.put(entry);
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error || Error('Changes could not be saved.'));
    });
    if(remove) overrides.delete(remove);
    for(const entry of entries) overrides.set(entry.key,entry);
  }
  async function validate(id,kind,file) {
    if(!byId.has(id)||!['gif','storyboard'].includes(kind)) throw Error('Unknown exercise or media type.');
    if(!file.size||file.size>15*1024*1024) throw Error('Choose a file smaller than 15 MB.');
    const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());
    const tag=(start,end)=>String.fromCharCode(...bytes.slice(start,end));
    const type=tag(0,6)==='GIF89a'||tag(0,6)==='GIF87a'?'image/gif':bytes[0]===137&&tag(1,4)==='PNG'?'image/png':bytes[0]===255&&bytes[1]===216?'image/jpeg':tag(0,4)==='RIFF'&&tag(8,12)==='WEBP'?'image/webp':'';
    if(kind==='gif'?type!=='image/gif':!['image/png','image/jpeg','image/webp'].includes(type)) throw Error('The file contents do not match this media type.');
    const blob=file.slice(0,file.size,type);
    const link=URL.createObjectURL(blob);
    try {
      const image=new Image();
      image.src=link;
      await image.decode();
    } catch { throw Error('This image could not be read.'); }
    finally { URL.revokeObjectURL(link); }
    return {key:id+':'+kind,blob,name:file.name||id};
  }
  async function saveOffline(s) {
    if(!navigator.serviceWorker?.controller) throw Error('Offline access is getting ready. Reload once and try again.');
    const paths=s.ids.flatMap(id=>{
      const e=byId.get(id);
      return [e.gif,e.storyboard,e.holdPose,e.holdPoseOther].filter(Boolean);
    });
    await new Promise((resolve,reject)=>{
      const channel=new MessageChannel();
      const timeout=setTimeout(()=>reject(Error('Offline download timed out. Try again online.')),120000);
      channel.port1.onmessage=({data})=>{clearTimeout(timeout);data.ok?resolve():reject(Error('Some media could not be saved. Try again online.'));};
      navigator.serviceWorker.controller.postMessage({type:'save',paths},[channel.port2]);
    });
  }
  const fileAsData = blob => new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
  async function exportBackup() {
    const entries=await Promise.all([...overrides.values()].map(async ({key,name,blob})=>({key,name,data:await fileAsData(blob)})));
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,entries})],{type:'application/json'}));
    link.download='bulleen-mobility-media.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  app.addEventListener('input',e=>{
    if(e.target.id==='search') exerciseList();
    if(e.target.id==='session-search') app.querySelector('#session-results').innerHTML=sessionCards(e.target.value);
  });
  app.addEventListener('change',async e=>{
    const input=e.target;
    if(input.id==='movement-filter') {exerciseList();return;}
    if(input.dataset.complete) {
      try {setComplete(Number(input.dataset.complete),input.checked);}
      catch(error) {input.checked=!input.checked;alert(error.message);return;}
      if(app.querySelector('#session-results')) {
        input.closest('.session-card').classList.toggle('completed-card',input.checked);
        const {count,next,label}=homeProgress(progress());
        app.querySelector('.sectionHead .meta').textContent=`${count} / ${sessions.length} completed`;
        const start=app.querySelector('#home-start');
        start.textContent=label;
        start.href='#session/'+next.id;
      }
      return;
    }
    const file=input.files?.[0];
    if(!file) return;
    input.disabled=true;
    const version=renderVersion;
    try {
      if(input.name==='backup') {
        if(file.size>200*1024*1024) throw Error('Backup is too large.');
        const backup=JSON.parse(await file.text());
        if(backup.version!==1||!Array.isArray(backup.entries)||backup.entries.length>162) throw Error('Choose a Bulleen Mobility media backup.');
        const entries=[];
        const keys=new Set();
        for(const record of backup.entries) {
          if(typeof record.key!=='string'||typeof record.data!=='string'||!/^data:image\/(gif|png|jpeg|webp);base64,/.test(record.data)||keys.has(record.key)) throw Error('Backup contains an invalid or duplicate entry.');
          const [id,kind]=record.key.split(':');
          if(record.key!==id+':'+kind) throw Error('Backup contains an invalid key.');
          keys.add(record.key);
          const blob=await fetch(record.data).then(r=>r.blob());
          entries.push(await validate(id,kind,new File([blob],record.name||id)));
        }
        await writeDB(entries);
        if(version===renderVersion) {render();tell('Media backup imported.');}
      } else {
        await writeDB([await validate(input.dataset.exercise,input.name,file)]);
        if(version===renderVersion) {render();app.querySelector('.asset-controls').open=true;tell('Media saved on this device.');}
      }
    } catch(error) { if(version===renderVersion) tell(error.message); }
    finally {input.disabled=false;input.value='';}
  });
  viewer.addEventListener('click',e=>{if(e.target===viewer) viewer.close();});
  zoom.addEventListener('click',()=>{
    const actual=viewer.classList.toggle('actual-size');
    zoom.textContent=actual?'Fit to screen':'Actual size';
  });
  viewer.addEventListener('close',()=>{
    enlarged.removeAttribute('src');
    if(pausedForViewer && pausedForViewer===state && location.hash==='#session/'+state.id) {
      state.end=Date.now()+state.remaining*1000;
      timer=setInterval(tick,200);
      tick();
    }
    pausedForViewer=null;
  });
  app.addEventListener('click',async e=>{
    const button=e.target.closest('[data-action]');
    if(!button) return;
    const action=button.dataset.action;
    const [page,key]=location.hash.slice(1).split('/');
    const s=page==='session'?sessions.find(x=>String(x.id)===key):null;
    const version=renderVersion;
    try {
      if(action==='open-storyboard') {
        const triggerImage=button.querySelector('img');
        enlarged.src=triggerImage.currentSrc||triggerImage.src;
        enlarged.alt=button.getAttribute('aria-label').replace(/^Enlarge /,'');
        viewer.classList.remove('actual-size');
        zoom.textContent='Actual size';
        viewer.showModal();
        viewer.querySelector('.storyboard-canvas').scrollTo(0,0);
        if(state?.end) {
          refreshTime();
          state.end=null;
          pausedForViewer=state;
          clearInterval(timer);
          window.speechSynthesis?.cancel();
        }
      } else if(action==='start') {
        claimAudio();
        readyAudio();
        state={id:s.id,phases:buildTimeline(s,byId),phase:0,remaining:0,end:null,done:false};
        selectPhase(0,true);
      } else if(action==='close') {
        refreshTime();
        state.end=null;
        window.speechSynthesis?.cancel();
        location.hash='sessions';
      } else if(action==='audio') {
        audio=!audio;
        button.textContent=audio?'Audio on':'Audio off';
        button.setAttribute('aria-pressed',String(audio));
        try {localStorage.setItem('boomers-audio',audio?'on':'off');} catch {}
        if(audio) {
          if(state?.end) claimAudio();
          readyAudio();
          if(state?.end) {
            state.announcedIndex=null;
            announceExercise(state.phases[state.phase]);
          }
        } else window.speechSynthesis?.cancel();
        render();
        app.querySelector('[data-action=audio]')?.focus();
      } else if(action==='cue') {
        claimAudio();
        announceExercise(state.phases[state.phase],true);
      } else if(action==='toggle-demo') {
        clearTimeout(demoTimer);
        const img=app.querySelector('[data-demonstration]');
        const show = hold => {
          img.src=hold?button.dataset.hold:button.dataset.gif;
          img.alt=img.alt.replace(/demonstration$|hold position$/,hold?'hold position':'demonstration');
          button.dataset.showing=hold?'hold':'gif';
          button.textContent=hold?'Play demonstration':'Show hold position';
        };
        const showHold=button.dataset.showing==='gif';
        show(showHold);
        if(!showHold && button.dataset.holdDelay) {
          const pauseAtPose=()=>{if(version===renderVersion) demoTimer=setTimeout(()=>show(true),Number(button.dataset.holdDelay));};
          if(img.complete) pauseAtPose(); else img.addEventListener('load',pauseAtPose,{once:true});
        }
      } else if(action==='pause') {
        if(state.end) {refreshTime();state.end=null;window.speechSynthesis?.cancel();}
        else {
          claimAudio();
          readyAudio();
          state.end=Date.now()+state.remaining*1000;
          if(state.announcedIndex!==state.phases[state.phase].index) announceExercise(state.phases[state.phase]);
        }
        render();
      } else if(action==='next' || action==='prev') {
        const phase=state.phases[state.phase];
        if(action==='next'&&phase.ready) {
          selectPhase(state.phase+1,Boolean(state.end));
        } else {
          const index=phase.index+(action==='next'?1:-1);
          const next=state.phases.findIndex(p=>p.index===index&&!p.transition&&!p.ready);
          state.announcedIndex=null;
          selectPhase(next<0?state.phases.length:next,Boolean(state.end));
        }
      } else if(action==='offline') {
        button.disabled=true;tell('Saving session…');
        await saveOffline(s);
        if(version===renderVersion) tell('Session saved for offline use.');
      } else if(action==='export') {
        await exportBackup();
      } else if(action==='install' && installPrompt) {
        await installPrompt.prompt();
        installPrompt=null;
        render();
      } else if(action.startsWith('reset-')) {
        await writeDB([],key+':'+action.slice(6));
        if(version===renderVersion) {render();app.querySelector('.asset-controls').open=true;tell('Local media update removed.');}
      }
    } catch(error) {if(version===renderVersion) tell(error.message);}
    finally {if(action==='offline')button.disabled=false;}
  });
  window.addEventListener('storage',event=>{
    if(event.key===audioOwnerKey&&event.newValue!==tabId) yieldAudio();
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden') yieldAudio();
  });
  window.addEventListener('hashchange', () => {
    if (viewer.open) {
      pausedForViewer = null;
      viewer.close();
    }
    render();
    window.scrollTo(0, 0);
    const heading = app.querySelector('h1, h2');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({preventScroll: true});
    }
  });
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;if(location.hash==='#settings')render();});
  setupUpdates(() => state && !state.done && location.hash === '#session/' + state.id, () => viewer.open);
  render();
  openDB().then(db=>{database=db;return readDB();}).then(entries=>{
    for(const item of entries) overrides.set(item.key,item);
    if(entries.length) render();
  }).catch(console.error);
}


function setupUpdates(hasUnfinishedSession, storyboardOpen) {
  const worker = navigator.serviceWorker;
  const status = document.querySelector('#refresh-status');
  let controlled = Boolean(worker?.controller);
  let updateReady = false;
  let checkInFlight;
  let noticeTimeout;
  let pullStart;
  let reloading = false;

  function showNotice(message, dismiss = false) {
    clearTimeout(noticeTimeout);
    status.textContent = message;
    if (dismiss) noticeTimeout = setTimeout(() => { status.textContent = ''; }, 3000);
  }

  function reloadWhenSafe(requested = false) {
    if (reloading || (!requested && !updateReady) || document.hidden ||
        hasUnfinishedSession() || storyboardOpen()) return;
    reloading = true;
    location.reload();
  }

  worker?.addEventListener('controllerchange', () => {
    // First installation already controls the version loaded on this page.
    if (controlled) updateReady = true;
    controlled = Boolean(worker.controller);
    reloadWhenSafe();
  });

  const registration = worker?.register('./sw.js', {updateViaCache: 'none'});
  registration?.catch(console.debug);
  async function checkForUpdate() {
    if (!registration || !navigator.onLine) return;
    if (!checkInFlight) {
      checkInFlight = registration.then(reg => reg.update())
        .finally(() => { checkInFlight = null; });
    }
    return checkInFlight;
  }

  function checkAutomatically() {
    if (document.hidden) return;
    reloadWhenSafe();
    checkForUpdate().catch(console.debug);
  }

  checkAutomatically();
  window.addEventListener('pageshow', checkAutomatically);
  window.addEventListener('online', checkAutomatically);
  window.addEventListener('hashchange', () => reloadWhenSafe());
  document.addEventListener('visibilitychange', checkAutomatically);
  document.querySelector('#storyboard-viewer').addEventListener('close', () => reloadWhenSafe());
  setInterval(checkAutomatically, 15 * 60 * 1000);

  async function refresh() {
    if (hasUnfinishedSession()) {
      showNotice('Finish or close your session before refreshing.', true);
      return;
    }
    if (!navigator.onLine) {
      showNotice('You’re offline. Refresh when you’re back online.', true);
      return;
    }
    showNotice('Checking for updates…');
    try {
      const reg = await checkForUpdate();
      // The new worker activates itself. Reload once it controls the page.
      if (reg?.installing || reg?.waiting) {
        showNotice('Downloading update…', true);
      } else {
        reloadWhenSafe(true);
        if (!reloading) showNotice('Refresh after your session.', true);
      }
    } catch {
      showNotice('Couldn’t check for updates. Try again shortly.', true);
    }
  }

  // Use the custom gesture in the installed app. Mobile browsers can keep
  // their own refresh gesture where supported.
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!standalone) return;

  document.documentElement.classList.add('installed-app');
  window.addEventListener('touchstart', event => {
    const target = event.target;
    pullStart = null;
    if (event.touches.length !== 1 || window.scrollY > 0 || storyboardOpen() ||
        target.closest('button, a, input, select, textarea, summary, [contenteditable]')) return;
    const touch = event.touches[0];
    pullStart = {id: touch.identifier, x: touch.clientX, y: touch.clientY};
  }, {passive: true});

  window.addEventListener('touchend', event => {
    const start = pullStart;
    pullStart = null;
    if (!start || window.scrollY > 0 || storyboardOpen()) return;
    const touch = Array.from(event.changedTouches).find(t => t.identifier === start.id);
    if (touch && touch.clientY - start.y >= 75 &&
        touch.clientY - start.y > 1.5 * Math.abs(touch.clientX - start.x)) void refresh();
  }, {passive: true});

  window.addEventListener('touchcancel', () => { pullStart = null; }, {passive: true});
}
