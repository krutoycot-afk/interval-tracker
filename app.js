(function(){
  'use strict';

  const KEY = 'freq_tracker_v9';
  const LEGACY_KEY = 'freq_tracker_v8';
  const GOAL_KEY = 'freq_goal_v9';
  const THEME_KEY = 'freq_theme_v9';
  const NOTIFY_KEY = 'freq_last_notified_v9';
  const NOTIFY_CFG = 'freq_notify_cfg_v9';
  const OWNER_PWD_KEY = 'freq_owner_pwd_v8';
  const MODE_KEY = 'freq_mode_session_v8';

  const GOALS = [
    {label:'1–2 дн', min:1, max:2,
     hint:'<b>1–2 дня:</b> лучше для подвижности и целостности ДНК спермы; концентрация ниже.'},
    {label:'2–3 дн', min:2, max:3,
     hint:'<b>2–3 дня:</b> баланс количества и качества; оптимально для фертильности.'},
    {label:'3–4 дн', min:3, max:4,
     hint:'<b>3–4 дня:</b> максимальная концентрация, но выше фрагментация ДНК и ниже подвижность.'}
  ];
  const COLORS = {accent:'#4f8cff', good:'#3ddc97', warn:'#ffb347', bad:'#ff5c7a'};
  const DOW_NAMES = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];

  function uid(){ return 'e_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,7); }
  function startOfWeek(d){const x=new Date(d);const day=(x.getDay()+6)%7;x.setDate(x.getDate()-day);x.setHours(0,0,0,0);return x;}
  function startOfDay(d){const x=new Date(d);x.setHours(0,0,0,0);return x;}
  function fmt(d){return d.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'});}
  function sameDay(a,b){return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();}
  function isoDate(d){const x=new Date(d);const y=x.getFullYear();const m=String(x.getMonth()+1).padStart(2,'0');const day=String(x.getDate()).padStart(2,'0');return `${y}-${m}-${day}`;}
  function daysBetween(a,b){return Math.round((startOfDay(b)-startOfDay(a))/86400000);}
  function escapeHtml(s){if(s==null)return '';return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

  let toastTimer=null;
  function toast(msg){
    const t=document.getElementById('toast');
    if(!t)return;
    t.textContent=msg;
    t.classList.add('show');
    if(toastTimer)clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>t.classList.remove('show'),2000);
  }

  // ============================================================
  // РЕЖИМ (ЗАЩИТА ОТ СЛУЧАЙНЫХ ПРАВОК)
  // ============================================================
  let mode = 'viewer';
  function isOwner(){ return mode === 'owner'; }

  const authScreen   = document.getElementById('authScreen');
  const authChoose   = document.getElementById('authChoose');
  const authOwnerBtn = document.getElementById('authOwner');
  const authViewerBtn= document.getElementById('authViewer');
  const authPwdWrap  = document.getElementById('authPwdWrap');
  const authSetup    = document.getElementById('authSetup');
  const authErr      = document.getElementById('authErr');
  const authSetupErr = document.getElementById('authSetupErr');
  const appRoot      = document.getElementById('appRoot');
  const modeBadge    = document.getElementById('modeBadge');

  function hasOwnerPwd(){
    try{ return !!localStorage.getItem(OWNER_PWD_KEY); }catch(e){ return false; }
  }
  function showAuth(){
    authScreen.classList.add('show');
    appRoot.style.display = 'none';
    authChoose.style.display = '';
    authPwdWrap.style.display = 'none';
    authSetup.style.display = 'none';
    authErr.textContent = '';
    authSetupErr.textContent = '';
  }
  function showApp(){
    authScreen.classList.remove('show');
    appRoot.style.display = '';
    applyMode();
    render();
    handleActionParam();
  }
  function enterMode(m){
    mode = m;
    try{ sessionStorage.setItem(MODE_KEY, m); }catch(e){}
    showApp();
  }
  function applyMode(){
    const owner = isOwner();
    modeBadge.textContent = owner ? 'владелец' : 'наблюдатель';
    modeBadge.className = 'mode-badge' + (owner ? ' owner' : '');
    ['btnAdd','btnClear','btnResetWeek','syncPush','btnImport'].forEach(id=>{
      const el = document.getElementById(id);
      if(el) el.style.display = owner ? '' : 'none';
    });
    if(!owner){
      const modal = document.getElementById('modal');
      if(modal) modal.classList.remove('open');
    }
  }

  authOwnerBtn.onclick = ()=>{
    authChoose.style.display = 'none';
    if(hasOwnerPwd()){
      authPwdWrap.style.display = 'block';
      document.getElementById('authPwd').value = '';
      authErr.textContent = '';
      document.getElementById('authPwd').focus();
    } else {
      authSetup.style.display = 'block';
      document.getElementById('authNewPwd').value = '';
      document.getElementById('authNewPwd2').value = '';
      authSetupErr.textContent = '';
      document.getElementById('authNewPwd').focus();
    }
  };
  authViewerBtn.onclick = ()=> enterMode('viewer');
  document.getElementById('authPwdBack').onclick = ()=>{ authPwdWrap.style.display='none'; authChoose.style.display=''; authErr.textContent=''; };
  document.getElementById('authSetupBack').onclick = ()=>{ authSetup.style.display='none'; authChoose.style.display=''; authSetupErr.textContent=''; };
  document.getElementById('authOk').onclick = ()=>{
    const p = document.getElementById('authPwd').value;
    let stored = null;
    try{ stored = localStorage.getItem(OWNER_PWD_KEY); }catch(e){}
    if(stored && p === stored) enterMode('owner');
    else authErr.textContent = 'Неверный пароль';
  };
  document.getElementById('authSetOk').onclick = ()=>{
    const p1 = document.getElementById('authNewPwd').value;
    const p2 = document.getElementById('authNewPwd2').value;
    if(p1.length < 4){ authSetupErr.textContent = 'Минимум 4 символа'; return; }
    if(p1 !== p2){ authSetupErr.textContent = 'Пароли не совпадают'; return; }
    try{ localStorage.setItem(OWNER_PWD_KEY, p1); }
    catch(e){ authSetupErr.textContent = 'Не удалось сохранить пароль'; return; }
    enterMode('owner');
  };
  document.getElementById('btnLogout').onclick = ()=>{
    try{ sessionStorage.removeItem(MODE_KEY); }catch(e){}
    mode = 'viewer';
    const modal = document.getElementById('modal');
    if(modal) modal.classList.remove('open');
    showAuth();
  };

  // ============================================================
  // ДАННЫЕ
  // ============================================================
  let state = { entries: [], tombstones: {}, goalIdx: 1, goalUpdatedAt: 0 };

  function normalizeEntries(arr){
    if(!Array.isArray(arr)) return [];
    return arr
      .filter(e => e && e.date && !isNaN(new Date(e.date).getTime()))
      .map(e => ({
        id: e.id || uid(),
        date: new Date(e.date).toISOString(),
        note: e.note || '',
        updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : Date.parse(e.date) || 0
      }));
  }

  function loadLocal(){
    try{
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if(raw && typeof raw === 'object'){
        state.entries = normalizeEntries(raw.entries);
        state.tombstones = (raw.tombstones && typeof raw.tombstones === 'object') ? raw.tombstones : {};
        state.goalUpdatedAt = typeof raw.goalUpdatedAt === 'number' ? raw.goalUpdatedAt : 0;
      } else {
        const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
        if(Array.isArray(legacy)) state.entries = normalizeEntries(legacy);
      }
    }catch(e){ state.entries = []; state.tombstones = {}; }

    let g = parseInt(localStorage.getItem(GOAL_KEY) || '1', 10);
    if(isNaN(g) || !GOALS[g]) g = 1;
    state.goalIdx = g;
  }
  loadLocal();

  let notifyCfg = {late:true, early:false, sched:false, time:'20:00'};
  try{
    const raw = JSON.parse(localStorage.getItem(NOTIFY_CFG) || 'null');
    if(raw && typeof raw === 'object') notifyCfg = Object.assign(notifyCfg, raw);
  }catch(e){}

  let histFilter = 'all';
  let histPage = 0;
  const PAGE_SIZE = 10;

  function save(opts){
    const skipSync = opts && opts.skipSync;
    try{
      localStorage.setItem(KEY, JSON.stringify({
        version: 9,
        entries: state.entries,
        tombstones: state.tombstones,
        goalIdx: state.goalIdx,
        goalUpdatedAt: state.goalUpdatedAt
      }));
      localStorage.setItem(GOAL_KEY, String(state.goalIdx));
      localStorage.setItem(NOTIFY_CFG, JSON.stringify(notifyCfg));
    }catch(e){ toast('Не удалось сохранить'); }
    if(!skipSync && window.TrackerSync) window.TrackerSync.schedulePush();
  }
  function dates(){ return state.entries.map(e=>new Date(e.date)); }
  function goal(){ return GOALS[state.goalIdx]; }

  function deleteEntry(entry){
    const now = Date.now();
    state.entries = state.entries.filter(x => x.id !== entry.id);
    state.tombstones[entry.id] = now;
    save();
    render();
    toast('Удалено');
  }

  // ============================================================
  // ТЕМА
  // ============================================================
  function systemTheme(){
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
  }
  function applyTheme(t){
    const real = t==='auto' ? systemTheme() : t;
    document.documentElement.setAttribute('data-theme', real);
    const btn = document.getElementById('btnTheme');
    if(btn){
      btn.textContent = t==='auto' ? '🖥' : (real==='light' ? '☀️' : '🌙');
      btn.title = 'Тема: ' + (t==='auto'?'системная':(t==='light'?'светлая':'тёмная'));
    }
    try{ localStorage.setItem(THEME_KEY, t); }catch(e){}
  }
  let themeMode = 'auto';
  try{ themeMode = localStorage.getItem(THEME_KEY) || 'auto'; }catch(e){}
  applyTheme(themeMode);
  document.getElementById('btnTheme').onclick = ()=>{
    themeMode = themeMode==='auto' ? 'light' : (themeMode==='light' ? 'dark' : 'auto');
    applyTheme(themeMode);
  };
  if(window.matchMedia){
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const handler = ()=>{ if(themeMode==='auto') applyTheme('auto'); };
    if(mq.addEventListener) mq.addEventListener('change', handler);
    else if(mq.addListener) mq.addListener(handler);
  }

  // ============================================================
  // ЦЕЛИ И ИНТЕРВАЛЫ
  // ============================================================
  function renderGoalChips(){
    const row = document.getElementById('goalRow');
    if(!row) return;
    row.innerHTML = '';
    GOALS.forEach((g,i)=>{
      const el = document.createElement('div');
      el.className = 'goal-chip' + (i===state.goalIdx ? ' active' : '');
      el.textContent = g.label;
      el.onclick = ()=>{
        if(!isOwner()) return;
        state.goalIdx = i;
        state.goalUpdatedAt = Date.now();
        save(); renderGoalChips(); render();
      };
      row.appendChild(el);
    });
    const hintEl = document.getElementById('goalHint');
    if(hintEl) hintEl.innerHTML = goal().hint;
  }
  function computeIntervals(){
    const sorted = [...dates()].sort((a,b)=>a-b);
    const out = [];
    for(let i=1;i<sorted.length;i++) out.push({date:sorted[i], diff:daysBetween(sorted[i-1], sorted[i])});
    return out;
  }
  function classify(diff, g){ if(diff < g.min) return 'early'; if(diff > g.max) return 'late'; return 'in'; }

  // ============================================================
  // РЕНДЕР
  // ============================================================
  let calMonth = new Date(); calMonth.setDate(1); calMonth.setHours(0,0,0,0);

  function render(){
    const now = new Date();
    const allDates = dates();
    const sortedDesc = [...allDates].sort((a,b)=>b-a);
    const g = goal();

    const ring = document.getElementById('ringProgress');
    const C = 2*Math.PI*42;
    let daysSince = null;
    if(sortedDesc.length) daysSince = daysBetween(sortedDesc[0], now);
    const dsEl = document.getElementById('daysSince');
    const rv = document.getElementById('ringVal');
    if(daysSince === null){
      dsEl.innerHTML = '— <span class="unit">дн.</span>';
      rv.textContent = '—';
      ring.setAttribute('stroke-dashoffset', String(C));
      ring.setAttribute('stroke', COLORS.accent);
    } else {
      dsEl.innerHTML = `${daysSince} <span class="unit">дн.</span>`;
      rv.textContent = daysSince;
      const frac = Math.min(daysSince / g.max, 1);
      ring.setAttribute('stroke-dashoffset', String(C*(1-frac)));
      if(daysSince < g.min) ring.setAttribute('stroke', COLORS.warn);
      else if(daysSince <= g.max) ring.setAttribute('stroke', COLORS.good);
      else ring.setAttribute('stroke', COLORS.bad);
    }

    const nw = document.getElementById('nextWindow');
    if(sortedDesc.length){
      const last = startOfDay(sortedDesc[0]);
      const from = new Date(last); from.setDate(from.getDate()+g.min);
      const to = new Date(last); to.setDate(to.getDate()+g.max);
      nw.textContent = `Следующее окно: ${fmt(from)} — ${fmt(to)}`;
    } else nw.textContent = '';

    const st = document.getElementById('status');
    st.className = 'status';
    if(daysSince === null){ st.textContent = 'Отметьте первую эякуляцию, чтобы начать.'; }
    else if(daysSince < g.min){ st.classList.add('warn'); st.textContent = `Рано: прошло ${daysSince} дн., цель — ${g.min}–${g.max}. Подождите ещё ${g.min-daysSince} дн.`; }
    else if(daysSince <= g.max){ st.classList.add('good'); st.textContent = `В цели: прошло ${daysSince} дн. (${g.min}–${g.max}). Можно отмечать.`; }
    else { st.classList.add('bad'); st.textContent = `Давно: прошло ${daysSince} дн., верхняя граница ${g.max}. Пора отметить.`; }

    const ints = computeIntervals();
    const vals = ints.map(x=>x.diff);
    const avgEl = document.getElementById('avgInterval');
    const medEl = document.getElementById('medInterval');
    const pctEl = document.getElementById('inGoalPct');
    let earlyCnt=0, inCnt=0, lateCnt=0;
    if(vals.length){
      const avg = vals.reduce((a,b)=>a+b,0)/vals.length;
      avgEl.textContent = avg.toFixed(1) + ' дн';
      const sv = [...vals].sort((a,b)=>a-b);
      const mid = Math.floor(sv.length/2);
      const med = sv.length%2 ? sv[mid] : (sv[mid-1]+sv[mid])/2;
      medEl.textContent = med.toFixed(1) + ' дн';
      vals.forEach(v=>{
        const c = classify(v, g);
        if(c==='early') earlyCnt++;
        else if(c==='late') lateCnt++;
        else inCnt++;
      });
      pctEl.textContent = Math.round(inCnt/vals.length*100) + '%';
    } else { avgEl.textContent = '—'; medEl.textContent = '—'; pctEl.textContent = '—'; }
    document.getElementById('totalCount').textContent = allDates.length;

    const bd = document.getElementById('breakdown');
    if(vals.length){
      bd.innerHTML = `
        <div class="bd early"><span class="label">Рано</span><span class="n">${earlyCnt}</span></div>
        <div class="bd in"><span class="label">В цели</span><span class="n">${inCnt}</span></div>
        <div class="bd late"><span class="label">Поздно</span><span class="n">${lateCnt}</span></div>
      `;
    } else bd.innerHTML = '';

    const ws = startOfWeek(now);
    const we = new Date(ws); we.setDate(we.getDate()+7);
    const weekDates = allDates.filter(d=>d>=ws && d<we);
    document.getElementById('weekCount').innerHTML = `${weekDates.length} <span class="unit">/ 3</span>`;
    const grid = document.getElementById('weekGrid');
    grid.innerHTML = '';
    for(let i=0;i<7;i++){
      const day = new Date(ws); day.setDate(day.getDate()+i);
      const done = allDates.some(d=>sameDay(d, day));
      const today = sameDay(day, now);
      const el = document.createElement('div');
      el.className = 'day' + (done?' done':'') + (today?' today':'');
      el.innerHTML = `<span class="d">${DOW_NAMES[i]}</span><span class="dot"></span>`;
      grid.appendChild(el);
    }

    renderHistory(g);
    renderChart(ints, g);
    renderChartSince(allDates, g, now);
    renderCalendar(allDates, now, g, sortedDesc);
    renderDow(allDates);
    renderGoalChips();
    applyMode();
  }

  function renderHistory(g){
    const hist = document.getElementById('hist');
    hist.innerHTML = '';
    const sorted = [...state.entries].sort((a,b)=> new Date(b.date)-new Date(a.date));
    const asc = [...state.entries].sort((a,b)=> new Date(a.date)-new Date(b.date));
    const clsMap = new Map();
    for(let i=1;i<asc.length;i++){
      const diff = daysBetween(new Date(asc[i-1].date), new Date(asc[i].date));
      clsMap.set(asc[i].id, classify(diff, g));
    }
    let filtered = sorted;
    if(histFilter !== 'all') filtered = sorted.filter(e=> clsMap.get(e.id) === histFilter);
    if(!filtered.length){
      hist.innerHTML = '<div class="empty">Нет записей по фильтру.</div>';
      document.getElementById('pager').innerHTML = '';
      return;
    }
    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if(histPage >= pages) histPage = pages-1;
    if(histPage < 0) histPage = 0;
    const start = histPage * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    slice.forEach(e=>{
      const d = new Date(e.date);
      const item = document.createElement('div');
      item.className = 'hist-item';
      const wd = d.toLocaleDateString('ru-RU',{weekday:'short'});
      const c = clsMap.get(e.id);
      let tag = '';
      if(c === 'early') tag = ' <span style="color:var(--warn);font-size:11px">рано</span>';
      else if(c === 'late') tag = ' <span style="color:var(--bad);font-size:11px">поздно</span>';
      let html = `<span>${fmt(d)} · ${wd}${tag}`;
      if(e.note) html += `<div class="meta">${escapeHtml(e.note)}</div>`;
      html += `</span>`;
      item.innerHTML = html;

      if(isOwner()){
        const acts = document.createElement('div');
        acts.className = 'hist-actions';
        const edit = document.createElement('button');
        edit.className = 'act edit';
        edit.textContent = 'изм.';
        edit.onclick = ()=> openModal(e);
        const del = document.createElement('button');
        del.className = 'act del';
        del.textContent = 'удалить';
        del.onclick = ()=> deleteEntry(e);
        acts.appendChild(edit);
        acts.appendChild(del);
        item.appendChild(acts);
      }
      hist.appendChild(item);
    });

    const pager = document.getElementById('pager');
    pager.innerHTML = '';
    const prev = document.createElement('button');
    prev.className = 'btn-ghost'; prev.textContent = '‹';
    prev.disabled = histPage === 0;
    prev.onclick = ()=>{ if(histPage>0){ histPage--; renderHistory(g); } };
    const info = document.createElement('span');
    info.className = 'pinfo';
    info.textContent = `${histPage+1} / ${pages}`;
    const next = document.createElement('button');
    next.className = 'btn-ghost'; next.textContent = '›';
    next.disabled = histPage === pages-1;
    next.onclick = ()=>{ if(histPage<pages-1){ histPage++; renderHistory(g); } };
    pager.appendChild(prev); pager.appendChild(info); pager.appendChild(next);
  }

  document.querySelectorAll('#filters button').forEach(btn=>{
    btn.onclick = ()=>{
      histFilter = btn.dataset.f; histPage = 0;
      document.querySelectorAll('#filters button').forEach(b=>b.classList.toggle('active', b===btn));
      render();
    };
  });

  function renderChart(ints, g){
    const svg = document.getElementById('chart');
    const recent = ints.slice(-20);
    if(!recent.length){
      svg.innerHTML = `<text class="axis" x="160" y="75" text-anchor="middle">Нет данных для графика</text>`;
      return;
    }
    const W = 320, H = 140, padL = 22, padB = 18, padT = 8;
    const maxV = Math.max(g.max+2, ...recent.map(r=>r.diff), 5);
    const bw = (W - padL - 4) / recent.length - 3;
    const y1 = H - padB - (g.max/maxV)*(H-padT-padB);
    const y2 = H - padB - (g.min/maxV)*(H-padT-padB);
    let html = `<rect class="goal-band" x="${padL}" y="${y1}" width="${W-padL-4}" height="${Math.max(y2-y1,1)}"/>`;
    recent.forEach((r,i)=>{
      const x = padL + i*(bw+3) + 2;
      const h = (r.diff/maxV)*(H-padT-padB);
      const y = H - padB - h;
      let cls = 'bar';
      if(r.diff > g.max) cls += ' over';
      else if(r.diff < g.min) cls += ' under';
      html += `<rect class="${cls}" x="${x}" y="${y}" width="${bw}" height="${Math.max(h,1)}" rx="3"/>`;
      const lbl = r.date.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'});
      if(recent.length <= 12 || i%2===0)
        html += `<text class="axis" x="${x+bw/2}" y="${H-4}" text-anchor="middle">${lbl}</text>`;
    });
    svg.innerHTML = html;
  }

  function renderChartSince(allDates, g, now){
    const svg = document.getElementById('chartSince');
    if(!allDates.length){
      svg.innerHTML = `<text class="axis" x="160" y="75" text-anchor="middle">Нет данных</text>`;
      return;
    }
    const sorted = [...allDates].sort((a,b)=>a-b);
    const first = startOfDay(sorted[0]);
    const end = startOfDay(now);
    const totalDays = Math.min(90, daysBetween(first, end) + 1);
    const startDate = new Date(end); startDate.setDate(startDate.getDate() - totalDays + 1);
    const points = [];
    let last = null, idx = 0;
    for(let i=0;i<totalDays;i++){
      const d = new Date(startDate); d.setDate(d.getDate()+i);
      while(idx < sorted.length && startOfDay(sorted[idx]) <= d){ last = startOfDay(sorted[idx]); idx++; }
      points.push({d, v: last===null ? null : daysBetween(last, d)});
    }
    const W = 320, H = 140, padL = 22, padB = 18, padT = 8;
    const maxV = Math.max(g.max+2, ...points.map(p=>p.v||0), 5);
    const stepX = (W - padL - 4) / Math.max(points.length-1, 1);
    const y1 = H - padB - (g.max/maxV)*(H-padT-padB);
    const y2 = H - padB - (g.min/maxV)*(H-padT-padB);
    let html = `<rect class="goal-band" x="${padL}" y="${y1}" width="${W-padL-4}" height="${Math.max(y2-y1,1)}"/>`;
    let path = '', started = false;
    points.forEach((p,i)=>{
      if(p.v === null){ started = false; return; }
      const x = padL + i*stepX;
      const y = H - padB - (p.v/maxV)*(H-padT-padB);
      path += (started ? ' L ' : ' M ') + x.toFixed(1) + ' ' + y.toFixed(1);
      started = true;
    });
    if(path) html += `<path d="${path}" fill="none" stroke="${COLORS.accent}" stroke-width="1.5"/>`;
    points.forEach((p,i)=>{
      if(p.v === 0){
        const x = padL + i*stepX;
        const y = H - padB;
        html += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5" fill="${COLORS.accent}"/>`;
      }
    });
    if(points.length){
      const firstLbl = points[0].d.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'});
      const lastLbl = points[points.length-1].d.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'});
      html += `<text class="axis" x="${padL}" y="${H-4}" text-anchor="start">${firstLbl}</text>`;
      html += `<text class="axis" x="${W-4}" y="${H-4}" text-anchor="end">${lastLbl}</text>`;
    }
    svg.innerHTML = html;
  }

  function renderCalendar(allDates, now, g, sortedDesc){
    const y = calMonth.getFullYear(), m = calMonth.getMonth();
    document.getElementById('calTitle').textContent = calMonth.toLocaleDateString('ru-RU',{month:'long',year:'numeric'});
    const head = document.getElementById('calHead');
    head.innerHTML = DOW_NAMES.map(n=>`<div>${n}</div>`).join('');
    const first = new Date(y, m, 1);
    const firstDay = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(y, m+1, 0).getDate();
    const prevDays = new Date(y, m, 0).getDate();
    const total = Math.ceil((firstDay + daysInMonth) / 7) * 7;
    const forecast = new Set();
    let lastDay = null;
    if(sortedDesc.length){
      lastDay = startOfDay(sortedDesc[0]);
      for(let d=g.min; d<=g.max; d++){
        const f = new Date(lastDay); f.setDate(f.getDate()+d);
        forecast.add(isoDate(f));
      }
    }
    const todayStart = startOfDay(now);
    const cal = document.getElementById('cal');
    cal.innerHTML = '';
    for(let i=0;i<total;i++){
      const dayNum = i - firstDay + 1;
      let d, other = false;
      if(dayNum < 1){ d = new Date(y, m-1, prevDays + dayNum); other = true; }
      else if(dayNum > daysInMonth){ d = new Date(y, m+1, dayNum - daysInMonth); other = true; }
      else d = new Date(y, m, dayNum);
      const dayStart = startOfDay(d);
      const done = allDates.some(x=>sameDay(x, d));
      const today = sameDay(d, now);
      const fc = forecast.has(isoDate(d));
      const isPast = dayStart < todayStart;
      const isFutureOrToday = dayStart >= todayStart;
      const afterFirstMark = sortedDesc.length ? dayStart > startOfDay([...allDates].sort((a,b)=>a-b)[0]) : false;
      let cls = 'cd';
      if(other) cls += ' other';
      if(done) cls += ' done';
      if(today) cls += ' today';
      if(!done && !other){
        if(fc && isFutureOrToday) cls += ' forecast-soft';
        else if(isPast && afterFirstMark && (!lastDay || dayStart > lastDay)) cls += ' missed-soft';
      }
      const el = document.createElement('div');
      el.className = cls;
      el.textContent = d.getDate();
      cal.appendChild(el);
    }
  }
  document.getElementById('calPrev').onclick = ()=>{ calMonth.setMonth(calMonth.getMonth()-1); calMonth.setDate(1); render(); };
  document.getElementById('calNext').onclick = ()=>{ calMonth.setMonth(calMonth.getMonth()+1); calMonth.setDate(1); render(); };

  function renderDow(allDates){
    const counts = [0,0,0,0,0,0,0];
    allDates.forEach(d=>{ counts[(d.getDay()+6)%7]++; });
    const max = Math.max(...counts, 1);
    const dow = document.getElementById('dow');
    dow.innerHTML = '';
    counts.forEach((c,i)=>{
      const el = document.createElement('div');
      el.className = 'dw' + (c===max && c>0 ? ' best' : '');
      el.innerHTML = `<span class="n">${c}</span>${DOW_NAMES[i]}`;
      dow.appendChild(el);
    });
  }

  // ============================================================
  // МОДАЛКА (СОЗДАНИЕ / РЕДАКТИРОВАНИЕ)
  // ============================================================
  const modal = document.getElementById('modal');
  let editingId = null;

  function openModal(existing){
    if(!isOwner()) return;
    const d = document.getElementById('mDate');
    const noteEl = document.getElementById('mNote');
    const titleEl = document.getElementById('modalTitle');
    const okEl = document.getElementById('mOk');
    d.max = isoDate(new Date());
    if(existing && existing.id){
      editingId = existing.id;
      titleEl.textContent = 'Редактировать отметку';
      okEl.textContent = 'Сохранить';
      d.value = isoDate(new Date(existing.date));
      noteEl.value = existing.note || '';
    } else {
      editingId = null;
      titleEl.textContent = 'Новая отметка';
      okEl.textContent = 'Добавить';
      d.value = isoDate(new Date());
      noteEl.value = '';
    }
    modal.classList.add('open');
    d.focus();
  }
  function closeModal(){ editingId = null; modal.classList.remove('open'); }

  document.getElementById('btnAdd').onclick = ()=> openModal(null);
  document.getElementById('mCancel').onclick = closeModal;
  modal.addEventListener('click', e=>{ if(e.target===modal) closeModal(); });
  document.getElementById('mOk').onclick = ()=>{
    if(!isOwner()) return;
    const dVal = document.getElementById('mDate').value;
    const note = document.getElementById('mNote').value.trim();
    if(!dVal){ toast('Укажите дату'); return; }
    const d = new Date(dVal + 'T00:00:00');
    if(isNaN(d.getTime())){ toast('Некорректная дата'); return; }
    if(d > new Date()){ toast('Нельзя отметить будущую дату'); return; }
    const now = Date.now();
    if(editingId){
      const idx = state.entries.findIndex(x=> x.id === editingId);
      if(idx !== -1){
        state.entries[idx] = { ...state.entries[idx], date: d.toISOString(), note, updatedAt: now };
        delete state.tombstones[editingId];
      }
      save(); closeModal(); render(); toast('Сохранено');
    } else {
      const id = uid();
      state.entries.push({ id, date: d.toISOString(), note, updatedAt: now });
      save(); closeModal(); render(); toast('Отмечено');
    }
  };

  function handleActionParam(){
    try{
      const params = new URLSearchParams(location.search);
      if(params.get('action') === 'add' && isOwner()){
        openModal(null);
        history.replaceState(null, '', location.pathname);
      }
    }catch(e){}
  }

  // ============================================================
  // ЭКСПОРТ / ИМПОРТ / ПЕЧАТЬ
  // ============================================================
  document.getElementById('btnExport').onclick = ()=>{
    const blob = new Blob([JSON.stringify({
      version:9, goal:state.goalIdx, goalUpdatedAt:state.goalUpdatedAt,
      entries:state.entries, tombstones:state.tombstones
    }, null, 2)], {type:'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `freq-tracker-${isoDate(new Date())}.json`;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
  };
  document.getElementById('btnImport').onclick = ()=>{ if(!isOwner()) return; document.getElementById('fileImport').click(); };
  document.getElementById('fileImport').onchange = (ev)=>{
    if(!isOwner()) return;
    const f = ev.target.files[0]; if(!f) return;
    const r = new FileReader();
    r.onload = ()=>{
      try{
        const data = JSON.parse(r.result);
        const arr = Array.isArray(data) ? data : (data && Array.isArray(data.entries) ? data.entries : []);
        if(!arr.length) throw new Error('empty');
        const byId = new Map(state.entries.map(x=>[x.id, x]));
        arr.forEach(e=>{
          if(!e || !e.date) return;
          const dt = new Date(e.date);
          if(isNaN(dt.getTime())) return;
          const item = {
            id: e.id || uid(),
            date: dt.toISOString(),
            note: e.note || '',
            updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : Date.now()
          };
          const prev = byId.get(item.id);
          if(!prev || item.updatedAt >= prev.updatedAt){
            byId.set(item.id, item);
            delete state.tombstones[item.id];
          }
        });
        state.entries = Array.from(byId.values());
        if(data && typeof data.goal === 'number' && GOALS[data.goal]){
          state.goalIdx = data.goal;
          state.goalUpdatedAt = Date.now();
        }
        save(); render(); toast(`Импортировано: ${arr.length}`);
      }catch(err){ toast('Ошибка импорта'); }
    };
    r.readAsText(f);
    ev.target.value = '';
  };
  document.getElementById('btnPrint').onclick = ()=> window.print();

  // ============================================================
  // НАПОМИНАНИЯ
  // ============================================================
  function syncNotifyUI(){
    document.getElementById('nLate').checked = !!notifyCfg.late;
    document.getElementById('nEarly').checked = !!notifyCfg.early;
    document.getElementById('nSched').checked = !!notifyCfg.sched;
    document.getElementById('nTime').value = notifyCfg.time || '20:00';
  }
  document.getElementById('nLate').onchange = e=>{ if(!isOwner()){ e.target.checked = !e.target.checked; return; } notifyCfg.late = e.target.checked; save({skipSync:true}); };
  document.getElementById('nEarly').onchange = e=>{ if(!isOwner()){ e.target.checked = !e.target.checked; return; } notifyCfg.early = e.target.checked; save({skipSync:true}); };
  document.getElementById('nSched').onchange = e=>{ if(!isOwner()){ e.target.checked = !e.target.checked; return; } notifyCfg.sched = e.target.checked; save({skipSync:true}); };
  document.getElementById('nTime').onchange = e=>{ if(!isOwner()) return; notifyCfg.time = e.target.value; save({skipSync:true}); };

  async function requestPerm(){
    if(!('Notification' in window)){ toast('Уведомления не поддерживаются'); return false; }
    if(Notification.permission === 'granted') return true;
    try{
      const perm = await Notification.requestPermission();
      if(perm !== 'granted'){ toast('Разрешение не дано'); return false; }
      return true;
    }catch(e){ toast('Ошибка запроса разрешения'); return false; }
  }
  function notifyOnce(title, body, key){
    try{
      const todayKey = isoDate(new Date());
      const last = localStorage.getItem(NOTIFY_KEY + ':' + key);
      if(last === todayKey) return;
      new Notification(title, {body});
      localStorage.setItem(NOTIFY_KEY + ':' + key, todayKey);
    }catch(e){}
  }
  let reminderStarted = false;
  function scheduleReminder(){
    if(reminderStarted) return;
    reminderStarted = true;
    setInterval(()=>{
      if(!isOwner()) return;
      const all = dates().sort((a,b)=>b-a);
      const now = new Date();
      const g = goal();
      if(notifyCfg.late && all.length){
        const days = daysBetween(all[0], now);
        if(days > g.max) notifyOnce('Трекер интервалов', `Прошло ${days} дн. с последней отметки (цель ${g.min}–${g.max}). Пора отметить.`, 'late');
      }
      if(notifyCfg.early && all.length >= 2){
        const sortedAsc = [...all].sort((a,b)=>a-b);
        const lastTwo = sortedAsc.slice(-2);
        const diff = daysBetween(lastTwo[0], lastTwo[1]);
        if(sameDay(lastTwo[1], now) && diff < g.min)
          notifyOnce('Трекер интервалов', `Отметка была раньше цели (${diff} дн. при цели ${g.min}–${g.max}).`, 'early');
      }
      if(notifyCfg.sched){
        const t = (notifyCfg.time || '20:00').split(':');
        const hh = parseInt(t[0],10), mm = parseInt(t[1],10);
        if(now.getHours() === hh && now.getMinutes() >= mm && now.getMinutes() < mm+5){
          const days = all.length ? daysBetween(all[0], now) : null;
          const body = days===null ? 'Отметьте первую эякуляцию, чтобы начать.'
            : (days < g.min ? `Прошло ${days} дн., до цели ещё ${g.min-days}.`
              : days <= g.max ? `Прошло ${days} дн. — окно открыто.`
              : `Прошло ${days} дн. — пора отметить.`);
          notifyOnce('Трекер интервалов', body, 'sched');
        }
      }
    }, 60000);
  }
  ['nLate','nEarly','nSched'].forEach(id=>{
    document.getElementById(id).addEventListener('change', async ()=>{
      if(!isOwner()){ document.getElementById(id).checked = !document.getElementById(id).checked; return; }
      if(document.getElementById(id).checked){
        const ok = await requestPerm();
        if(!ok){ document.getElementById(id).checked = false; notifyCfg[id==='nLate'?'late':id==='nEarly'?'early':'sched'] = false; save({skipSync:true}); }
        else scheduleReminder();
      }
    });
  });
  if('Notification' in window && Notification.permission === 'granted') scheduleReminder();
  syncNotifyUI();

  // ============================================================
  // ОЧИСТКА
  // ============================================================
  document.getElementById('btnClear').onclick = ()=>{
    if(!isOwner()) return;
    if(confirm('Удалить все отметки?')){
      const now = Date.now();
      state.entries.forEach(e=>{ state.tombstones[e.id] = now; });
      state.entries = [];
      save(); render();
    }
  };
  document.getElementById('btnResetWeek').onclick = ()=>{
    if(!isOwner()) return;
    const ws = startOfWeek(new Date());
    const now = Date.now();
    state.entries = state.entries.filter(e=>{
      const keep = new Date(e.date) < ws;
      if(!keep) state.tombstones[e.id] = now;
      return keep;
    });
    save(); render();
  };

  // ============================================================
  // СПРАВКА
  // ============================================================
  const infoPop = document.getElementById('infoPop');
  document.getElementById('btnInfo').onclick = ()=> infoPop.classList.add('open');
  document.getElementById('infoClose').onclick = ()=> infoPop.classList.remove('open');
  infoPop.addEventListener('click', e=>{ if(e.target===infoPop) infoPop.classList.remove('open'); });

  // ============================================================
  // ШОРТКАТЫ
  // ============================================================
  document.addEventListener('keydown', e=>{
    if(e.target && e.target.matches && e.target.matches('input,textarea,select')) return;
    if(modal.classList.contains('open')) return;
    if(e.key === 'a' || e.key === 'A'){ e.preventDefault(); if(isOwner()) openModal(null); }
    if(e.key === 't' || e.key === 'T'){ e.preventDefault(); document.getElementById('btnTheme').click(); }
    if(e.key === 'p' || e.key === 'P'){ e.preventDefault(); window.print(); }
  });

  // ============================================================
  // PWA & СТАРТ
  // ============================================================
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  }

  (function initAuth(){
    let saved = null;
    try{ saved = sessionStorage.getItem(MODE_KEY); }catch(e){}
    if(saved === 'owner' && hasOwnerPwd()){ mode = 'owner'; showApp(); }
    else if(saved === 'viewer'){ mode = 'viewer'; showApp(); }
    else showAuth();
  })();

  if(window.TrackerSync){
    window.TrackerSync.init({
      isOwner,
      getState: () => state,
      normalizeEntries,
      goalsCount: GOALS.length,
      onMerged: () => {
        save({ skipSync: true });
        render();
      }
    });
  }
})();
