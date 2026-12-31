(function(global){
  'use strict';

  const TOKEN_KEY = 'freq_gist_token_v9';
  const TOKEN_GATE_PWD = '13579';
  const TOKEN_GATE_KEY = 'freq_token_gate_unlocked_v9';

  const CONFIG = {
    GIST_ID: 'c9d2be045302dd6f9b552a214626406e',
    GIST_TOKEN: '',
    GIST_FILE: 'freq-tracker-state.json',
    AUTO_SYNC: true,
    POLL_MS: 60000,
    PUSH_DEBOUNCE_MS: 1500
  };

  let statusEl = null;
  let pushTimer = null;
  let autoPullTimer = null;
  let handlers = {
    canWrite: () => false,
    getState: () => ({ entries: [], tombstones: {}, goalIdx: 1, goalUpdatedAt: 0 }),
    normalizeEntries: (arr) => arr || [],
    goalsCount: 3,
    onMerged: () => {},
    onAuthChange: () => {}
  };

  function getToken(){
    try{
      const saved = (localStorage.getItem(TOKEN_KEY) || '').trim();
      if(saved) return saved;
    }catch(e){}
    return (CONFIG.GIST_TOKEN || '').trim();
  }

  function hasToken(){
    return !!getToken();
  }

  function setToken(token){
    const clean = (token || '').trim();
    try{
      if(clean) localStorage.setItem(TOKEN_KEY, clean);
      else localStorage.removeItem(TOKEN_KEY);
    }catch(e){}
    updateTokenUI();
    if(handlers.onAuthChange) handlers.onAuthChange(hasToken());
  }

  function isGateUnlocked(){
    try{ return sessionStorage.getItem(TOKEN_GATE_KEY) === '1'; }
    catch(e){ return false; }
  }

  function setGateUnlocked(val){
    try{
      if(val) sessionStorage.setItem(TOKEN_GATE_KEY, '1');
      else sessionStorage.removeItem(TOKEN_GATE_KEY);
    }catch(e){}
    renderGateUI();
  }

  function renderGateUI(){
    const unlocked = isGateUnlocked();
    const unlockBtn = document.getElementById('syncTokenUnlockBtn');
    const form = document.getElementById('syncTokenGateForm');
    const wrap = document.getElementById('syncTokenWrap');
    const err = document.getElementById('syncTokenGateErr');
    if(unlockBtn) unlockBtn.style.display = unlocked ? 'none' : '';
    if(form && unlocked) form.style.display = 'none';
    if(wrap) wrap.style.display = unlocked ? '' : 'none';
    if(err && unlocked) err.textContent = '';
  }

  function setStatus(text, cls){
    if(!statusEl) statusEl = document.getElementById('syncStatus');
    if(!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = 'sync-status' + (cls ? ' ' + cls : '');
  }

  function updateTokenUI(){
    const hint = document.getElementById('syncTokenState');
    const input = document.getElementById('syncTokenInput');
    const token = getToken();
    if(input && document.activeElement !== input){
      input.value = token;
    }
    if(hint){
      hint.textContent = token ? 'токен задан локально' : 'токен не задан';
    }
  }

  async function gistFetch(method, body){
    const headers = {
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json'
    };
    const token = getToken();
    if(token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`https://api.github.com/gists/${CONFIG.GIST_ID}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
    if(!res.ok){
      const t = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${t.slice(0, 120)}`);
    }
    return res.json();
  }

  function mergeRemotePayload(remote){
    const st = handlers.getState();
    const remoteEntries = handlers.normalizeEntries(
      Array.isArray(remote) ? remote : (remote && remote.entries)
    );
    const remoteTomb = (remote && remote.tombstones && typeof remote.tombstones === 'object')
      ? remote.tombstones
      : {};

    const mergedTomb = { ...st.tombstones };
    Object.keys(remoteTomb).forEach(id => {
      const ts = remoteTomb[id] || 0;
      if(!mergedTomb[id] || ts > mergedTomb[id]) mergedTomb[id] = ts;
    });

    const byId = new Map(st.entries.map(x => [x.id, x]));
    let changed = 0;

    remoteEntries.forEach(re => {
      const delTs = mergedTomb[re.id] || 0;
      if(delTs > (re.updatedAt || 0)){
        if(byId.delete(re.id)) changed++;
        return;
      }
      const local = byId.get(re.id);
      if(!local || (re.updatedAt || 0) > (local.updatedAt || 0)){
        byId.set(re.id, re);
        changed++;
      }
    });

    byId.forEach((val, id) => {
      const delTs = mergedTomb[id] || 0;
      if(delTs > (val.updatedAt || 0)){
        byId.delete(id);
        changed++;
      }
    });

    st.tombstones = mergedTomb;
    st.entries = Array.from(byId.values());

    if(remote && typeof remote.goal === 'number' && remote.goal >= 0 && remote.goal < handlers.goalsCount){
      const rTs = typeof remote.goalUpdatedAt === 'number' ? remote.goalUpdatedAt : 0;
      if(rTs > (st.goalUpdatedAt || 0)){
        st.goalIdx = remote.goal;
        st.goalUpdatedAt = rTs;
        changed++;
      }
    }
    return changed;
  }

  async function push(){
    if(!hasToken()){
      setStatus('сначала укажите токен', 'err');
      return;
    }
    try{
      setStatus('отправка…');
      const st = handlers.getState();
      const payload = {
        version: 9,
        goal: st.goalIdx,
        goalUpdatedAt: st.goalUpdatedAt,
        entries: st.entries,
        tombstones: st.tombstones
      };
      const files = {};
      files[CONFIG.GIST_FILE] = { content: JSON.stringify(payload, null, 2) };
      await gistFetch('PATCH', { files });
      setStatus('синхронизировано', 'ok');
    }catch(e){
      setStatus('ошибка: ' + e.message, 'err');
    }
  }

  async function pull(silent){
    try{
      if(!silent) setStatus('получение…');
      const data = await gistFetch('GET');
      const file = data && data.files && data.files[CONFIG.GIST_FILE];
      if(!file){
        if(!silent) setStatus('файл не найден в Gist', 'err');
        return;
      }
      let remote = null;
      try{ remote = JSON.parse(file.content); }
      catch(e){
        if(!silent) setStatus('некорректный JSON в Gist', 'err');
        return;
      }
      const changed = mergeRemotePayload(remote);
      handlers.onMerged(changed);
      if(!silent || changed) setStatus(`обновлено: ${changed}`, 'ok');
    }catch(e){
      if(!silent) setStatus('ошибка: ' + e.message, 'err');
    }
  }

  function schedulePush(){
    if(!CONFIG.AUTO_SYNC || !hasToken()) return;
    if(pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      push();
    }, CONFIG.PUSH_DEBOUNCE_MS);
  }

  function startAutoSync(){
    if(autoPullTimer) return;
    autoPullTimer = setInterval(() => {
      if(CONFIG.AUTO_SYNC) pull(true);
    }, CONFIG.POLL_MS);
  }

  function bindTokenUI(){
    const unlockBtn = document.getElementById('syncTokenUnlockBtn');
    const form = document.getElementById('syncTokenGateForm');
    const pwdInput = document.getElementById('syncTokenGatePwd');
    const gateOk = document.getElementById('syncTokenGateOk');
    const gateErr = document.getElementById('syncTokenGateErr');
    const lockBtn = document.getElementById('syncTokenLock');

    const input = document.getElementById('syncTokenInput');
    const toggleBtn = document.getElementById('syncTokenToggle');
    const saveBtn = document.getElementById('syncTokenSave');
    const clearBtn = document.getElementById('syncTokenClear');

    if(unlockBtn){
      unlockBtn.onclick = () => {
        if(form) form.style.display = '';
        if(gateErr) gateErr.textContent = '';
        if(pwdInput){
          pwdInput.value = '';
          pwdInput.focus();
        }
      };
    }

    if(gateOk){
      gateOk.onclick = () => {
        const val = pwdInput ? pwdInput.value : '';
        if(val === TOKEN_GATE_PWD){
          setGateUnlocked(true);
          updateTokenUI();
        } else if(gateErr){
          gateErr.textContent = 'неверный пароль';
        }
      };
    }

    if(pwdInput){
      pwdInput.onkeydown = (e) => {
        if(e.key === 'Enter' && gateOk) gateOk.click();
      };
    }

    if(lockBtn){
      lockBtn.onclick = () => {
        if(input && toggleBtn){
          input.type = 'password';
          toggleBtn.textContent = 'Показать';
        }
        setGateUnlocked(false);
      };
    }

    if(input && getToken()) input.value = getToken();

    if(toggleBtn && input){
      toggleBtn.dataset.bound = '1';
      toggleBtn.onclick = () => {
        const isHidden = input.type === 'password';
        input.type = isHidden ? 'text' : 'password';
        toggleBtn.textContent = isHidden ? 'Скрыть' : 'Показать';
      };
    }

    if(saveBtn){
      saveBtn.onclick = () => {
        setToken(input ? input.value : '');
        setStatus(hasToken() ? 'токен сохранён' : 'токен очищен', 'ok');
      };
    }

    if(clearBtn){
      clearBtn.onclick = () => {
        if(input) input.value = '';
        setToken('');
        setStatus('токен очищен', 'ok');
      };
    }

    updateTokenUI();
    renderGateUI();
  }

  function init(opts){
    handlers = Object.assign(handlers, opts || {});
    statusEl = document.getElementById('syncStatus');
    const btnPush = document.getElementById('syncPush');
    const btnPull = document.getElementById('syncPull');
    if(btnPush) btnPush.onclick = () => push();
    if(btnPull) btnPull.onclick = () => pull(false);
    bindTokenUI();
    pull(true);
    startAutoSync();
  }

  global.TrackerSync = { init, push, pull, schedulePush, setToken, hasToken, updateTokenUI };
})(window);
