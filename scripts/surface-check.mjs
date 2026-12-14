import assert from 'node:assert/strict';

export async function review(p, name) {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(150);
  const panel = p.locator('.si-sheet');
  if (await panel.count()) {
    const centered = await panel.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return (
        Math.abs(box.left + box.right - innerWidth) < 2 &&
        Math.abs(box.top + box.bottom - innerHeight) < 2 &&
        box.top >= 0 &&
        box.left >= 0 &&
        el.scrollWidth <= el.clientWidth + 1
      );
    });
    assert(centered, name + ' must fit and stay centered');
  }
  if (!(await p.evaluate(() => !!window.axe)))
    await p.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
  const issues = await p.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    });
    return result.violations.map((v) => [
      v.id,
      v.nodes.length,
      v.nodes.slice(0, 4).map((n) => [n.target.join(' '), n.failureSummary?.slice(0, 130)]),
    ]);
  });
  if (issues.length) console.log('Accessibility', name, JSON.stringify(issues));
  return issues.length;
}
export async function checkSurfaces({ origin, page, shot, nav, click }) {
  const p = await page(1440, 900);
  const api = [];
  p.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/api/')) api.push([path, r.method(), r.headers().cookie]);
  });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.route('**/api/community', route => route.fulfill({ json: { invite: 'https://t.me/+TestFixtureOnly' } }));
  await p.goto(origin);
  await p.locator('#community .community-link').waitFor();
  await p
    .locator('.quote-caption')
    .getByText(/CoinGecko/)
    .waitFor();
  let issues = await review(p, 'landing');
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 700],
  ]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => scrollTo(0, 0));
    await shot(p, 'landing-' + width);
    if(width===1440 || width===320) await p.locator('#economy').screenshot({path:'evidence/space-test-economy-'+width+'.png',style:'.site-bar,.skip{visibility:hidden!important}'});
    const failures = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.site-bar,.hero-copy,.ae,.calculator,.story,.demo,.demo-head,.flow-head,.flow-sub,.demo-plot,.demo-body,.faq,.features,.stack,.persona,.site-foot,.bubble,.find,.entry,.choices,.rule-card,.rule-row,.rule-note',
        ),
      ]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.left < -1 ||
            r.right > innerWidth + 1 ||
            (getComputedStyle(el).overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1)
          );
        })
        .map((el) => el.className),
    );
    assert.deepEqual(failures, [], 'overflow ' + width + JSON.stringify(failures));
  }
  assert.equal(await p.evaluate(() => document.getAnimations().length), 0);
  const referralToggle=p.getByRole('switch',{name:'Referred purchase'});
  await referralToggle.click();
  await p.locator('.calculator').getByText('0.8972 USDC').waitFor();
  await referralToggle.click();
  await p.locator('.calculator').getByText('0.7472 USDC').waitFor();
  await click(p, 'Navigation menu');
  assert(
    await p
      .locator('#site-nav a')
      .first()
      .evaluate((e) => e === document.activeElement),
  );
  await p.keyboard.press('Escape');
  assert(await p.locator('.burger').evaluate((e) => e === document.activeElement));
  assert.equal(await p.locator('.burger').getAttribute('aria-expanded'), 'false');
  await click(p, 'Replay');
  const previewSlider = p.getByRole('slider', { name: 'Replay position' });
  const controls = p.locator('.tour-flow :is(.flow-head, .flow-sub) button:visible');
  assert(await controls.evaluateAll((buttons) => buttons.length >= 9 && buttons.every((button) => {
    const box = button.getBoundingClientRect();
    const panel = button.closest('.market-flow').getBoundingClientRect();
    return box.width >= 31 && box.height >= 30 && box.right <= panel.right &&
      box.left >= panel.left && button.scrollWidth <= button.clientWidth + 1;
  })), 'Landing controls must fit the panel and keep their touch targets');
  await previewSlider.focus();
  await previewSlider.press('ArrowRight');
  assert.equal(await previewSlider.inputValue(), '1');
  await click(p, 'Exit replay');
  await p.locator('[data-hint="Explore BONK"]').click();
  assert.match(await p.locator('.demo-plot .name').innerText(), /Bonk/);
  await click(p, 'Practice');
  await p.getByLabel('Practice size in USD').fill('100');
  assert.match(await p.locator('.demo output').innerText(), /5,000,000 BONK/);
  await p.getByLabel('Practice size in USD').fill('-5');
  assert.match(await p.locator('.demo output').innerText(), /Enter/);
  await click(p, 'Share');
  assert.match(await p.locator('.demo-body').innerText(), /preview/i);
  const rule = p.getByRole('slider', { name: /Fall from peak/ });
  await rule.press('Home');
  assert.match(await p.locator('.rule-note').innerText(), /Threshold reached[\s\S]*BONK/);
  const assetPicker = p.getByRole('combobox', { name: 'Rule preview asset' });
  await assetPicker.press('Enter');
  await assetPicker.press('Home');
  await assetPicker.press('Escape');
  assert.match(await assetPicker.innerText(), /BONK/);
  await assetPicker.click();
  await p.locator('.si-choice-list [data-value="solana"]').click();
  await rule.press('End');
  assert.match(await p.locator('.rule-note').innerText(), /Below threshold[\s\S]*SOL/);
  await click(p, 'Tide');
  await click(p, 'Analytical');
  assert.match(await p.locator('.bubble').innerText(), /Seven-day/);
  assert(
    api.every(
      ([path, method, cookie]) => ['/api/market', '/api/icons', '/api/community'].includes(path) && method === 'GET' && !cookie,
    ),
  );
  assert(
    !(await p.evaluate(() =>
      performance.getEntriesByType('resource').some((e) => e.name.includes('/assets/terminal-')),
    )),
  );
  api.length = 0;
  await p.getByRole('link', { name: 'Set up my agent' }).click();
  await p.getByPlaceholder('your_handle').waitFor();
  assert(
    !(await p.evaluate(() =>
      performance.getEntriesByType('resource').some((e) => e.name.includes('/assets/Landing-')),
    )),
  );
  await p.setViewportSize({ width: 1280, height: 800 });
  issues += await review(p, 'setup');
  const mascot = p.locator('.guest-setup .orbit-stage .xenos img');
  assert(await mascot.isVisible() && await mascot.evaluate(img => img.clientWidth >= 160 && img.naturalWidth > 0));
  assert(!api.some(([path]) => path === '/api/icons'), 'Setup should skip workspace icons');
  await p.setViewportSize({ width: 320, height: 568 });
  assert(await mascot.isVisible() && await mascot.evaluate(img => img.clientWidth >= 40));
  assert(await p.locator('.si-frame').evaluate(e => e.scrollHeight <= e.clientHeight));
  await click(p, 'Explore without an account ↗');
  await p.locator('.guest-terminal .market-flow').waitFor();
  await click(p, 'Replay');
  await click(p, 'Exit replay');
  await p.evaluate(() => {
    window.phantom = { solana: {
      isPhantom: true,
      connect: () => new Promise((resolve, reject) => {
        window.failConnection = () => reject({code:-32603,message:'Unexpected error'});
        window.declineConnection = () => reject({ code: 4001 });
        window.acceptConnection = () => resolve({ publicKey: '11111111111111111111111111111111' });
      }),
      signMessage: () => { throw Error('Guest must never sign'); },
    } };
  });
  await click(p, 'Wallet');
  await click(p, 'Connect Phantom');
  await p.getByText('Waiting for Phantom…').waitFor();
  await p.evaluate(() => window.failConnection());
  await p.getByText(/Phantom · Connection failed \(-32603\)/).waitFor();
  await p.getByRole('link',{name:/Phantom connection help/}).waitFor();
  await click(p, 'Connect Phantom');
  await p.evaluate(() => window.declineConnection());
  await p.getByText('Connection declined in Phantom.').waitFor();
  await click(p, 'Connect Phantom');
  await p.evaluate(() => window.acceptConnection());
  await p.locator('.funds').getByText(/Slot 42/).waitFor();
  assert(await p.locator('.si-sheet').evaluate(el => el.scrollWidth <= el.clientWidth));
  await click(p, 'Clear wallet view');
  assert.equal(await p.locator('.funds').count(), 0);
  await click(p, 'Close');
  await p.evaluate(() => { delete window.phantom; });
  await click(p, 'Sign in or join ↗');
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.getByPlaceholder('your_handle').fill('surface_check');
  await p.locator('[type=password]').fill('isolated-preview');
  await click(p, 'Continue');
  await click(p, 'Continue');
  assert.equal(await p.getByRole('combobox',{name:'Voice'}).innerText(), 'Analytical');
  assert.equal(await p.getByRole('button', { name: 'Tide' }).getAttribute('aria-pressed'), 'true');
  await click(p, 'Continue');
  await click(p, 'Create workspace');
  await p.locator('.workspace .agent-toggle').waitFor();
  assert.equal(new URL(p.url()).pathname, '/app');
  issues += await review(p, 'workspace');
  await click(p, 'Investigate SOL');
  await p.getByText('Largest interval move · 7d', { exact: true }).waitFor();
  await p.getByText('Check data price', { exact: true }).waitFor();
  issues += await review(p, 'research');
  await shot(p, 'research');
  await click(p, 'Save market evidence');
  await p.getByText('Private analysis · 7 days', { exact: true }).first().waitFor();
  await p.keyboard.press('Escape');
  const chartWidth = async () => (await p.locator('.market-flow').boundingBox()).width;
  const normal = await chartWidth();
  await click(p, 'Expand Market Flow');
  assert((await chartWidth()) > normal);
  await p.keyboard.press('Escape');
  assert.equal(await chartWidth(), normal);
  await p.getByLabel('Group flows by').click();
  await p.locator('.si-choice-list [data-value="Together"]').click();
  assert.match(await p.locator('.flow-tag').nth(1).innerText(), /r [01]\.\d+/);
  await p.locator('.flow-peak').first().click();
  await p.locator('.flow-note .flow-compare').waitFor();
  // Wait for the selected sample to replace any ambient alert already on screen.
  await p
    .locator('.speech')
    .filter({ hasText: /largest historical interval move/ })
    .waitFor();
  assert(await p.locator('.rover.docked').isVisible(), 'reduced motion keeps the speaker in its socket');
  issues += await review(p, 'pinned sample');
  const before = await p.locator('.pin-step span').innerText();
  assert(await p.locator('.flow-detail').evaluate((e) => e === document.activeElement));
  await p.keyboard.press('ArrowRight');
  assert.notEqual(await p.locator('.pin-step span').innerText(), before);
  await click(p, 'Previous sample');
  assert.equal(await p.locator('.pin-step span').innerText(), before);
  await shot(p, 'flow-compare');
  await p.locator('.flow-actions').getByText('Replay here').click();
  const slider = p.getByRole('slider', { name: 'Replay position' });
  assert(Number(await slider.inputValue()) > 0);
  await slider.press('Home');
  assert.equal(await slider.inputValue(), '0');
  await click(p, 'Play replay');
  await p.waitForFunction(() => Number(document.querySelector('.flow-axis input').value) > 0);
  await click(p, 'Pause replay');
  issues += await review(p, 'replay');
  await shot(p, 'replay');
  await click(p, 'Exit replay');
  await p.locator('[data-hint="Focus BONK"]').click();
  assert.equal(await p.locator('.flow-tag').count(), 1);
  await p.getByText('Investigate BONK', { exact: true }).waitFor();
  await p.getByLabel('Compare with').click();
  await p.locator('.si-choice-list [data-value="solana"]').click();
  assert.match(await p.locator('.flow-key.second').innerText(), /SOL/);
  const solStart = 140 * (1 + 0.022 * Math.sin(55 / 5) + 0.011 * Math.sin(55 / 2));
  const solReturn = 100 * (140 / solStart - 1);
  assert.equal(
    await p.locator('.flow-key.second strong').innerText(),
    (solReturn >= 0 ? '+' : '') + solReturn.toFixed(2) + '%',
  );
  await shot(p, 'pair');
  await p.locator('.flow-peak').first().click();
  assert.match(await p.locator('.flow-compare').innerText(), /SOL/);
  await click(p, 'Ask');
  assert.match(await p.locator('.island-input').inputValue(), /BONK.*approximate.*SOL/);
  assert(!api.some(([path]) => path.startsWith('/api/analyst/')));
  await p.locator('.island-input').fill('');
  await p.keyboard.press('Escape');
  await click(p, 'Close evidence');
  issues += await review(p, 'focus');
  await click(p, 'Replay');
  assert.match(await p.locator('.return-key').innerText(), /SOL/);
  assert.equal(await p.locator('.flow-tag').count(), 1);
  await click(p, 'Exit replay');
  assert.equal(await p.locator('.flow-tag').count(), 1);
  await click(p, 'Flow');
  await p.locator('.flow-peak').first().click();
  await click(p, 'Trade now');
  await p.getByPlaceholder('0.00').waitFor();
  await p.locator('.speech').waitFor({ state: 'hidden' });
  await p.keyboard.press('Escape');
  await click(p, 'Close evidence');
  await p.keyboard.press('/');
  await p.getByRole('searchbox').waitFor();
  assert(await p.getByRole('searchbox').evaluate((e) => e === document.activeElement));
  await p.getByRole('searchbox').fill('RAY');
  await click(p, 'Watch RAY');
  await p.getByRole('button', { name: 'Watching RAY' }).waitFor();
  await p.getByRole('searchbox').fill('');
  await click(p, 'Volume');
  issues += await review(p, 'discover');
  await shot(p, 'discover');
  await p.locator('[data-hint="Inspect RAY"]').click();
  await p.getByText('Investigate RAY', { exact: true }).waitFor();
  await p.locator('.agent-toggle').click();
  issues += await review(p, 'agent');
  await p.keyboard.press('Escape');
  await nav(p, 'Wallet');
  issues += await review(p, 'wallet');
  await p.keyboard.press('Escape');
  await nav(p, 'Trade');
  issues += await review(p, 'trade');
  await p.getByPlaceholder('0.00').fill('120');
  await click(p, 'Review trade');
  await p.locator('.quote-review').waitFor();
  issues += await review(p, 'trade review');
  await p.keyboard.press('Escape');
  await p.goto(origin);
  await p.locator('.hero .primary').click();
  await p.locator('.workspace .agent-toggle').waitFor();
  assert.equal(await p.locator('.watchlist .sym').count(), 4);
  await p.close();
  const offline = await page(390, 844);
  await offline.route('**/api/market?preview=*', (r) => r.fulfill({ status: 503, body: '{}' }));
  await offline.goto(origin);
  await offline
    .locator('.quote-caption')
    .getByText(/Illustrative/)
    .waitFor();
  await click(offline, 'Pause animations');
  assert.equal(
    await offline.locator('.art .xenos img').evaluate((e) => getComputedStyle(e).animationPlayState),
    'paused',
  );
  await click(offline, 'Resume animations');
  await click(offline, 'Navigation menu');
  await offline.locator('.mobile-sign').click();
  await offline.getByText('Welcome back.').waitFor();
  await offline.close();
  const developer = await page(1440, 900);
  await developer.goto(origin + '/developers');
  await developer.getByText('Preview · Sales disabled').waitFor();
  await developer.getByRole('button', { name: /Return correlation/ }).click();
  await developer.getByLabel('Peer asset ID').fill('raydium');
  assert.match(await developer.locator('pre').innerText(), /raydium/);
  await click(developer, 'TypeScript');
  assert.match(await developer.locator('pre').innerText(), /recoveryKey/);
  await click(developer, 'MCP');
  assert.equal(JSON.parse(await developer.locator('pre').innerText()).name, 'si_preview');
  await click(developer, 'HTTP');
  issues += await review(developer, 'developers');
  for (const width of [1440, 820, 390, 320]) {
    await developer.setViewportSize({ width, height: 900 });
    await shot(developer, 'developers-' + width);
    assert(await developer.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await developer.getByRole('link', { name: 'Explorer', exact: true }).click();
  await developer.getByText('No public receipts yet').waitFor();
  assert(await developer.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  issues += await review(developer, 'explorer');
  await shot(developer, 'explorer');
  await developer.close();
  console.log(
    'Surfaces · 5 widths · reduced motion · personalization · discover · session · offline · WCAG violations',
    issues,
  );
  return issues;
}
