import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const evidence = {revision:process.env.GITHUB_SHA??'local', fixture:'synthetic',checks:[],errors:[],externalRequests:[]};
const record=(name,detail={})=>evidence.checks.push({name,...detail});
const port=4173, origin='http://127.0.0.1:'+port;
await mkdir('evidence',{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;
try {
  for(let i=0;i<50;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===49)throw Error('preview unavailable');await new Promise(r=>setTimeout(r,200))}
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:920},deviceScaleFactor:1});
  async function instrument(p){p.on('pageerror',e=>evidence.errors.push(e.message));await p.route('**/*',async route=>{if(route.request().url().startsWith(origin+'/'))await route.continue();else{evidence.externalRequests.push(route.request().url());await route.abort()}})}
  await instrument(page);
  await page.goto(origin);
  await page.locator('.radar-canvas').waitFor();
  await page.waitForFunction(()=>document.querySelector('canvas')?.width>=300);
  await page.locator('.toolbar').getByText('Mercado · 7 ativos',{exact:true}).waitFor();
  const canvas=await page.locator('.radar-canvas').boundingBox();
  assert.ok(canvas.width>=300 && canvas.height>=300);
  const left=await page.locator('.hud-top-left').boundingBox(),right=await page.locator('.hud-top-right').boundingBox();
  assert.ok(left.x<canvas.x && right.x>canvas.x+canvas.width);
  record('desktop horizontal composition',{canvas,left,right});
  await page.screenshot({path:'evidence/desktop.png',fullPage:true});
  await page.locator('.tactical-island').hover();await page.locator('.tactical-island.is-expanded').waitFor();
  await page.waitForTimeout(550);await page.screenshot({path:'evidence/island-expanded.png',fullPage:true});record('expand island');
  await page.mouse.move(1,1);await page.keyboard.press('Shift');await page.locator('.tactical-island.is-idle').waitFor({timeout:7000});record('idle island');
  await page.getByRole('textbox',{name:'Ativo'}).fill('JUP');await page.getByRole('button',{name:'Buscar',exact:true}).click();
  await page.locator('.toolbar').getByText('JUPUSDC · 1 ativos',{exact:true}).waitFor();record('focus asset');
  await page.getByRole('button',{name:'Todos',exact:true}).click();await page.locator('.toolbar').getByText('Mercado · 7 ativos',{exact:true}).waitFor();
  await page.getByRole('button',{name:/FILTRAR SURGES/}).click();await page.locator('.toolbar').getByText('Mercado · 3 ativos',{exact:true}).waitFor();record('filter surge');
  await page.screenshot({path:'evidence/surges.png',fullPage:true});
  await page.getByRole('button',{name:'Fechar widget'}).click();assert.equal(await page.locator('.widget').count(),0);
  await page.getByRole('button',{name:'Volume surge',exact:true}).click();await page.locator('.widget').waitFor();record('close and reopen widget');
  await page.getByRole('button',{name:'Todos',exact:true}).click();
  const b=await page.locator('canvas').boundingBox();
  const size=b.width,min=Math.max(20,size*.05),max=size/2-40,dist=min+(max-min)*(1-8.7/10);
  await page.locator('canvas').click({position:{x:size/2+dist,y:b.height/2}});await page.locator('.toolbar').getByText('JUPUSDC · 1 ativos',{exact:true}).waitFor();record('canvas click');
  const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await instrument(mobile);await mobile.goto(origin);await mobile.locator('canvas').waitFor();
  await mobile.waitForFunction(()=>document.querySelector('canvas')?.width>=300);
  const widths=await mobile.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(widths.body<=widths.viewport+1,JSON.stringify(widths));
  await mobile.screenshot({path:'evidence/mobile.png',fullPage:true});record('mobile viewport',{widths});
  assert.deepEqual(evidence.errors,[]);assert.deepEqual(evidence.externalRequests,[]);record('no JS errors or external traffic');
} catch(error){evidence.failure=String(error.stack??error);process.exitCode=1}
finally{await browser?.close();server.kill();await writeFile('evidence/qualification.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence,null,2))}
