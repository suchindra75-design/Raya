// The Home tab: your things on a wall. A lamp shines when the ESP32 says it's on, never just because it was tapped.
// Uses $, api, say and receive's messages from the page, and the light from wall.js.
(() => {
  const DEFS = `<linearGradient id="enamel" x1="0" x2="1"><stop offset="0" stop-color="#BFB398"/><stop offset=".3" stop-color="#F4ECD9"/><stop offset=".62" stop-color="#E3D8BF"/><stop offset="1" stop-color="#AFA388"/></linearGradient>
    <linearGradient id="blade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C9BEA4"/><stop offset="1" stop-color="#7E745D"/></linearGradient>
    <radialGradient id="hub" cx=".38" cy=".32"><stop offset="0" stop-color="#F4ECD9"/><stop offset="1" stop-color="#8F846B"/></radialGradient>`;
  const turns = (n, d) => Array.from({ length: n }, (_, i) => `<path transform="rotate(${i * 360 / n})" d="${d}"/>`).join('');
  const PIC = {
    light: '<svg viewBox="0 0 124 76" aria-hidden="true"><ellipse class="glass" cx="62" cy="66" rx="23" ry="8"/><path class="paint" fill="url(#enamel)" d="M42 4h40c16 12 29 34 35 56q1 6-5 6H12q-6 0-5-6C13 38 26 16 42 4z"/><rect x="54" y="-3" width="16" height="9" rx="2" fill="#070B0D"/></svg>',
    fan: `<svg class="paint" viewBox="-72 -72 144 144" aria-hidden="true"><g class="blades" fill="url(#blade)">${turns(5, 'M-3-12C-15-26-19-48-9-60-1-65 11-61 14-52 13-36 8-22 4-12z')}</g>
      <g fill="none" stroke="#E6DCC5"><circle r="69" stroke-width="3.5"/><g opacity=".6"><circle r="50"/><circle r="32"/>${turns(20, 'M0-15V-68')}</g></g><circle r="15" fill="url(#hub)"/></svg>`,
    switch: '<svg viewBox="0 0 38 54" aria-hidden="true"><rect width="38" height="54" rx="5" fill="#BFB192"/><g class="rock"><rect x="3" y="3" width="32" height="48" rx="3" fill="#FFF9EA"/><path d="M3 27h32v21a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" fill="#D3C6A8"/></g></svg>',
    charge: '<svg viewBox="0 0 34 30" aria-hidden="true"><rect x="1" y="4" width="32" height="12" rx="6" fill="#241B0E"/><rect x="8" y="8.5" width="18" height="3" rx="1.5" fill="#7E745D"/><circle class="led" cx="17" cy="25" r="3.5"/></svg>',
  };
  const ORDER = ['light', 'fan', 'switch', 'charge'];
  const board = $('board'), busy = new Set();
  let home = { online: false, ready: false, devices: [] }, renaming = false, note = '';

  function draw() {
    const { devices, online, ready } = home, on = devices.filter(d => d.on).length;
    $('homestate').textContent = note || (renaming ? 'Tap a name to change it. Raya uses these names too.' : linked === null ? 'Connecting…' : !linked ? 'Can’t reach Raya. Trying again…'
      : !ready ? 'No ESP32 set up yet. The switches work once it’s connected.'
      : !online ? 'The ESP32 isn’t connected. Check its power and Wi-Fi.'
      : !on ? 'Everything is off' : on === 1 ? `${devices.find(d => d.on).name} is on` : `${on} things are on`);
    $('homestate').classList.toggle('trouble', !!note);
    $('alloff').hidden = renaming || !online || !on;
    $('rename').textContent = renaming ? 'Done' : 'Rename';
    board.classList.toggle('renaming', renaming);
    wall.wake();
    if (renaming) return;
    if (board.childElementCount !== devices.length || board.querySelector('input')) build();
    for (const d of devices) {
      const k = board.querySelector(`[data-id="${d.id}"]`), live = linked && online, wait = live && busy.has(d.id);
      k.classList.toggle('on', live && (wait ? k.dataset.want === '1' : !!d.on));     // where the switch sits
      k.classList.toggle('lit', live && !wait && !!d.on);                             // what the ESP32 confirmed
      k.classList.toggle('wait', wait);
      k.setAttribute('aria-checked', String(!!d.on));
      k.setAttribute('aria-disabled', String(!live));
      k.setAttribute('aria-label', d.name);
      k.querySelector('.name').textContent = d.name;
      const is = k.querySelector('.is');                                             // a lamp says it with light
      if (is) is.textContent = !live ? '' : wait ? 'Switching' : d.on ? 'On' : 'Off';
    }
  }
  function build() {
    board.replaceChildren(...[...home.devices].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map(d => {
      const k = document.createElement(renaming ? 'label' : 'button');
      k.className = 'key ' + d.kind; k.dataset.id = d.id;
      if (renaming) {
        const i = document.createElement('input');
        i.value = d.name; i.maxLength = 24; i.setAttribute('aria-label', `Name for ${d.name}`); i.enterKeyHint = 'done';
        i.onchange = () => rename(d, i);
        i.onkeydown = e => { if (e.key === 'Enter') i.blur(); };
        k.append(i);
      } else {
        k.type = 'button'; k.setAttribute('role', 'switch');
        const words = '<span class="name"></span>' + (d.kind === 'light' ? '' : '<span class="is"></span>');
        k.innerHTML = PIC[d.kind] + (d.kind === 'fan' ? `<span class="tag">${words}</span>` : words);
        k.onclick = () => flip(k, d.id);
      }
      return k;
    }));
  }

  let noteTimer = 0;
  function tell(text) {
    note = text; clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note = ''; draw(); }, 6000);
    draw();
  }
  async function send(path, body) {
    let r, d = {};
    try { r = await api(`/api/home/${path}`, body); d = await r.json(); }
    catch { return 'Raya didn’t answer, so check the device itself.'; }
    if (d.devices) home = d;
    return r.ok ? '' : d.text || 'That didn’t work. Try again.';
  }
  async function flip(key, id) {
    if (busy.has(id)) return;
    if (!home.online) return tell(home.ready ? 'Not switched. The ESP32 isn’t connected.' : 'Not switched. No ESP32 is set up yet.');
    const want = !home.devices.find(d => d.id === id).on;
    note = ''; busy.add(id); key.dataset.want = want ? '1' : '0';
    navigator.vibrate?.(12);
    draw();
    const wrong = await send('set', { id, on: want });
    busy.delete(id);
    wrong ? tell(wrong) : draw();
  }
  async function rename(d, input) {
    const wrong = await send('rename', { id: d.id, name: input.value });
    if (wrong) { input.value = d.name; tell(wrong); } else d.name = input.value.trim();
  }

  $('alloff').onclick = async () => {
    $('alloff').disabled = true;
    const wrong = await send('set', { id: 'all', on: false });
    $('alloff').disabled = false;
    wrong ? tell(wrong) : draw();
  };
  $('rename').onclick = () => { renaming = !renaming; note = ''; build(); draw(); };

  // ── The light ──
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  defs.setAttribute('width', 0); defs.setAttribute('height', 0); defs.setAttribute('aria-hidden', 'true');
  defs.style.position = 'absolute'; defs.innerHTML = `<defs>${DEFS}</defs>`;
  document.body.append(defs);

  const glow = {};
  let speed = 0, turn = 0;
  function light(dt) {
    const live = linked && home.online && !renaming, lamps = [];
    let moving = false, fan = null, sum = 0;
    for (const k of board.querySelectorAll('.light, .fan')) {
      const d = home.devices.find(x => x.id === k.dataset.id), wait = busy.has(d.id);
      if (d.kind === 'fan') {
        const to = live && d.on && !wait ? 5.4 : 0, r = k.querySelector('svg')?.getBoundingClientRect();
        if (!r) continue;
        speed = wall.ease(speed, to, 1.6, dt);
        if (speed && !wall.calm) { turn = (turn + speed * dt) % (Math.PI * 2); moving = true; }
        k.querySelector('.blades').setAttribute('transform', `rotate(${(turn * 180 / Math.PI).toFixed(1)})`);
        fan = { x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2, turn };
        continue;
      }
      const to = !live ? 0 : wait ? .25 : +!!d.on, r = k.querySelector('.glass')?.getBoundingClientRect();
      glow[d.id] = wall.ease(glow[d.id] ?? 0, to, 9, dt);
      moving ||= glow[d.id] !== to;
      sum += glow[d.id];
      if (r) lamps.push({ x: r.x + r.width / 2, y: r.bottom - 2, on: glow[d.id] });
    }
    board.style.setProperty('--lit', renaming ? 1 : (.66 + .34 * Math.min(1, sum * .6)).toFixed(3));
    return { lamps, fan, moving, top: board.getBoundingClientRect().top };
  }

  let linked = null;                                     // null while connecting, before we know
  wall.scene($('home'), light);
  window.homeChanged = m => { home = m; draw(); };
  window.homeLink = up => { linked = up; draw(); };
  draw();
})();
