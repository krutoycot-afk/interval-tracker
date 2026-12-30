(function(global){
  'use strict';

  const TOKEN_KEY = 'freq_gist_token_v9';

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
    isOwner: () => false,
    getState: () => ({ entries: [], tombstones: {}, goalIdx: 1, goalUpdatedAt: 0 }),
    normalizeEntries: (arr) => arr || [],
    goalsCount: 3,
    onMerged: () => {}
  };

  function getToken(){
    try{
      const saved = (localStorage.getItem(TOKEN_KEY) || '').trim();
      if(saved) return saved;
    }catch(e){}
    return (CONFIG.GIST_TOKEN || '').trim();
  }

  function setToken(token){
    const clean = (token || '').trim();
    try{
      if(clean) localStorage.setItem(TOKEN_KEY, clean);
      else localStorage.removeItem(TOKEN_KEY);
    }catch(e){}
    updateTokenUI();
  }

  function hasToken(){
    return !!getToken();
  }

  function setStatus(text, cls){
    if(!statusEl) statusEl = document.getElementById('syncStatus');
    if(!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = 'sync-status' + (cls ? ' ' + cls : '');
  }

  function updateTokenUI(){
    const hint = document.getElementById('syncTokenState');
    if(!hint) return;
    hint.textContent = hasToken() ? 'токен задан локально' : 'токен не задан';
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
    if(!handlers.isOwner()){
      setStatus('только владелец может отправлять', 'err');
      return;
    }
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
    if(!handlers.isOwner() || !CONFIG.AUTO_SYNC || !hasToken()) return;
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
    const input = document.getElementById('syncTokenInput');
    const saveBtn = document.getElementById('syncTokenSave');
    const clearBtn = document.getElementById('syncTokenClear');
    if(input && getToken()) input.value = getToken();
    if(saveBtn){
      saveBtn.onclick = () => {
        if(!handlers.isOwner()){
          setStatus('только владелец может менять токен', 'err');
          return;
        }
        setToken(input ? input.value : '');
        setStatus(hasToken() ? 'токен сохранён' : 'токен очищен', 'ok');
      };
    }
    if(clearBtn){
      clearBtn.onclick = () => {
        if(!handlers.isOwner()){
          setStatus('только владелец может менять токен', 'err');
          return;
        }
        if(input) input.value = '';
        setToken('');
        setStatus('токен очищен', 'ok');
      };
    }
    updateTokenUI();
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