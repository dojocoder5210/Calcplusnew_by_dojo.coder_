const {chromium}=require('playwright');
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const run=require('node:child_process').execFileSync;
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'systems-'));
(async()=>{
 const browser=await chromium.launch();
 try {
  run('unzip',['-q',process.argv[2]||'dist/CalcPlus-3.1.0.apk','assets/*','-d',tmp]);
  const url=require('node:url').pathToFileURL(path.join(tmp,'assets/index.html')).href;
  const p=await browser.newPage({locale:'ru-RU',reducedMotion:'reduce',isMobile:true,hasTouch:true,viewport:{width:360,height:740}});
  const errors=[];
  p.setDefaultTimeout(4000);
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('requestfailed',r=>errors.push(r.url()));
  await p.addInitScript(()=>{
    window.CalcDraft={load:()=>sessionStorage.draft, update:s=>sessionStorage.draft=s};
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.copied=s}});
  });
  await p.goto(url);
  const type=s=>p.keyboard.type(s),tap=s=>p.tap(s);
  const enter=async()=>{await tap('.openActive');await tap('[data-page=converter]')};
  const leave=async()=>{await tap('#converter .appHeader button');await tap('[data-page=calculator]')};
  const state=()=>p.evaluate(()=>[baseFrom.value,baseTo.value,baseInput.textContent,baseResult.textContent]);
  await type('123+');await enter();
  assert.deepEqual(await state(),['10','2','','']);
  await type('255');
  await tap('#converter [data-key=swap]');
  await type('2F');
  assert.deepEqual(await state(),['2','10','11111111','255']);
  await tap('#baseResult');
  assert.equal(await p.evaluate(()=>window.copied),'255');
  await leave();await type('7=');
  assert.equal(await p.innerText('#displayResult'),'130');
  await type('1/3=');await enter();await leave();await type('*3=');
  assert.equal(await p.innerText('#displayResult'),'1');
  await tap('#displayResult');assert.equal(await p.evaluate(()=>copied),'1');
  await tap('.openActive');await tap('#openPercent');await type('15');await tap('#percent');await type('200');
  await tap('#copyPercent');assert.equal(await p.evaluate(()=>copied),'30');
  assert.equal(await p.getAttribute('#copyPercent use','href'),'#ph-check');
  await p.waitForTimeout(1250);
  assert.equal(await p.getAttribute('#copyPercent use','href'),'#ph-copy');
  await tap('.clsPerc');await tap('[data-page=converter]');
  const size=await p.evaluate(()=>entries.length);
  const rows=JSON.parse(run('python3',[path.join(__dirname,'reference.py')],{maxBuffer:8e6}));
  await p.evaluate(rows=>{
    const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('change'))};
    const swap=document.querySelector('[data-key=swap]');
    for(const [a,b,x,y] of rows){
      converter.input('clear');set(baseFrom,a);set(baseTo,b);
      converter.paste(x.toLowerCase());
      if(baseResult.textContent.replace('−','-')!==y)throw Error([a,b,x,y]);
      swap.click();
      if(baseResult.textContent.replace('−','-')!==x)throw Error('reverse '+x);
    }
  },rows);
  console.log('PASS pairs + reverse',rows.length);
  assert.equal(await p.evaluate(()=>entries.length),size);
  await p.evaluate(()=>{
    for(const base of [2,8,10,16]){
      baseFrom.value=base;baseFrom.dispatchEvent(new Event('change'));
      for(const k of document.querySelectorAll('#converter [data-key]')){
        const key=k.dataset.key;
        if(key.length===1 && k.disabled!==('0123456789ABCDEF'.indexOf(key)>=base))throw Error(key);
      }
    }
  });
  await p.keyboard.press('Delete');await type('aBcD');await p.keyboard.press('Backspace');
  await tap('#converter [data-key=sign]');
  assert.equal((await state())[2],'−ABC');
  for(const s of ['0.1','-','G','12 3','', '0x11','++']){
    await p.evaluate(s=>{const data=new DataTransfer();data.setData('text/plain',s);
      document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data}))},s);
    assert.equal((await state())[2],'−ABC');
  }
  await p.selectOption('#baseFrom','10');assert.equal((await state())[2],'−2748');
  await p.keyboard.press('Delete');
  await type('10');
  await p.selectOption('#baseFrom','2');
  assert.equal((await state())[2],'10');
  await p.selectOption('#baseTo','10');
  assert.equal((await state())[3],'2');
  await p.selectOption('#baseFrom','10');
  await p.selectOption('#baseTo','16');
  await p.evaluate(()=>{
    const data=new DataTransfer();
    data.setData('text/plain','  −2748  ');
    document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data}));
  });
  await tap('#baseResult');assert.equal(await p.evaluate(()=>copied),'-ABC');
  await p.evaluate(()=>{
    converter.paste('−000');if(baseResult.textContent!=='0')throw Error('zero');
    converter.input('clear');window.copied='';baseResult.click();
    if(copied)throw Error('empty copy');
    converter.input('swap');converter.input('swap');
    if(baseInput.textContent||baseResult.textContent)throw Error('empty swap');
    converter.paste('-255');converter.input('swap');
    if(baseInput.textContent!=='−FF'||baseResult.textContent!=='−255')throw Error('negative swap');
    converter.input('swap');converter.input('clear');converter.input('-');if(baseResult.textContent)throw Error('minus');
    converter.input('-');converter.paste('1'.repeat(1024));
    if(baseResult.scrollWidth<=baseResult.clientWidth)throw Error('scroll');
    window.copied='';
    for(const [type,x] of [['pointerdown',10],['pointermove',80],['pointerup',80]])
      baseResult.dispatchEvent(new PointerEvent(type,{clientX:x}));
    baseResult.click();if(copied)throw Error('drag copied');
  });
  await tap('#baseResult');assert.equal(await p.evaluate(()=>copied===baseResult.textContent),true);
  await p.evaluate(()=>{converter.paste('255');baseFrom.value='10';baseFrom.dispatchEvent(new Event('change'))});
  const before=await state();
  await p.reload();await enter();
  assert.deepEqual(await state(),before,'Android draft');
  await p.keyboard.press('Escape');await tap('#openPercent');
  assert.equal(await p.inputValue('#percent'),'200');
  await tap('.clsPerc');await tap('[data-page=journal]');
  assert.equal(await p.locator('.historyRow').count(),size);
  await tap('.historyRow button:last-child');assert.equal(await p.locator('.historyRow').count(),size-1);
  await tap('.hysClr');await tap('#undo');assert.equal(await p.locator('.historyRow').count(),size-1);
  console.log('PASS input, integration, copy, draft, history');
  await p.evaluate(()=>navigate('calculator'));
  const seen=new Set();
  for(const lang of ['en','ru'])for(const theme of ['dark','light']){
    await p.evaluate(([lang,theme])=>{
      navigate('settings');language.value=lang;language.dispatchEvent(new Event('change'));
      navigate('theme');document.querySelector(`input[value=${theme}]`).click();
    },[lang,theme]);
    const title=lang==='ru'?'Системы счисления':'Number Systems';
    for(const [w,h] of [[320,568],[360,740],[390,844],[412,915],[800,1280]]){
      for(const [width,height] of [[w,h],[h,w]]){
        await p.setViewportSize({width,height});
        for(const screen of ['calculator','grid','converter','percentCalc','journal','settings','about']){
          if(screen!=='grid'&&screen!=='converter'&&width!==360)continue;
          await p.evaluate(s=>navigate(s),screen);
          await p.evaluate(()=>document.fonts.ready);
          const names=await p.evaluate(({screen,title,theme})=>{
            if(document.documentElement.dataset.theme!==theme)throw Error('theme');
            if(screen==='about'&&!document.querySelector('#about').innerText.includes('3.1.0'))throw Error('version');
            if(screen==='converter'||screen==='grid'){
              const el=document.querySelector(screen==='grid'?'[data-page=converter] span':'#converter h1');
              el.scrollIntoView({block:'nearest'});
              const r=el.getBoundingClientRect();
              if(el.innerText!==title||el.scrollWidth>el.clientWidth+1||r.right>innerWidth||r.bottom>innerHeight+1)throw Error([title,innerWidth,innerHeight,el.innerText]);
            }
            if(screen==='converter')for(const el of document.querySelectorAll('#converter button,#converter select')){
              const r=el.getBoundingClientRect();
              if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))throw Error(el.outerHTML);
            }
            return [...document.querySelectorAll('.icon use')].filter(u=>getComputedStyle(u).visibility==='visible'&&u.getClientRects().length).map(u=>{
              const id=u.getAttribute('href');
              if(!u.getBBox().width||!document.querySelector(id))throw Error(id);
              return id;
            });
          },{screen,title,theme});
          names.forEach(n=>seen.add(n));
        }
      }
    }
  }
  assert.equal(seen.size,20);
  console.log('PASS 40 viewports/languages/themes, icons',seen.size,'+ check');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true})}
})();
