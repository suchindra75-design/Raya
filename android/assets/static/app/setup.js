// Shown for a tab that isn't set up yet.
const raya = location.pathname === '/raya', $ = q => document.querySelector(q);
$('h1').textContent = raya ? 'Talk to Raya from here' : 'Connect this phone';
$('ol').append(...(raya
  ? ['Install Tailscale on the Mac and on this phone, and sign in to both with the same account.',
     'In Raya on the Mac, open Settings, Remote, and turn on Always available.',
     'Plug this phone into the Mac and run: python tools/phone_app.py']
  : ['Plug this phone into the Mac.', 'Open Raya’s folder in Terminal and run: python tools/phone_app.py'])
  .map(t => Object.assign(document.createElement('li'), { textContent: t })));
$('#todo p').textContent = raya ? 'Raya runs on the Mac, so it has to be awake. Home works without it.' : '';
$(`[data-tab=${raya ? 'raya' : 'home'}]`).setAttribute('aria-current', 'page');
$(`[data-tab=${raya ? 'home' : 'raya'}]`).onclick = () => window.RayaApp?.show(raya ? 'home' : 'raya');
