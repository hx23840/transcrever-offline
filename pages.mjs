import { readFileSync } from 'node:fs';
import { routes } from './routes.js';
export { routes };
function read(name) {
  return readFileSync(
    new URL('./site/' + name + '.html', import.meta.url),
    'utf8'
  );
}
// Decorative assets come only from the local project, never from a recording.
function artwork(name) {
  return readFileSync(new URL('./site/' + name + '.svg', import.meta.url), 'utf8')
    .trim()
    .replace('<svg ', '<svg aria-hidden="true" focusable="false" class="' + name + '" ');
}
function onlineOffer(locale, page, placement) {
  const pt = locale === 'pt';
  const editor = placement === 'editor';
  const title = editor
    ? pt ? 'Precisa separar as falas?' : 'Need speaker labels?'
    : pt ? 'Mais de 10 minutos ou várias vozes?' : 'Over 10 minutes or multiple speakers?';
  const detail = pt
    ? 'Transcrição paga online. Escolha o arquivo de novo no Transcrever.'
    : 'Paid online transcription. Select your file again on Transcrever.';
  const url = pt ? 'https://transcrever.net/' : 'https://transcrever.net/en/pricing';
  const query = 'utm_source=free&amp;utm_medium=referral&amp;utm_campaign=offline&amp;utm_content=' + page + '_' + placement;
  return `<div class="onlineOffer ${placement}">
    <div><strong>${title}</strong><small>${detail}</small></div>
    <a href="${url}?${query}" target="_blank" rel="noopener noreferrer">${pt ? 'Ver preço por arquivo' : 'See paid plans'}<svg aria-hidden="true"><use href="#arrow"/></svg></a>
  </div>`;
}

export function renderPage(path) {
  const [locale, name] = routes[path];
  const page = read(name);
  const slots = new Map(
    Array.from(
      page.matchAll(/<template id="([a-z]+)">([\s\S]*?)<\/template>/g),
      ([, key, value]) => [key, value.trim()]
    )
  );
  let shell = read(locale + '-shell');
  if (path === '/' || path === '/en/') {
    const [prefix, ...sections] = shell.split(/<!-- slot:(\w+) -->/);
    const blocks = new Map();
    for (let i = 0; i < sections.length; i += 2) {
      blocks.set(sections[i], sections[i + 1]);
    }
    for (const key of ['working', 'sample', 'result', 'modal']) {
      if (!blocks.get(key)) throw new Error('Missing shell section ' + key);
      slots.set(key, blocks.get(key));
    }
    slots.set('switch', shell.match(/<a class="switch" .*?<\/a>/)[0]);
    slots.set('logo', artwork('logo'));
    slots.set('waveform', artwork('waveform'));
    shell =
      prefix
        .replace('<body>', '<body class="landing">')
        .replace(
          '</head>',
          '<link rel="stylesheet" href="/landing.css"></head>'
        ) +
      read('landing') +
      blocks.get('modal');
  }
  const html = shell.replace(/\{\{([a-z]+)\}\}/g, (_, key) => {
    if (!slots.has(key)) throw new Error('Missing ' + key + ' in ' + name);
    return slots.get(key);
  });
  return html
    .replace('<!-- paid-upload -->', onlineOffer(locale, name, 'upload'))
    .replace('<!-- paid-editor -->', onlineOffer(locale, name, 'editor'));
}
