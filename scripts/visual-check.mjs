import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const evidence={revision:process.env.GITHUB_SHA??'local',fixture:'synthetic',checks:[],errors:[],externalRequests:[]};
const record=(name,detail={})=>evidence.checks.push({name,...detail});
const origin='http://127.0.0.1:4173';
await mkdir('evidence',{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:'inherit'});
let browser;
try{
  for(let i=0;i<50;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===49)throw Error('preview unavailable');await new Promise(r=>setTimeout(r,200))}
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
  async function instrument(page){page.on('pageerror',e=>evidence.errors.push(e.message));await page.route('**/*',async route=>{if(route.request().url().startsWith(origin+'/'))await route.continue();else{evidence.externalRequests.push(route.request().url());await route.abort()}})}
  const page=await browser.newPage({viewport:{width:1440,height:920},deviceScaleFactor:1});
  await instrument(page);await page.goto(origin);
  const canvas=page.getByTestId('radar-canvas'),island=page.getByTestId('living-island');
  const expectContext=expected=>page.waitForFunction(text=>document.querySelector('[data-testid="market-context"]')?.textContent.trim()===text,expected);
  await canvas.waitFor();await page.waitForFunction(()=>document.querySelector('canvas')?.width>=300);
  await expectContext('Mercado · 7 ativos');
  const b=await canvas.boundingBox(),left=await page.locator('.hud-top-left').boundingBox(),right=await page.locator('.hud-top-right').boundingBox();
  assert.ok(left.x< b.x && right.x>b.x+b.width);record('desktop HUD horizontal',{canvas:b,left,right});
  await page.screenshot({path:'evidence/desktop.png',fullPage:true});
  await island.hover();await page.locator('.tactical-island.is-expanded').waitFor();
  await page.mouse.move(1,1);await page.locator('.tactical-island.is-idle').waitFor({timeout:7000});record('idle and expansion');
  await island.hover();await page.getByLabel('ATIVO',{exact:true}).selectOption('JUPUSDC');
  await expectContext('JUPUSDC · 7 ativos');
  assert.equal(await canvas.getAttribute('data-focus'),'JUPUSDC');record('focus retains market');
  await page.getByRole('button',{name:'Investigar',exact:true}).click();
  const finding=page.getByTestId('finding');
  await finding.waitFor();assert.equal(await finding.getAttribute('data-symbol'),'JUPUSDC');assert.equal(await island.getAttribute('data-phase'),'finding');
  assert.match(await finding.innerText(),/3\.2/);assert.match(await finding.innerText(),/fixture:si-01:v1/);
  const vol=await page.locator('[data-widget="volume_surge"]').boundingBox(),ev=await page.locator('[data-widget="asset_evidence"]').boundingBox();
  assert.ok(vol.x+vol.width<b.x && ev.x>b.x+b.width);record('finding and widgets share horizontal field',{volume:vol,evidence:ev});
  await page.screenshot({path:'evidence/investigation.png',fullPage:true});
  await page.getByRole('button',{name:'Fechar ASSET EVIDENCE · SIM'}).click();assert.equal(await finding.count(),0);
  await page.getByRole('button',{name:'Evidência',exact:true}).click();await finding.waitFor();record('reopen evidence');
  const header=page.locator('[data-widget="volume_surge"] header'),before=await header.boundingBox();
  await page.mouse.move(before.x+20,before.y+8);await page.mouse.down();await page.mouse.move(before.x+60,before.y+28,{steps:5});await page.mouse.up();
  const after=await header.boundingBox();assert.ok(after.x>before.x+10);record('drag widget within workspace');
  await page.getByRole('button',{name:/FILTRAR SURGES/}).click();
  await expectContext('Mercado · 3 ativos');assert.equal(await finding.count(),0);record('filter invalidates prior evidence');
  await page.screenshot({path:'evidence/surges.png',fullPage:true});
  await page.getByRole('button',{name:'Todos',exact:true}).click();
  const c=await canvas.boundingBox(),size=c.width,min=Math.max(20,size*.05),max=size/2-40,dist=min+(max-min)*(1-8.7/10);
  await canvas.click({position:{x:size/2+dist,y:c.height/2}});await expectContext('JUPUSDC · 7 ativos');record('radar to island focus');
  const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await instrument(mobile);await mobile.goto(origin);await mobile.getByTestId('radar-canvas').waitFor();
  await mobile.getByRole('button',{name:'Expandir',exact:true}).tap();await mobile.getByLabel('ATIVO',{exact:true}).selectOption('JUPUSDC');
  await mobile.getByRole('button',{name:'Investigar',exact:true}).tap();await mobile.getByTestId('finding').waitFor();
  const widths=await mobile.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth,widgets:getComputedStyle(document.querySelector('.widget-tray')).flexDirection}));
  assert.ok(widths.body<=widths.viewport+1,JSON.stringify(widths));assert.equal(widths.widgets,'row');
  await mobile.screenshot({path:'evidence/mobile.png',fullPage:true});record('mobile horizontal widget tray',{widths});
  assert.deepEqual(evidence.errors,[]);assert.deepEqual(evidence.externalRequests,[]);record('no JS errors or external traffic');
}catch(error){evidence.failure=String(error.stack??error);process.exitCode=1}
finally{await browser?.close();server.kill();await writeFile('evidence/qualification.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence,null,2))}
