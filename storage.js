'use strict';
// A single synchronous commit also works if Android suspends the WebView immediately.
// The old keys remain read-only for migration. Snapshots and guides have separate stores.
const STATE_KEY = 'muscle-map-state-v1';
let committed, database, needsRestore = false;
function readState(){
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return;
    const value = JSON.parse(raw);
    if (!valid(value) || !Array.isArray(value.log)) throw Error();
    committed = raw;
    return value;
  } catch {
    needsRestore = true;
    storageWarning('Не удалось прочитать дневник. Проверь резервные копии.');
  }
}
function db(){
  if (!database) database = new Promise((resolve,reject) => {
    const req = indexedDB.open('muscle-map',1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('copies');
      req.result.createObjectStore('guides');
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  return database;
}
async function transaction(store, mode, action){
  const database = await db();
  return new Promise((resolve,reject)=>{
    const tx = database.transaction(store,mode);
    const req = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = () => reject(tx.error);
  });
}
function storageWarning(text){
  let node = document.getElementById('storageError');
  if (!node){
    node = document.createElement('div');
    node.id = 'storageError';
    node.role = 'alert';
    document.body.prepend(node);
  }
  node.textContent = text;
}
const currentData = () => ({days:P.days, log:L.sessions, goals:L.goals, rest:L.rest});
function save(){
  const raw = JSON.stringify(currentData());
  if (needsRestore || committed === raw) return;
  try {
    localStorage.setItem(STATE_KEY,raw);
  } catch {
    storageWarning('Изменения не сохранены. Экспортируй дневник до закрытия приложения.');
    return;
  }
  const previous = committed;
  committed = raw;
  $('#storageError')?.remove();
  // Seven daily slots and one undo slot. Update both in the same transaction.
  transaction('copies','readwrite',store=>{
    if (previous) store.put({time:Date.now(),raw:previous,undo:true},'before');
    store.put({time:Date.now(),raw},String(Math.floor(Date.parse(today())/86400000)%7));
  }).catch(()=>storageWarning('Дневник сохранён. Не удалось создать автокопию. Сделай экспорт.'));
}
function markExport(){
  try { localStorage.setItem('muscle-map-export',String(Date.now())); } catch {}
}
function backupReminder(){
  try { if (Date.now() - Number(localStorage.getItem('muscle-map-export')) < 7*86400000) return ''; } catch {}
  return `<p class="km-muted">При удалении приложения локальные копии исчезнут. Сохрани дневник в файл.</p>${btn('Экспорт в файл',{ic:'download',attrs:'data-act="export"'})}`;
}
async function showCopies(){
  showDialog('Резервные копии',`<p class="km-muted">Автокопии за неделю хранятся на устройстве. Перед удалением приложения сохрани файл отдельно.</p>
    <div class="km-row">${btn('Экспорт',{ic:'download',attrs:'data-act="export"'})}
    ${btn('Импорт',{ic:'upload',attrs:'data-act="import"'})}</div>
    <div id="copies" class="km-stack">Загрузка…</div>
    ${mode==='plan' ? btn('Вернуть стартовую программу',{v:'danger',ic:'reset',attrs:'data-act="reset"'}) : ''}`);
  const host = $('#copies');
  try {
    const copies = await transaction('copies','readonly',store=>store.getAll());
    host.textContent = copies.length ? '' : 'Автокопий пока нет';
    for (const copy of copies.sort((a,b)=>Number(!!b.undo)-Number(!!a.undo) || b.time-a.time)){
      const data = JSON.parse(copy.raw);
      const button = document.createElement('button');
      button.className = 'km-choice';
      const time = new Date(copy.time).toLocaleString('ru-RU');
      button.innerHTML = `<strong>${copy.undo ? 'До последней правки' : time}</strong><span>Тренировок в дневнике · ${data.log.length}</span>${icon('reset')}`;
      button.onclick = ()=>{
        if (!confirm('Восстановить программу и дневник из этой копии?')) return;
        needsRestore = false;
        P = migrate(data);
        L = cleanLog({...data,sessions:data.log});
        closeModal();
        cur = open = hiM = null;
        view = 0;
        wk = weekOf(today());
        if (liveSession()) openSes(liveSession().id); else render();
        reviewOldSession();
      };
      host.append(button);
    }
  } catch {host.textContent = 'Копии недоступны. Используй экспорт и импорт.'}
}
