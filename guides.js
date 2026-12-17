'use strict';
const FILMS = new Set('0314 0070 0200 0652 0292 0233 0150 0405 0770 0336 1463 0334 0605 0308 0027 0293 0375 0180 0238 0117 0406 0201 0043 0597 3017 0032 0025 0289 0031 0868 0165 0285 0085 0594 0047 0042 0586 0599 0313 0251 0095 0058 0598 0354 0603 0054 0410 0576'.split(' '));
const HIGH_RATE = new Set('0070 0652 0292 0233 0150 0405 0770 0336 1463 0334 0605 0027 0375 0180 0238 0117 0406 0043 0597 3017 0032 0165 0285 0085 0042 0586 0599 0313 0095 0058 0598 0603 0054 0410'.split(' '));
const GYMPLAN = new Set('0596 0318 0126 0489'.split(' '));
for (const id of GYMPLAN) FILMS.add(id);
let activeMedia;
function releaseMedia(){
  if (activeMedia) URL.revokeObjectURL(activeMedia);
  activeMedia = null;
}
const guideKey = ex => ex.photo ? photo(ex) : gif(ex);
async function guideImage(id){
  const key = guideKey(BY_ID[id]);
  try {
    const cached = await transaction('guides','readonly',store=>store.get(key));
    if (cached) return {blob:cached,saved:true};
  } catch {}
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),20000);
  try {
    const response = await fetch(key,{signal:controller.signal,referrerPolicy:'no-referrer'});
    if (!response.ok) throw Error();
    const blob = await response.blob();
    if (!blob.size || blob.type !== (BY_ID[id].photo ? 'image/jpeg' : 'image/gif')) throw Error();
    const image = new Image();
    image.src = URL.createObjectURL(blob);
    try {await image.decode()} finally {URL.revokeObjectURL(image.src)}
    try {
      await transaction('guides','readwrite',store=>store.put(blob,key));
      return {blob,saved:true};
    } catch {return {blob,saved:false}}
  } finally {clearTimeout(timeout)}
}
async function guidePack(di){
  const day = P.days[di];
  const ids = [...new Set(day.items.map(it=>it.id))];
  const missing = ids.filter(id=>!FILMS.has(id));
  showDialog('Техника без сети',`<b>${esc(day.name)}</b>
    <div id="pack" role="status"></div><progress max="${ids.length}" value="0"></progress>
    <span class="km-muted">Встроено видео · ${ids.length - missing.length}. Для остальных можно сохранить анимацию или фото. Для полных уроков нужен интернет.</span>
    <button class="km-btn km-btn--primary" id="download" hidden>Скачать недостающие</button>`);
  const host = $('#pack'), button = $('#download'), progress = $('#modal progress');
  let ready = ids.length - missing.length;
  const report = () => {
    host.textContent = `Доступно без сети · ${ready} из ${ids.length}`;
    progress.value = ready;
  };
  report();
  let todo = [];
  for(const id of missing){
    try {
      if(await transaction('guides','readonly',s=>s.getKey(guideKey(BY_ID[id])))){ready++;continue}
    } catch {}
    todo.push(id);
  }
  report();
  button.hidden = !todo.length;
  button.onclick = async()=>{
    button.hidden = true;
    const failed = [];
    for(const id of todo){
      if (!host.isConnected) return;
      try {
        if (!(await guideImage(id)).saved) throw Error();
        ready++;
      } catch {failed.push(id)}
      report();
    }
    todo = failed;
    if(todo.length){
      host.textContent += '. Проверь сеть и свободное место.';
      button.textContent = 'Повторить загрузку';
      button.hidden = false;
    }
  };
}
const savedVideoKey = id => 'video:' + id;

async function showOfflineVideos(di){
  const day = P.days[di];
  const ids = [...new Set(day.items.map(it=>it.id))];
  showDialog('Видео без сети',`<b>${esc(day.name)}</b>
    <div id="videoCoverage" role="status">Проверяю видео…</div>
    <div id="videoList" class="km-stack"></div>
    ${btn('Скачать схемы движения',{ic:'download',attrs:`data-act="pack" data-d="${di}"`})}`);
  const list = $('#videoList'), status = $('#videoCoverage');
  let saved = new Set();
  try {
    saved = new Set(await transaction('guides','readonly',store =>
      store.getAllKeys(IDBKeyRange.bound('video:', 'video:~'))));
  } catch {}
  if (!list.isConnected) return;
  const ready = ids.filter(id=>FILMS.has(id) || saved.has(savedVideoKey(id))).length;
  status.textContent = `Видео доступны без интернета · ${ready} из ${ids.length}`;
  for (const id of ids) {
    const title = titleOf(day.items.find(it=>it.id===id), BY_ID[id]);
    const row = document.createElement('div');
    row.className = 'km-offline-video';
    const label = FILMS.has(id) ? `Встроено · ${HIGH_RATE.has(id)?60:30} кадров/с`
      : saved.has(savedVideoKey(id)) ? 'MP4 сохранён' : 'Видео пока нет';
    row.innerHTML = `<div><b>${esc(title)}</b><div class="km-muted">${label}</div></div>`;
    if (!FILMS.has(id)) {
      const field = document.createElement('input');
      field.type = 'file';
      field.accept = 'video/mp4,.mp4';
      field.hidden = true;
      field.onchange = async()=>{
        const file = field.files[0];
        if (!file) return;
        const feedback = row.querySelector('.km-muted');
        feedback.textContent = 'Проверяю и сохраняю файл…';
        try {
          await saveOfflineVideo(id,file);
          if (list.isConnected) showOfflineVideos(di);
        } catch {
          feedback.textContent = 'Не удалось сохранить. Нужен воспроизводимый MP4 до 100 МБ и свободное место.';
        }
        field.value = '';
      };
      row.insertAdjacentHTML('beforeend',btn(saved.has(savedVideoKey(id))?'Заменить':'Добавить MP4',{size:'sm',ic:'upload'}));
      row.querySelector('button').onclick = ()=>field.click();
      row.append(field);
    }
    list.append(row);
  }
}

async function saveOfflineVideo(id,file){
  if (!file.size || file.size > 100 * 1024 * 1024) throw Error('Invalid size');
  const blob = file.slice(0,file.size,'video/mp4');
  const video = document.createElement('video');
  const url = URL.createObjectURL(blob);
  try {
    await new Promise((resolve,reject)=>{
      const timeout = setTimeout(()=>reject(Error('Video timed out')),10000);
      video.onloadeddata = ()=>{
        clearTimeout(timeout);
        if (video.videoWidth > 0 && Number.isFinite(video.duration)) resolve();
        else reject(Error('Invalid video'));
      };
      video.onerror = ()=>{clearTimeout(timeout);reject(Error('Unsupported video'));};
      video.src = url;
      video.load();
    });
    await transaction('guides','readwrite',store=>store.put(blob,savedVideoKey(id)));
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
async function playAnim(id, fallback=false){
  const im = $('#exImg'), bar = $('#animBar');
  if (!im || !bar) return;
  releaseMedia();
  bar.textContent = 'Загрузка…';
  let savedVideo;
  if (!fallback && !FILMS.has(id)) {
    try {savedVideo = await transaction('guides','readonly',store=>store.get(savedVideoKey(id)));} catch {}
  }
  if (!im.isConnected) return;
  const film = !fallback && (FILMS.has(id) || !!savedVideo);
  const player = document.createElement(film?'video':'img');
  player.id = 'exImg';
  player.setAttribute('aria-label',im.getAttribute('aria-label') || im.alt);
  if (film) {
    player.muted = player.loop = player.playsInline = true;
    if (!savedVideo) player.poster = 'media/'+id+'.jpg';
    player.controls = true;
  }
  im.replaceWith(player);
  $('#gymCredit').hidden = film || !!BY_ID[id].photo;
  $('#filmCredit').hidden = !film || !!savedVideo || GYMPLAN.has(id);
  $('#gymPlanCredit').hidden = !film || !!savedVideo || !GYMPLAN.has(id);
  try {
    let source, saved = true;
    if (savedVideo) source = savedVideo;
    else if (film){
      const path = 'media/'+id+'.mp4';
      // WebView APK assets do not support HTTP range requests.
      if (location.protocol==='file:') source = path;
      else {
        const response = await fetch(path);
        if (!response.ok) throw Error();
        source = await response.blob();
      }
    } else {
      const result = await guideImage(id);
      source = result.blob;
      saved = result.saved;
    }
    if (!player.isConnected) return;
    player.src = typeof source==='string' ? source : (activeMedia = URL.createObjectURL(source));
    if (film){
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        try {await player.play()} catch(err){if(err.name!=='NotAllowedError') throw err}
      }
      bar.innerHTML = (savedVideo ? '<span class="km-muted">Сохранённое видео · без сети</span>' : `<span class="km-muted">720p · ${HIGH_RATE.has(id)?60:30} кадр/с · без сети</span>`) +
        btn('× 0,5',{v:'ghost',size:'sm',attrs:'id="speed" aria-label="Замедлить вдвое" aria-pressed="false"'});
      const speed = bar.querySelector('#speed');
      speed.onclick = ()=>{
        player.playbackRate = player.playbackRate===1 ? .5 : 1;
        speed.setAttribute('aria-pressed',String(player.playbackRate===.5));
      };
    } else {
      await player.decode();
      bar.innerHTML = `<span class="km-muted">${BY_ID[id].photo?'Фото':'GIF'} · ${saved?'без сети':'онлайн'}</span>` +
        (BY_ID[id].photo ? '' : btn('Остановить',{v:'ghost',size:'sm',ic:'pause',attrs:`data-act="animstop" data-id="${id}" data-fk="anim"`}));
    }
  } catch {
    if (!player.isConnected) return;
    if (film) return playAnim(id,true);
    player.dataset.exercisePhoto = id;
    bar.innerHTML = '<span class="km-anim__status--err">Не удалось загрузить анимацию. Фото и инструкция доступны после сохранения каталога.</span>' +
      btn('Ещё раз',{size:'sm',ic:'reset',attrs:`data-act="animplay" data-id="${id}"`});
  }
}
function stopAnim(id){
  releaseMedia();
  $('#exImg').src = muscleThumb(BY_ID[id]);
  $('#animBar').innerHTML = btn('Показать анимацию',{size:'sm',ic:'play',attrs:`data-act="animplay" data-id="${id}" data-fk="anim"`});
}

const photoKey = id => 'photo:' + id;
const visiblePhotos = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting) continue;
    visiblePhotos.unobserve(target);
    loadThumbnail(target);
  }
}, {rootMargin:'200px'});

async function loadThumbnail(image){
  const id = image.dataset.exercisePhoto;
  if (!BY_ID[id]) return;
  let saved;
  try { saved = await transaction('guides','readonly',store=>store.get(photoKey(id))); } catch {}
  if (!image.isConnected) return;
  if (!saved) { image.src = img(BY_ID[id]); return; }
  const url = URL.createObjectURL(saved);
  image.src = url;
  try { await image.decode(); } catch { image.src = img(BY_ID[id]); }
  finally { URL.revokeObjectURL(url); }
}

const photoSelector = 'img[data-exercise-photo]';
function visitPhotos(node, visit){
  if (!(node instanceof Element)) return;
  if (node.matches(photoSelector)) visit(node);
  for (const image of node.querySelectorAll(photoSelector)) visit(image);
}
new MutationObserver(changes => {
  for (const change of changes) {
    if (change.type === 'attributes') visiblePhotos.observe(change.target);
    for (const node of change.removedNodes) visitPhotos(node, image => visiblePhotos.unobserve(image));
    for (const node of change.addedNodes) visitPhotos(node, image => visiblePhotos.observe(image));
  }
}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-exercise-photo']});

let photoDownload;
async function downloadPhoto(id){
  const response = await fetch(photo(BY_ID[id]), {
    signal:AbortSignal.timeout(20000), referrerPolicy:'no-referrer'
  });
  if (!response.ok) throw Error('Photo unavailable');
  const blob = await response.blob();
  if (!blob.size || blob.type !== 'image/jpeg') throw Error('Invalid photo');
  const bitmap = await createImageBitmap(blob);
  bitmap.close();
  await transaction('guides','readwrite',store=>store.put(blob,photoKey(id)));
}

async function showPhotoPack(){
  showDialog('Фото без сети',`<p class="km-muted">Сохрани весь справочник на устройстве. Можно продолжить загрузку позже. Для видеоуроков по ссылкам нужен интернет.</p>
    <p id="photoCount" role="status"></p><progress max="${EX.length}" value="0"></progress>
    <button id="savePhotos" class="km-btn km-btn--primary" disabled>Скачать фото</button>`);
  const status = $('#photoCount'), progress = $('#modal progress'), button = $('#savePhotos');
  function update(ready, failed = 0){
    progress.value = ready;
    status.textContent = `Сохранено ${ready} из ${EX.length}${failed ? ' · не удалось скачать ' + failed : ''}`;
  }
  async function remaining(){
    const keys = new Set(await transaction('guides','readonly',store =>
      store.getAllKeys(IDBKeyRange.bound('photo:', 'photo:~'))));
    return EX.filter(ex=>!FILMS.has(ex.id) && !keys.has(photoKey(ex.id))).map(ex=>ex.id);
  }
  try {
    if (photoDownload){
      status.textContent = 'Загрузка уже идёт';
      await photoDownload;
    }
    let missing = await remaining();
    let ready = EX.length - missing.length;
    update(ready);
    button.disabled = !missing.length;
    button.onclick = async()=>{
      if (photoDownload) return;
      button.disabled = true;
      let failed = 0, index = 0;
      const queue = missing;
      const worker = async()=>{
        while (index < queue.length && status.isConnected) {
          try { await downloadPhoto(queue[index++]); ready++; }
          catch { failed++; }
          update(ready, failed);
        }
      };
      photoDownload = Promise.all(Array.from({length:6},worker));
      try { await photoDownload; }
      finally { photoDownload = null; }
      if (failed) status.textContent += ' · проверь подключение и свободное место';
      missing = await remaining();
      button.textContent = 'Скачать недостающие';
      button.disabled = ready === EX.length;
    };
  } catch { status.textContent = 'Хранилище фотографий недоступно'; }
}
