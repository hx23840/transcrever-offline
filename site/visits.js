// SPDX-License-Identifier: GPL-3.0-or-later
// PVUV's cookieless pageview format. Keep the recorder free of remote scripts
// and click tracking, including user-defined labels in the local library.
const siteId = '';
const siteOrigin = '';
function countVisit() {
  const { origin, pathname } = location;
  if (
    !siteId || origin !== siteOrigin ||
    !navigator.onLine ||
    navigator.globalPrivacyControl ||
    navigator.doNotTrack === '1' ||
    document.querySelector('link[rel="canonical"]')?.href !== origin + pathname
  )
    return;

  try {
    if (localStorage.getItem('pvuv_ignore') === 'true') return;
    const event = {
      s: siteId,
      e: 'pageview',
      u: origin + pathname,
      p: { host: location.hostname },
      cl: 1,
      vid: 'cl-' + crypto.randomUUID(),
      sid: crypto.randomUUID(),
      ceid: crypto.randomUUID().replaceAll('-', ''),
      ts: Date.now(),
      lang: navigator.language,
      sw: screen.width,
      sh: screen.height,
      x: navigator.webdriver ? { x1: 1 } : {},
    };
    fetch('https://in.pvuv.ai/in', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(event),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Storage and network access are optional, including in private tabs.
  }
}

if (document.prerendering)
  document.addEventListener('prerenderingchange', countVisit, { once: true });
else countVisit();
