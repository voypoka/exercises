/* Run with Node and playwright-core, using an installed Chrome. */
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs/promises');

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless:true});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true, isMobile:true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    page.setDefaultTimeout(10000);
    const el = s => page.locator(s).first();
    const click = s => el(s).click();
    const act = name => click('[data-act="' + name + '"]');
    const log = () => page.evaluate(() => {
      const d=JSON.parse(localStorage.getItem('muscle-map-state-v1'));
      return {...d,sessions:d.log};
    });
    async function checkLayout(stage) {
      for (const width of [320,360,390,768,1024,1440]) {
        await page.setViewportSize({width,height:844});
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.equal(overflow,0,stage + ' at ' + width);
        if (process.env.SHOTS && [320,390,1440].includes(width))
          await page.screenshot({path:path.join(process.env.SHOTS,stage+width+'.png')});
      }
      await page.setViewportSize({width:390,height:844});
    }
    await page.clock.install();
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    assert.deepEqual(errors,[]);
    assert.deepEqual(await page.evaluate(() => {
      q = 'гребном тренажёре';
      return [EX.length, EX.every(ex => /[а-яё]/i.test(ex.nameRu) && ex.ru.length),
        search()[0]?.nameRu, img(BY_ID['2963']).includes('/images/2963-'),
        img(BY_ID['0314']) === 'media/0314.jpg'];
    }), [1359,true,'Гребля на гребном тренажёре',true,true]);
    await checkLayout('home');
    await act('choose');
    await checkLayout('choose');
    await el('#rest').selectOption('60');
    await act('begin');
    await act('goal');
    await checkLayout('goal');
    await el('[name=kg]').fill('50');
    await el('[name=step]').fill('2,5');
    await click('.km-goalform button');
    await act('xadd');
    let data = await log();
    assert.equal(data.rest,60);
    assert.deepEqual(data.sessions[0].items[0].sets,[{kg:50,reps:10}]);
    const until = data.sessions[0].until;
    await act('extend');
    await page.reload();
    assert.equal((await log()).sessions[0].until,until+15000);
    await checkLayout('active');
    await act('skip');
    assert.equal((await log()).sessions[0].until,undefined);
    await click('[data-fk="x-0-0-reps-p"]');
    await act('xadd');
    await act('xadd');
    await act('finish');
    await act('close');
    await checkLayout('diary');
    await act('choose');
    await act('begin');
    await act('xadd');
    await act('xadd');
    await act('xadd');
    await act('finish');
    assert.match(await el('#modal').innerText(),/52,5 кг/);
    await act('close');
    await click('[data-v=progress]');
    await checkLayout('progress');
    assert.match(await el('#list').innerText(),/52,5 кг/);
    assert.equal((await log()).sessions.length,2);
    assert.equal((await log()).sessions[0].items.length,1);
    const downloaded = page.waitForEvent('download');
    await act('copies');
    await act('export');
    const file = await (await downloaded).path();
    const backup = JSON.parse(await fs.readFile(file,'utf8'));
    assert.equal(backup.goals['0314'].kg,50);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await el('#fImport').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('muscle-map-state-v1')).log.length === 2);
    assert.equal((await log()).goals['0314'].step,2.5);
    await act('choose');
    await click('[data-act="begin"][data-d=free]');
    await el('#q').fill('подтягивания');
    await act('add');
    await act('close');
    await page.reload();
    assert.equal((await log()).sessions[2].items.length,1);
    await el('#rest').selectOption('0');
    await act('xadd');
    assert.equal((await log()).sessions[2].until,undefined);
    await act('xrm');
    await act('finish');
    assert.equal((await log()).sessions.length,2);
    await act('choose');
    await click('[data-act="begin"][data-d=free]');
    await el('#q').fill('подтягивания');
    await act('add');
    await act('close');
    await act('xadd');
    await act('finish');
    await act('template');
    await el('[name=name]').fill('Мой комплекс');
    await click('#templateForm button');
    await page.reload();
    await act('choose');
    await click('[data-act="begin"][data-d="3"]');
    assert.equal((await log()).sessions[3].name,'Мой комплекс');
    await el('#rest').selectOption('30');
    await act('xadd');
    await page.clock.fastForward(31000);
    assert.equal((await log()).sessions[3].until,undefined);
    assert.match(await el('#workoutBar').innerText(),/Отдых закончен/);
    await click('[data-v=plan]');
    await act('ses');
    await act('finish');
    await act('close');
    const results = await page.evaluate(() => {
      const goal = {kg:50,reps:10,count:3,step:2.5};
      const success = Array(3).fill({kg:50,reps:11});
      const miss = [{kg:50,reps:10},...success.slice(1)];
      const warmup = [{kg:20,reps:5,warmup:true},...success];
      return [[success], [success,miss], [miss,success], [warmup,success],
        [success.slice(1),success], [success,success.map(s=>({...s,kg:55}))]]
        .map(h => progression(h,goal).next);
    });
    assert.deepEqual(results,[null,null,null,52.5,null,null]);
    // Exercise the same lifecycle with an Android bridge, including missed UI ticks.
    await page.evaluate(() => {
      window.alertEvents = [];
      window.MuscleMap = {
        restStatus: () => 'inexact',
        configureAlerts: auto => alertEvents.push(['setup',auto]),
        setRest: until => alertEvents.push(['schedule',until]),
        restElapsed: until => alertEvents.push(['elapsed',until])
      };
    });
    const events = () => page.evaluate(() => window.alertEvents);
    await act('choose');
    await act('alerts');
    await act('begin');
    await act('xadd');
    const end = (await log()).sessions[4].until;
    await act('extend');
    await act('skip');
    assert.deepEqual(await events(), [['setup',false],['schedule',0],['setup',true],
      ['schedule',end],['schedule',end+15000],['schedule',0]]);
    await act('xadd');
    await el('#rest').selectOption('0');
    assert.deepEqual((await events()).at(-1),['schedule',0]);
    await el('#rest').selectOption('30');
    await act('xadd');
    const expiry = (await log()).sessions[4].until;
    await page.clock.fastForward(31000);
    assert.deepEqual((await events()).filter(([k])=>k==='elapsed'),[['elapsed',expiry]]);
    await act('xadd');
    await act('finish');
    assert.deepEqual((await events()).at(-1),['schedule',0]);
    // HTTPS is the Android app origin. Exercise the successful and offline paths.
    const app = 'https://appassets.androidplatform.net/';
    const files = ['index.html','icon.png','storage.js','guides.js','workout.js','workout.css','data/body.js','data/exercises.js'];
    await page.route(app + '**', route => {
      const file = route.request().url().slice(app.length);
      return files.includes(file) || /^media\/\d+\.(mp4|jpg)$/.test(file) || /^fonts\/[\w-]+\.ttf$/.test(file)
        ? route.fulfill({path:path.resolve(__dirname,'..',file)}) : route.abort();
    });
    let offline = false;
    await page.route('https://raw.githubusercontent.com/**', route => offline ? route.abort() :
      route.fulfill({contentType:'image/gif',body:Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')}));
    await page.goto(app + 'index.html');
    assert.equal(await page.evaluate(() => DEFAULT.days.flatMap(d => d.items)
      .filter(it => /^[\w-]{11}$/.test(GUIDE_VIDEOS[it.id])).length),18);
    const videos = JSON.parse(await fs.readFile(path.join(__dirname,'../tools/videos.json'),'utf8'));
    assert.deepEqual(await page.evaluate(()=>[...FILMS]),videos.map(v=>v.id));
    assert.deepEqual(await page.evaluate(()=>[...HIGH_RATE]),videos.filter(v=>v.fps===60).map(v=>v.id));
    for (const v of videos){
      for(const type of ['jpg','mp4']) await fs.access(path.join(__dirname,'../media',v.id+'.'+type));
    }
    await act('toggle');
    await act('detail');
    const playing = () => page.waitForFunction(()=>document.querySelector('video')?.currentTime > .05);
    await playing();
    assert.equal(await el('.km-guide-link').getAttribute('href'),'https://www.youtube.com/watch?v=fB2oVB4XeI8');
    await click('#speed');
    assert.equal(await el('video').evaluate(video=>video.playbackRate),.5);
    await act('close');
    await act('offline-videos');
    assert.match(await el('#videoCoverage').innerText(),/5 из 7/);
    await act('close');
    offline = true;
    for (const id of ['0596','0318','0126','0489']){
      await page.evaluate(id=>openSheet(id,{id}),id);
      await playing();
      assert.match(await el('#gymPlanCredit').innerText(),/CC0/);
      await act('close');
    }
    await act('offline-videos');
    await el('#videoList input').setInputFiles(path.resolve(__dirname,'../media/0314.mp4'));
    await page.waitForFunction(()=>document.querySelector('#videoCoverage')?.textContent.includes('6 из 7'));
    await act('close');
    await page.reload();
    await page.evaluate(()=>openSheet('2963',{id:'2963'}));
    await playing();
    assert.match(await el('#animBar').innerText(),/Сохранённое видео/);
    await act('close');
    offline = true;
    await act('offline-videos');
    await act('pack');
    assert.match(await el('#pack').innerText(),/5 из 7/);
    await click('#download');
    await page.waitForFunction(()=>document.querySelector('#pack').textContent.includes('Проверь'));
    offline = false;
    await click('#download');
    await page.waitForFunction(()=>document.querySelector('#pack').textContent.includes('7 из 7'));
    offline = true;
    await act('close');
    await page.evaluate(()=>openSheet('0001',{id:'0001'}));
    await el('.km-anim__status--err').waitFor();
    offline = false;
    await act('animplay');
    await el('[data-act=animstop]').waitFor();
    await act('close');
    offline = true;
    await page.reload();
    await page.evaluate(()=>openSheet('0001',{id:'0001'}));
    await el('[data-act=animstop]').waitFor();
    await act('close');
    await act('choose');
    await act('begin');
    await click('.km-ex__foot [data-act=xdetail]');
    await playing();
    // Verify a downloaded photograph is read from IndexedDB after a reload without the source.
    const thumbUrl = await page.evaluate(()=>photo(BY_ID['2963']));
    const thumbFixture = path.resolve(__dirname,'../media/0314.jpg');
    await page.route(thumbUrl, route => route.fulfill({path:thumbFixture,contentType:'image/jpeg'}));
    await page.evaluate(()=>downloadPhoto('2963'));
    await page.unroute(thumbUrl);
    await page.route(thumbUrl, route=>route.abort());
    await page.reload();
    await click('[data-v=plan]');
    await page.waitForFunction(()=>{
      const image=document.querySelector('img[data-exercise-photo="2963"]');
      return image?.src.startsWith('blob:') && image.naturalWidth > 0;
    });
    await act('photos');
    await page.waitForFunction(()=>document.querySelector('#photoCount')?.textContent.includes('53 из 1359'));
    await act('close');
    await page.evaluate(()=>openSes(liveSession().id));
    await click('.km-ex__foot [data-act=xdetail]');
    await playing();
    await checkLayout('guide');
    await act('close');
    await act('xadd');
    await act('kind');
    await page.reload();
    assert.equal((await log()).sessions[0].items[0].sets[0].warmup,true);
    await act('kind');
    assert.equal((await log()).sessions[0].items[0].sets[0].warmup,undefined);
    assert.deepEqual(await page.evaluate(()=>{
      const work=[{kg:60,reps:12},{kg:50,reps:11},{kg:50,reps:12}];
      const goal={count:3,kg:50,step:2.5,reps:10};
      const good=progression([work,work],goal);
      const bad=progression([[{kg:60,reps:7},...work],work],goal);
      return [good.next,bad.next];
    }),[52.5,null]);
    await page.evaluate(()=>{
      const x=liveSession();
      x.started=Date.now()-62*3600000;
      x.lastSet=x.started+45*60000;
      x.date=isoOf(new Date(x.started));
      save();
    });
    await page.reload();
    assert.equal(await el('#durationForm input').inputValue(),'45');
    await click('#durationForm button');
    await act('close');
    await page.evaluate(()=>openSes(L.sessions[0].id));
    await act('duration');
    await el('#durationForm input').fill('57');
    await click('#durationForm button');
    await page.reload();
    const recorded=(await log()).sessions[0];
    assert.equal(recorded.ended-recorded.started,57*60000);
    await click('[data-v=plan]');
    await act('theme');
    await page.reload();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');
    await checkLayout('light');
    assert.deepEqual(await page.evaluate(()=>{
      P.days[0].items[0].title='Жим Тёмы';
      return ['жим темы','скамья скотта','фейс пул','пек дек'].map(word=>{q=word;return search()[0]?.id});
    }),['0314','0070','0233','0596']);
    // A failed commit must keep the previous program and log together.
    assert.equal(await page.evaluate(()=>{
      const before=localStorage.getItem(STATE_KEY);
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(){throw new Error('quota')};
      L.sessions=[];
      save();
      Storage.prototype.setItem=original;
      return localStorage.getItem(STATE_KEY)===before && !!document.querySelector('#storageError');
    }),true);
    await page.reload();
    assert.equal((await log()).sessions.length,1);
    await page.evaluate(()=>{L.sessions=[];save()});
    await act('copies');
    await click('#copies button');
    assert.equal((await log()).sessions.length,1);
    await page.evaluate(()=>{
      localStorage.clear();
      localStorage.setItem(KEY,JSON.stringify(P));
      localStorage.setItem(LOG_KEY,JSON.stringify(L));
    });
    await page.reload();
    assert.equal((await log()).sessions.length,1);
    assert.deepEqual(errors,[]);
    console.log('Workout, timer, progress, layout, export, import and free session passed');
  } finally { await browser.close(); }
})().catch(err => {console.error(err); process.exitCode = 1;});
