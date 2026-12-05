// Плавний перехід до розділу + підсвічування розділу після прибуття + активний пункт меню
(() => {
  const header = document.querySelector('.top');
  const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function arrive(el) {
    el.classList.remove('arrive');
    void el.offsetWidth; // перезапуск анімації
    el.classList.add('arrive');
    el.addEventListener('animationend', () => el.classList.remove('arrive'), { once: true });
  }

  function scrollToEl(el) {
    const offset = header.offsetHeight + 16;
    const to = el.getBoundingClientRect().top + window.scrollY - offset;
    const from = window.scrollY;
    const dist = to - from;
    const dur = 850; // мс: плавний перехід менше ніж за секунду
    let start;
    function step(now) {
      start ??= now;
      const t = Math.min(1, (now - start) / dur);
      window.scrollTo(0, from + dist * ease(t));
      if (t < 1) requestAnimationFrame(step); else arrive(el);
    }
    requestAnimationFrame(step);
  }

  const links = [...document.querySelectorAll('.top__nav a')];
  let locked = false; // після кліку активним лишається натиснутий пункт, доки людина сама не прокрутить
  const setActive = a => links.forEach(l => l.classList.toggle('is-active', l === a));
  ['wheel', 'touchmove', 'keydown'].forEach(ev => window.addEventListener(ev, () => { locked = false; }, { passive: true }));

  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      const id = a.getAttribute('href').slice(1);
      const el = document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      const navLink = links.find(l => l.getAttribute('href') === '#' + id);
      if (navLink) { setActive(navLink); locked = true; }
      history.replaceState(null, '', '#' + id);
      scrollToEl(el);
    });
  });

  // активний пункт меню під час прокрутки
  const map = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting && !locked) setActive(map.get(en.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  map.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
})();
