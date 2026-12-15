(() => {
  const $ = (q, root=document) => root.querySelector(q);
  const menu = $('.menu');
  const toggle = open => {
    $('.top').classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
  };
  menu.onclick = () => toggle(menu.getAttribute('aria-expanded') !== 'true');
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('.top.open')) { toggle(false); menu.focus(); }
  });
  document.addEventListener('click', e => { if(!e.target.closest('.top') || e.target.closest('nav a')) toggle(false); });
  document.addEventListener('focusin', e=>{if (!e.target.closest('.top')) toggle(false)});
})();
