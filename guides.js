'use strict';
const FILMS = new Set('0314 0070 0200 0652 0292 0233 0150 0405 0770 0336 1463 0334 0605 0308 0027 0293 0375 0180 0238 0117 0406 0201 0043 0597 3017 0032 0025 0289 0031 0868 0165 0285 0085 0594 0047 0042 0586 0599 0313 0251 0095 0058 0598 0354 0603 0054 0410 0576'.split(' '));
const HIGH_RATE = new Set('0070 0652 0292 0233 0150 0405 0770 0336 1463 0334 0605 0027 0375 0180 0238 0117 0406 0043 0597 3017 0032 0165 0285 0085 0042 0586 0599 0313 0095 0058 0598 0603 0054 0410'.split(' '));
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
async function playAnim(id, fallback=false){
  const im = $('#exImg'), bar = $('#animBar');
  if (!im || !bar) return;
  releaseMedia();
  const film = FILMS.has(id) && !fallback;
  bar.textContent = 'Загрузка…';
  const player = document.createElement(film?'video':'img');
  player.id = 'exImg';
  player.setAttribute('aria-label',im.getAttribute('aria-label') || im.alt);
  if (film) {
    player.muted = player.loop = player.playsInline = true;
    player.poster = 'media/'+id+'.jpg';
    player.controls = true;
  }
  im.replaceWith(player);
  $('#gymCredit').hidden = film || !!BY_ID[id].photo;
  $('#filmCredit').hidden = !film;
  try {
    let source, saved = true;
    if (film){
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
      bar.innerHTML = `<span class="km-muted">720p · ${HIGH_RATE.has(id)?60:30} кадр/с · без сети</span>` +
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
    stopAnim(id);
    bar.innerHTML = '<span class="km-anim__status--err">Проверь подключение. Инструкция ниже.</span>' +
      btn('Ещё раз',{size:'sm',ic:'reset',attrs:`data-act="animplay" data-id="${id}"`});
  }
}
function stopAnim(id){
  releaseMedia();
  $('#exImg').src = muscleThumb(BY_ID[id]);
  $('#animBar').innerHTML = btn('Показать анимацию',{size:'sm',ic:'play',attrs:`data-act="animplay" data-id="${id}" data-fk="anim"`});
}
