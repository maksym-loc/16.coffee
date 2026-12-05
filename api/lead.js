// Серверна функція Vercel: POST /api/lead → повідомлення в Telegram.
// Змінні середовища (лише на сервері, у налаштуваннях Vercel):
//   TELEGRAM_BOT_TOKEN — токен бота
//   TELEGRAM_CHAT_IDS  — один або кілька chat_id через кому

const SERVICES = ['Бронювання столика', 'Замовлення напоїв заздалегідь', 'Питання'];

// Обмеження частоти: не більше LIMIT заявок з однієї IP за WINDOW_MS.
// Лічильник живе в пам'яті екземпляра функції — це базовий захист, не абсолютний.
const LIMIT = 5;
const WINDOW_MS = 10 * 60 * 1000;
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < WINDOW_MS)) hits.delete(k);
  return list.length > LIMIT;
}

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.headers['x-real-ip'] || (req.socket && req.socket.remoteAddress) || 'unknown';
}

function normalizePhone(raw) {
  let d = String(raw || '').replace(/[\s()\-.]/g, '');
  if (/^0\d{9}$/.test(d)) d = '+38' + d;
  else if (/^380\d{9}$/.test(d)) d = '+' + d;
  return /^\+380[1-9]\d{8}$/.test(d) ? d : null;
}

const str = v => (typeof v === 'string' ? v.trim() : '');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function kyivTime(date) {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).format(date);
}

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { ok: false, error: 'method_not_allowed' });
  }

  if (rateLimited(clientIp(req))) {
    res.setHeader('Retry-After', String(WINDOW_MS / 1000));
    return send(res, 429, { ok: false, error: 'too_many_requests' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = null; } }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return send(res, 400, { ok: false, error: 'empty' });
  }

  // Пастка: справжня людина це поле не бачить. Бот отримує «успіх», але нічого не надсилаємо.
  if (str(body.website)) return send(res, 200, { ok: true });

  const name = str(body.name).slice(0, 100);
  const phone = normalizePhone(body.phone);
  const service = str(body.service);
  const comment = str(body.comment).slice(0, 1000);
  const page = str(body.page).slice(0, 300);

  const errors = [];
  if (!name) errors.push('name');
  if (!phone) errors.push('phone');
  if (!SERVICES.includes(service)) errors.push('service');
  if (errors.length) return send(res, 400, { ok: false, error: 'invalid', fields: errors });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatIds = String(process.env.TELEGRAM_CHAT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!token || !chatIds.length) {
    console.error('lead: TELEGRAM_BOT_TOKEN або TELEGRAM_CHAT_IDS не задані');
    return send(res, 500, { ok: false, error: 'not_configured' });
  }

  const text = [
    '<b>Нова заявка — 16.coffee</b>',
    '',
    `<b>Ім'я:</b> ${esc(name)}`,
    `<b>Телефон:</b> ${esc(phone)}`,
    `<b>Послуга:</b> ${esc(service)}`,
    `<b>Коментар:</b> ${comment ? esc(comment) : '—'}`,
    `<b>Сторінка:</b> ${page ? esc(page) : '—'}`,
    `<b>Час (Київ):</b> ${kyivTime(new Date())}`,
  ].join('\n');

  const results = await Promise.all(chatIds.map(async chat_id => {
    try {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) console.error('lead: Telegram відмовив для', chat_id, r.status, j.description);
      return r.ok && j.ok;
    } catch (e) {
      console.error('lead: помилка мережі для', chat_id, e && e.message);
      return false;
    }
  }));

  // Успіх, якщо заявку отримав хоча б один отримувач.
  if (results.some(Boolean)) return send(res, 200, { ok: true });
  return send(res, 502, { ok: false, error: 'telegram_failed' });
};
