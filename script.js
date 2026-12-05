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

// ---------- Заявка → /api/lead → Telegram ----------
(() => {
  const form = document.getElementById('lead-form');
  if (!form) return;
  const FALLBACK_PHONE = '+380664001104';
  const FALLBACK_TEXT = '+380 66 400 11 04';
  const status = document.getElementById('lead-status');
  const btn = form.querySelector('button[type="submit"]');
  const f = {
    name: form.elements.name,
    phone: form.elements.phone,
    service: form.elements.service,
    comment: form.elements.comment,
    website: form.elements.website,
  };

  // Український номер: +380 і 9 цифр. Приймаємо пробіли, дужки, дефіси, а також 0XX… та 380…
  function normalizePhone(raw) {
    let d = String(raw || '').replace(/[\s()\-.]/g, '');
    if (/^0\d{9}$/.test(d)) d = '+38' + d;
    else if (/^380\d{9}$/.test(d)) d = '+' + d;
    return /^\+380[1-9]\d{8}$/.test(d) ? d : null;
  }

  function hint(input, text) {
    const el = document.getElementById(input.id + '-hint');
    if (el) el.textContent = text || '';
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
  }

  function checkName() {
    const ok = f.name.value.trim().length > 0;
    hint(f.name, ok ? '' : "Вкажіть ім'я");
    return ok;
  }
  function checkPhone() {
    const v = f.phone.value.trim();
    if (!v) { hint(f.phone, 'Вкажіть номер телефону'); return false; }
    const ok = !!normalizePhone(v);
    hint(f.phone, ok ? '' : 'Номер має бути у форматі +380 XX XXX XX XX');
    return ok;
  }
  function checkService() {
    const ok = !!f.service.value;
    hint(f.service, ok ? '' : 'Оберіть послугу зі списку');
    return ok;
  }

  f.name.addEventListener('blur', checkName);
  f.phone.addEventListener('blur', () => { if (f.phone.value.trim()) checkPhone(); });
  f.phone.addEventListener('input', () => { if (f.phone.getAttribute('aria-invalid') === 'true') checkPhone(); });
  f.name.addEventListener('input', () => { if (f.name.getAttribute('aria-invalid') === 'true') checkName(); });
  f.service.addEventListener('change', checkService);

  function showStatus(kind, html) {
    status.className = 'order__status ' + (kind === 'ok' ? 'is-ok' : 'is-err');
    status.innerHTML = html;
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    status.textContent = ''; status.className = 'order__status';
    const okName = checkName(), okPhone = checkPhone(), okService = checkService();
    if (!(okName && okPhone && okService)) {
      (!okName ? f.name : !okPhone ? f.phone : f.service).focus();
      return;
    }

    const payload = {
      name: f.name.value.trim(),
      phone: normalizePhone(f.phone.value),
      service: f.service.value,
      comment: f.comment.value.trim(),
      website: f.website.value, // пастка: у людей завжди порожнє
      page: location.href,
    };

    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = 'Надсилаємо…';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      let data = null;
      try { data = await res.json(); } catch (_) {}
      if (res.ok && data && data.ok === true) {
        showStatus('ok', 'Заявку надіслано');
        form.reset();
        [f.name, f.phone, f.service].forEach(i => i.removeAttribute('aria-invalid'));
      } else {
        throw new Error('server ' + res.status);
      }
    } catch (_) {
      showStatus('err', 'Не вдалося надіслати заявку, зателефонуйте <a href="tel:' + FALLBACK_PHONE + '">' + FALLBACK_TEXT + '</a>');
    } finally {
      clearTimeout(timer);
      btn.disabled = false;
      btn.textContent = label;
    }
  });
})();
