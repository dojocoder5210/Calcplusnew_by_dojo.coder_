const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'bases-'));
(async()=>{
 const browser=await chromium.launch();
 try {
  require('node:child_process').execFileSync('unzip',['-q',process.argv[2]||'dist/CalcPlus-3.1.0.apk','assets/*','-d',tmp]);
  const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:740}});
  const c=await p.context().newCDPSession(p);
  const errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>window.lastCopy=value}}));
  await p.goto(require('node:url').pathToFileURL(path.join(tmp,'assets/index.html')).href);
  await p.tap('.openActive');await p.tap('[data-page=converter]');
  const points=[];
  for(const name of ['clear','1','2','3']){
    const r=await p.locator(`#converter [data-key="${name}"]`).boundingBox();
    points.push({x:r.x+r.width/2,y:r.y+r.height/2});
  }
  await p.evaluate(()=>{window.taps=0;document.querySelector('#converter').addEventListener('click',()=>taps++)});
  const start=Date.now();
  for(let i=0;i<250;i++){
    for(const {x,y} of points)await p.touchscreen.tap(x,y);
    assert.equal(await p.innerText('#baseInput'),'123');
  }
  console.log('1000 touch taps ms',Date.now()-start);
  await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points.slice(1,3).map((pt,id)=>({...pt,id}))});
  await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.waitForTimeout(300);
  assert.equal(await p.evaluate(()=>taps),1000);
  for(let i=0;i<20;i++){
    await p.setViewportSize(i%2?{width:360,height:740}:{width:740,height:360});
    assert.equal(await p.innerText('#baseInput'),'123');
  }
  await c.send('Performance.enable');
  async function metrics(){
    await c.send('HeapProfiler.collectGarbage');
    const {metrics}=await c.send('Performance.getMetrics');
    console.log(Object.fromEntries(metrics.filter(m=>['Nodes','JSEventListeners','JSHeapUsedSize'].includes(m.name)).map(m=>[m.name,m.value])));
  }
  await metrics();
  console.log(await p.evaluate(async()=>{
    const measure=(count,fn)=>{const a=performance.now();for(let i=0;i<count;i++)fn(i);return Math.round(performance.now()-a)};
    const change=(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'))};
    const convert=measure(1000,i=>{
      converter.input('clear');converter.paste(''+i);
      if(baseResult.innerText!==i.toString(2))throw Error('conversion');
    });
    converter.paste('9007199254740993');
    const swap=measure(100,()=>document.querySelector('[data-key=swap]').click());
    if(baseInput.innerText!=='9007199254740993')throw Error('swap');
    const bases=measure(100,i=>{change(baseFrom,[2,8,10,16][i%4]);change(baseTo,[8,10,16,2][i%4])});
    converter.paste('F'.repeat(1024));
    if(baseResult.innerText!=='1'.repeat(4096))throw Error('long input');
    const menu=measure(100,()=>{goBack();document.querySelector('[data-page=converter]').click()});
    for(let i=0;i<50;i++){
      navigate('theme');document.querySelector(i%2?'#radio-1':'#radio-2').click();
      navigate('converter');await new Promise(requestAnimationFrame);
      if(!document.querySelector('#converter use').getBBox().width)throw Error('icon');
      window.lastCopy='';baseResult.click();await Promise.resolve();
      if(lastCopy!==baseResult.innerText)throw Error('copy');
    }
    const remove=measure(1024,()=>converter.input('Backspace'));
    if(baseInput.textContent||baseResult.textContent)throw Error('backspace');
    return {convert,swap,bases,menu,remove};
  }));
  await p.waitForTimeout(1300);
  assert.equal(await p.locator('.copyNotice.visible').count(),0);
  await metrics();
  assert.deepEqual(errors,[]);
  console.log('PASS');
 }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true})}
})();
