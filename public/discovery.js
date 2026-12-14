const one = (q) => document.querySelector(q),
  all = (q) => [...document.querySelectorAll(q)];
function choose(b) {
  for (const item of b.parentNode.querySelectorAll('button'))
    item.setAttribute('aria-pressed', String(item === b));
}
if (one('#search')) {
  const filter = () => {
    let count = 0;
    const q = one('#search').value.toLowerCase().trim();
    const f = one('.filters [aria-pressed=true]').textContent;
    for (const a of all('#directory .card')) {
      const label = a.querySelector('small').textContent;
      a.hidden = !(
        a.textContent.toLowerCase().includes(q) &&
        (f === 'All' ||
          (f === 'Free' && label.includes('Free')) ||
          (f === 'Creators' && label.startsWith('@')) ||
          (f === 'Xenos' && label.startsWith('Xenos')))
      );
      if (!a.hidden) count++;
    }
    one('#count').textContent = count
      ? count + ' matching service' + (count === 1 ? '' : 's')
      : 'No matching services. Try another search or filter.';
  };
  one('#search').oninput = filter;
  for (const b of all('.filters button'))
    b.onclick = () => {
      choose(b);
      filter();
    };
  for (const b of all('[data-signal]'))
    b.onclick = () => {
      choose(b);
      const i = Number(b.dataset.signal);
      one('.signal').style.setProperty('--angle', [0, 108, -107][i] + 'deg');
      one('#signalLink').href = '/categories/' + ['drawdown', 'volume', 'turnover'][i];
      one('#signalLink').textContent =
        [
          'How far did price fall from its peak?',
          'How unusual is today’s volume?',
          'How fast are reserves turning over?',
        ][i] + ' ↗';
    };
  filter();
} else {
  const toggle = one('#referred');
  function update() {
    const p = JSON.parse(one('[data-plan][aria-pressed=true]').dataset.plan)[
      Number(toggle.getAttribute('aria-checked') === 'true')
    ];
    one('#net').textContent = p.creator / 1e6;
    let offset = 0;
    all('.ring circle').forEach((c, i) => {
      const v = [p.creator, p.affiliate, p.fee, p.service][i];
      all('.share b')[i].textContent = v / 1e6 + ' USDC';
      c.style.strokeDasharray = (100 * v) / p.gross + ' 100';
      c.style.strokeDashoffset = -offset;
      offset += (100 * v) / p.gross;
    });
  }
  toggle.onclick = () => {
    toggle.setAttribute('aria-checked', String(toggle.getAttribute('aria-checked') !== 'true'));
    update();
  };
  for (const b of all('[data-plan]'))
    b.onclick = () => {
      choose(b);
      update();
    };
  update();
}
