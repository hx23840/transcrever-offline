import { routes } from './pages.mjs';
const homeLanguages = new Map([
  ['pt-BR', '/'],
  ['en', '/en/'],
]);

function alternates(origin, route, homeLanguages, xml = false) {
  if (![...homeLanguages.values()].includes(route)) return [];
  return Array.from([...homeLanguages, ['x-default', '/']], ([lang, path]) => {
    const attrs = `rel="alternate" hreflang="${lang}" href="${origin}${path}"`;
    return xml ? `<xhtml:link ${attrs} />` : `<link ${attrs}>`;
  });
}

// The visible headings and answers are the source for the page metadata.
export function discovery(source, origin, preview, path, options = {}) {
  const { homes = homeLanguages, paths = Object.keys(routes) } = preview
    ? options
    : {};
  const plain = (html) => html.replace(/<[^>]+>/g, '').trim();
  const title = source.match(/<title>(.*?)<\/title>/)[1];
  const description = source.match(/name="description" content="([^"]+)"/)[1];
  const name = 'Transcrever Offline';
  const lang = source.match(/<html lang="([^"]+)"/)[1];
  const pt = lang === 'pt-BR';
  const route = path || homes.get(lang);
  const url = origin + route;
  const image =
    lang === 'en' || lang === 'pt-BR'
      ? origin + (pt ? '/preview.png' : '/english-preview.png')
      : undefined;
  const faq = Array.from(
    source.matchAll(
      /<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/gs
    ),
    ([, q, a]) => ({
      '@type': 'Question',
      name: plain(q),
      acceptedAnswer: { '@type': 'Answer', text: plain(a) },
    })
  );
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': origin + '/#website',
        url: origin + '/',
        name,
        inLanguage: lang,
      },
      {
        '@type': 'WebApplication',
        '@id': url + '#app',
        name,
        url,
        description,
        image,
        inLanguage: lang,
        isAccessibleForFree: true,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Web',
        browserRequirements: 'JavaScript, WebAssembly, Web Audio',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: pt ? 'BRL' : 'USD',
        },
      },
      {
        '@type': 'FAQPage',
        '@id': url + (pt ? '#duvidas' : '#faq'),
        url: url + (pt ? '#duvidas' : '#faq'),
        inLanguage: lang,
        mainEntity: faq,
      },
    ],
  };
  const tags = [
    ...alternates(origin, route, homes),
    '<link rel="canonical" href="' + url + '">',
    '<meta name="robots" content="' +
      (preview
        ? 'noindex, nofollow'
        : 'index, follow, max-image-preview:large') +
      '">',
    ...Object.entries({
      'og:type': 'website',
      'og:site_name': name,
      'og:title': title,
      'og:description': description,
      'og:url': url,
      ...(image && {
        'og:image': image,
        'og:image:width': '1200',
        'og:image:height': '630',
        'og:image:alt': title,
      }),
      'og:locale': (preview && options.locale) || (pt ? 'pt_BR' : 'en_US'),
      'twitter:card': image ? 'summary_large_image' : 'summary',
      'twitter:title': title,
      'twitter:description': description,
      ...(image && { 'twitter:image': image }),
    }).map(
      ([key, value]) =>
        '<meta ' +
        (key.startsWith('og:') ? 'property' : 'name') +
        '="' +
        key +
        '" content="' +
        value +
        '">'
    ),
    '<script type="application/ld+json">' +
      JSON.stringify(data).replaceAll('<', '\\u003c') +
      '</script>',
  ];
  return {
    html: source.replace('<!-- discovery -->', () => tags.join('\n')),
    robots: preview
      ? 'User-agent: *\nDisallow: /\n'
      : 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n',
    sitemap:
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' +
      paths
        .map(
          (p) =>
            `<url><loc>${origin}${p}</loc>${alternates(origin, p, homes, true).join('')}</url>`
        )
        .join('') +
      '</urlset>',
  };
}
