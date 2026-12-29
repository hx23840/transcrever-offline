import { downloadState, catalog, languageName, pack, tag } from './packs.js';
import * as library from './library.js';
import { cues, clock, render } from './transcript.js';

const $ = (id) => document.getElementById(id);
const audio = $('audio');
const landing = document.body.classList.contains('landing');
function filesPanel(open) {
  $('library').hidden = !open;
  $('files').setAttribute('aria-expanded', String(open));
  if (open) {
    $('library').scrollIntoView({ block: 'nearest' });
    $('closeFiles').focus({ preventScroll: true });
  }
}
let job,
  url,
  recording,
  lines = [],
  name,
  dirty = false;
function view(id) {
  document.body.classList.toggle('editing', id === 'result');
  for (const key of ['home', 'working', 'result']) $(key).hidden = key !== id;
  $('alert').hidden = true;
  if (landing) {
    filesPanel(false);
    document.querySelector('article').hidden = id !== 'home';
    document.querySelector('footer').hidden = id !== 'home';
    $('files').disabled = id === 'working';
    $('sidebar').hidden = $('openMenu').hidden = id !== 'home';
  } else $('library').hidden = id !== 'home';
  $('intro').hidden = id === 'result';
  if (id === 'result') {
    $('lines').scrollTop = 0;
    $('back').focus({ preventScroll: true });
  } else $('workspace').scrollIntoView({ block: 'start', behavior: 'instant' });
}
function warn(message) {
  $('alert').hidden = false;
  $('alert').textContent = message;
  if (landing && $('result').hidden) $('alert').scrollIntoView({ block: 'nearest' });
}
async function install() {
  const reg = await navigator.serviceWorker.register('/sw.js');
  if (!reg.active && reg.installing) {
    const worker = reg.installing;
    await new Promise((resolve, reject) => {
      const check = () => {
        if (worker.state === 'redundant') reject(new Error('cache'));
        if (worker.state === 'activated') resolve();
      };
      worker.addEventListener('statechange', check);
      check();
    });
  }
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', resolve, {
        once: true,
      })
    );
  }
}
const locale = document.documentElement.lang;
const en = locale === 'en';
const pageData = JSON.parse($('locale-data')?.textContent || 'null');
const localize = (pt, eng) => pageData?.messages[eng] ?? (en ? eng : pt);
const defaultCode = locale === 'pt-BR' ? 'pt' : locale;
const picker = $('language');
const label = (code) => languageName(code || 'pt', locale);
const manifest = catalog(picker, locale, defaultCode);
let sequence = 0;
function state(title, help, ready = false, busy = false) {
  $('status').textContent = title;
  $('status').title = help;
  if (!landing) $('miniState').textContent = title;
  $('status').classList.toggle('ok', ready);
  $('install').hidden = ready || busy;
  if (!landing) {
    $('cacheInfo').textContent = help;
    $('retry').hidden = $('install').hidden;
  }
}
function done(code) {
  state(
    localize('Pronto para uso offline', 'Ready for offline use') +
      ' · ' +
      label(code),
    localize(
      'Você já pode desconectar a internet.',
      'You can disconnect from the internet.'
    ),
    true
  );
}
function unavailable() {
  state(
    localize('Idioma indisponível offline', 'Language unavailable offline'),
    localize(
      'Confira a conexão e o espaço disponível.',
      'Check your connection and free space.'
    )
  );
}
const setup = document.createElement('section');
setup.id = 'download';
setup.hidden = true;
setup.innerHTML = `
  <div class="downloadRow"><strong id="downloadLabel" role="status"></strong><b id="downloadPercent"></b></div>
  <progress id="downloadBar" aria-labelledby="downloadLabel" max="100"></progress>
  <div class="downloadRow"><span id="downloadBytes"></span><span id="downloadTime"></span></div>
  <button class="quiet" id="downloadAction" type="button"></button>`;
const setupRow = $('install').closest('.setup');
setupRow.after(setup);
const setupText = $('install').textContent;
const pauseText = localize('Pausar download', 'Pause download');
const resumeText = localize('Continuar download', 'Resume download');
const waitingText = localize(
  'Sem conexão. O download continuará quando a internet voltar.',
  'Offline. The download will resume when you reconnect.'
);
const pausedText = localize('Download pausado', 'Download paused');
const downloadingText = localize('Baixando', 'Downloading');
const checkingText = localize(
  'Concluindo o preparo offline…',
  'Finishing offline setup…'
);
const estimating = localize('Calculando tempo…', 'Estimating time…');
const timeLeft = localize('Restam cerca de {time}', 'About {time} left');
const failedText = localize(
  'Confira a conexão e o espaço livre para continuar.',
  'Check your connection and free space to continue.'
);
const reconnecting = localize('Reconectando…', 'Reconnecting…');
const retryText = localize('Tentar novamente', 'Try again');
const formatMB = new Intl.NumberFormat(locale, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const formatDuration = new Intl.NumberFormat(locale, {
  style: 'unit',
  unit: 'second',
  unitDisplay: 'short',
});
const formatMinutes = new Intl.NumberFormat(locale, {
  style: 'unit',
  unit: 'minute',
  unitDisplay: 'short',
});
const amount = (loaded, total) =>
  formatMB.format(loaded / 1e6) + ' / ' + formatMB.format(total / 1e6) + ' MB';
let activeSetup;
function resetSetup() {
  setup.hidden = true;
  $('install').textContent = setupText;
}
function cancelSetup() {
  const task = activeSetup;
  activeSetup = null;
  sequence++;
  if (task) {
    clearTimeout(task.retryTimer);
    task.controller?.abort();
    task.resolve(null);
  }
  resetSetup();
}
async function updatePack() {
  const n = ++sequence;
  try {
    const info = await manifest;
    const code = picker.value;
    const installed = !!(await navigator.serviceWorker.getRegistration())
      ?.active;
    const { saved, total, ready } = await downloadState(info, code, installed);
    if (n !== sequence) return;
    resetSetup();
    if (ready) return done(code);
    if (saved) {
      $('install').textContent = resumeText;
      state(pausedText + ' · ' + amount(saved, total), resumeText);
      return;
    }
    state(
      localize('Download com internet · cerca de ', 'Online setup · about ') +
        Math.ceil(total / 1e6) +
        (locale === 'fr' ? ' Mo' : locale === 'ru' ? ' МБ' : ' MB'),
      localize(
        'Prepare o idioma antes de desconectar.',
        'Set up this language before you go offline.'
      )
    );
  } catch {
    if (n === sequence) unavailable();
  }
}
function mountSetup() {
  if (job) {
    $('detail').after(setup);
    $('progress').hidden = true;
  } else setupRow.after(setup);
}
function draw(task) {
  if (activeSetup !== task) return;
  const { loaded, total, seconds, phase } = task;
  const running = phase === 'running';
  const finishing = phase === 'finishing';
  const name = label(task.code);
  setup.hidden = false;
  const title = finishing
    ? checkingText
    : running
      ? downloadingText + ' · ' + name
      : phase === 'offline'
        ? waitingText
        : phase === 'retrying'
          ? reconnecting
          : phase === 'failed'
            ? failedText
            : pausedText + ' · ' + name;
  if ($('downloadLabel').textContent !== title)
    $('downloadLabel').textContent = title;
  const pct = total ? Math.floor((100 * loaded) / total) : 0;
  $('downloadPercent').textContent = total ? pct + '%' : '';
  if (total) $('downloadBar').value = pct;
  else $('downloadBar').removeAttribute('value');
  $('downloadBytes').textContent = total ? amount(loaded, total) : '';
  $('downloadTime').textContent =
    !running || loaded === total
      ? ''
      : !seconds
        ? estimating
        : timeLeft.replace(
            '{time}',
            seconds >= 90
              ? formatMinutes.format(Math.ceil(seconds / 60))
              : formatDuration.format(seconds)
          );
  $('downloadAction').hidden = finishing;
  $('downloadAction').textContent = running
    ? pauseText
    : phase === 'failed'
      ? retryText
      : resumeText;
}
function pauseSetup(task, phase) {
  if (!task || !['running', 'retrying'].includes(task.phase)) return;
  clearTimeout(task.retryTimer);
  task.phase = phase;
  task.controller.abort();
  draw(task);
}
async function runSetup(task) {
  clearTimeout(task.retryTimer);
  const controller = (task.controller = new AbortController());
  const signal = controller.signal;
  task.phase = 'running';
  task.seconds = null;
  try {
    const info = await manifest;
    const installed = !!(await navigator.serviceWorker.getRegistration())
      ?.active;
    if (activeSetup !== task || signal.aborted) return;
    const model = await pack(info, task.code, installed, signal, (progress) => {
      if (activeSetup !== task || signal.aborted) return;
      Object.assign(task, progress);
      draw(task);
    });
    if (activeSetup !== task || signal.aborted) return;
    if (!installed || !navigator.serviceWorker.controller) {
      task.phase = 'finishing';
      draw(task);
      await install();
    }
    if (activeSetup !== task || signal.aborted) return;
    activeSetup = null;
    resetSetup();
    if (picker.value === task.code) done(task.code);
    else updatePack();
    task.resolve(model);
  } catch (error) {
    if (activeSetup !== task || signal.aborted) return;
    controller.abort();
    const transient =
      error.name === 'TypeError' ||
      error.name === 'AbortError' ||
      error.message === 'incomplete' ||
      /^HTTP 5/.test(error.message);
    if (navigator.onLine && transient && task.retries < 2) {
      task.phase = 'retrying';
      task.retryTimer = setTimeout(
        () => runSetup(task),
        [2000, 5000][task.retries++]
      );
    } else task.phase = navigator.onLine ? 'failed' : 'offline';
    if (error.message === 'integrity' || error.message === 'range')
      task.loaded = 0;
    draw(task);
  }
}
function prepare(code) {
  if (activeSetup?.code === code) {
    mountSetup();
    if (activeSetup.phase !== 'running' && activeSetup.phase !== 'finishing')
      runSetup(activeSetup);
    return activeSetup.promise;
  }
  cancelSetup();
  const task = { code, loaded: 0, total: 0, retries: 0 };
  task.promise = new Promise((resolve) => {
    task.resolve = resolve;
  });
  activeSetup = task;
  mountSetup();
  state(
    localize('Preparando uso offline…', 'Setting up offline access…'),
    label(code),
    false,
    true
  );
  runSetup(task);
  return task.promise;
}
$('downloadAction').onclick = () => {
  if (!activeSetup) return;
  if (activeSetup.phase === 'running') pauseSetup(activeSetup, 'paused');
  else if (activeSetup.phase !== 'finishing') {
    activeSetup.retries = 0;
    runSetup(activeSetup);
  }
};
window.addEventListener('offline', () => pauseSetup(activeSetup, 'offline'));
window.addEventListener('online', () => {
  if (['offline', 'retrying'].includes(activeSetup?.phase)) {
    activeSetup.retries = 0;
    runSetup(activeSetup);
  }
});
picker.onchange = () => {
  $('alert').hidden = true;
  cancelSetup();
  updatePack();
};
$('install').onclick = () => prepare(picker.value);
if (!landing) $('retry').onclick = $('install').onclick;
updatePack();
for (const [button, id, title] of [
  ['help', 'guide', localize('Como funciona', 'How it works')],
  ['credits', 'legal', localize('Código e licenças', 'Code and licenses')],
]) {
  $(button).onclick = () => {
    $('guide').hidden = id !== 'guide';
    $('legal').hidden = id !== 'legal';
    $('modalTitle').textContent = title;
    $('modal').showModal();
  };
}
function waveform(id, heights) {
  for (const [n, h] of heights.entries()) {
    const bar = document.createElement('i');
    bar.style.height = h + '%';
    $(id).append(bar);
  }
}
const demo = pageData?.demo ?? (en ? '/channels.wav' : '/festival.wav');
async function decode(file) {
  return new OfflineAudioContext(1, 1, 16000).decodeAudioData(
    await file.arrayBuffer()
  );
}
// RMS bars from the sample files. Defer the audio download until interaction.
waveform(
  'mini',
  pageData?.bars ??
    (en
      ? [
          33, 32, 32, 32, 31, 33, 32, 34, 32, 84, 82, 72, 49, 40, 32, 33, 33,
          31, 69, 80, 67, 53, 70, 56, 68, 63, 42, 69, 44, 42, 47, 44, 42, 38,
          33, 34, 37, 39, 37, 74, 74, 76, 64, 59, 52, 62, 55, 59, 56, 35, 39,
          67, 57, 57, 62, 56, 56, 55, 52, 50, 46, 30, 61, 46, 40, 58, 52, 69,
          56, 37, 44, 55, 67, 69, 61, 42, 32, 32, 31, 31, 30, 31, 30, 32, 32,
          31, 31, 31, 32, 31, 31, 32,
        ]
      : [
          22, 20, 21, 20, 19, 19, 71, 71, 51, 58, 51, 47, 57, 37, 33, 54, 75,
          72, 68, 51, 76, 54, 53, 46, 48, 62, 51, 54, 60, 62, 54, 40, 49, 40,
          68, 55, 39, 47, 47, 40, 68, 62, 45, 31, 20, 21, 20, 58, 60, 62, 57,
          63, 53, 63, 50, 44, 53, 48, 52, 70, 65, 56, 67, 51, 56, 46, 65, 50,
          52, 32, 60, 60, 41, 51, 57, 54, 40, 34, 24, 19, 19, 19, 19, 19, 19,
          19, 19, 19,
        ])
);
function resetAudio() {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (url) URL.revokeObjectURL(url);
  url = null;
  audio.playbackRate = 1;
  $('speed').textContent = '1×';
  sync();
}
function sync() {
  const t = audio.currentTime || 0;
  for (const id of ['listen', 'playback']) {
    const playing = !audio.paused && !audio.ended;
    $(id)
      .querySelector('use')
      .setAttribute('href', playing ? '#pause' : '#play');
    $(id).setAttribute(
      'aria-label',
      playing
        ? localize('Pausar', 'Pause')
        : id === 'listen'
          ? localize('Ouvir exemplo', 'Play sample')
          : localize('Reproduzir', 'Play')
    );
  }
  if (!$('home').hidden) {
    const bars = $('mini').children;
    for (let i = 0; i < bars.length; i++)
      bars[i].classList.toggle(
        'played',
        i < (bars.length * t) / audio.duration
      );
  } else if (
    !$('result').hidden &&
    $('lines').children.length === lines.length
  ) {
    $('seek').value = t;
    $('time').textContent =
      clock(t) + ' / ' + clock(Math.round(+$('seek').max));
    const area = $('lines');
    lines.forEach((c, i) => {
      const row = area.children[i];
      const active = c.start <= t && t < c.end;
      if (
        active &&
        !row.classList.contains('active') &&
        !audio.paused &&
        !area.contains(document.activeElement)
      ) {
        const y =
          row.getBoundingClientRect().top - area.getBoundingClientRect().top;
        if (y < 0 || y + row.offsetHeight > area.clientHeight)
          area.scrollTop += y - area.clientHeight / 3;
      }
      row.classList.toggle('active', active);
    });
  }
}
for (const e of ['timeupdate', 'play', 'pause', 'ended', 'seeked'])
  audio.addEventListener(e, sync);
function play() {
  audio.play().catch((e) => {
    if (e.name !== 'AbortError')
      warn(
        localize(
          'Não foi possível reproduzir este áudio.',
          'Could not play this recording.'
        )
      );
  });
}
function toggle() {
  if (audio.paused) play();
  else audio.pause();
}
$('listen').onclick = () => {
  if (!audio.hasAttribute('src')) audio.src = demo;
  toggle();
};
$('playback').onclick = toggle;
$('seek').oninput = () => {
  audio.currentTime = +$('seek').value;
};
$('speed').onclick = () => {
  const rates = [1, 1.25, 1.5, 2, 0.75];
  audio.playbackRate =
    rates[(rates.indexOf(audio.playbackRate) + 1) % rates.length];
  $('speed').textContent = audio.playbackRate.toLocaleString(locale) + '×';
};

function begin(title, file) {
  resetAudio();
  view('working');
  $('preview').hidden = true;
  $('preview').textContent = '';
  $('job').textContent = title;
  $('filename').textContent = file;
  $('detail').textContent = '';
  $('progress').removeAttribute('value');
  $('progress').hidden = false;
  $('stop').hidden = true;
  job = {};
  return job;
}
function clear() {
  if (recording) recording(false);
  job?.worker?.terminate();
  if (activeSetup) {
    cancelSetup();
    updatePack();
  }
  job = null;
  currentEntry = null;
  dirty = false;
  lines = [];
  $('lines').replaceChildren();
  undo.length = 0;
  $('find').reset();
  $('title').textContent = '';
  $('title').removeAttribute('title');
  $('filename').textContent = '';
  resetAudio();
  view('home');
  mode(false);
}
$('cancel').onclick = clear;
// Keep navigation in this tab. Only a random, temporary marker enters history.
let review;
let destination;
function returnToWorkspace(target) {
  const index = entries.indexOf(currentEntry);
  home(target === 'files', target === 'record');
  if (target === 'try' && !landing) tab(false);
  const trigger = target === 'files'
    ? $('history').children[index]?.querySelector('button')
    : $(target);
  (trigger || $('choose')).focus({ preventScroll: true });
  trigger?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function leaveEditor(target) {
  if (!currentEntry) return;
  if (review && history.state?.review === review.key) {
    if (destination) return;
    destination = target;
    try {
      history.back();
    } catch {
      destination = null;
      returnToWorkspace(target);
    }
  } else returnToWorkspace(target);
}

$('back').onclick = () => leaveEditor(review.target);
$('new').onclick = () => leaveEditor('files');
$('another').onclick = () => leaveEditor('choose');
window.addEventListener('popstate', () => {
  if (!review) return;
  if (history.state?.review === review.key) {
    const index = entries.findIndex((item) => item.id === review.id);
    if (!currentEntry && !job && index >= 0)
      $('history').children[index]?.querySelector('button')?.click();
  } else if (currentEntry) {
    const target = destination || review.target;
    destination = null;
    returnToWorkspace(target);
  }
});
window.onbeforeunload = (event) => {
  if (
    job ||
    dirty ||
    pendingSaves ||
    entries.some((x) => !x.saved && x.edited)
  ) {
    event.preventDefault();
    event.returnValue = true;
  }
};
function fileLimit(message) {
  fail(message);
  const offer = document.querySelector('.onlineOffer.upload');
  if (!offer) return;
  const link = offer.querySelector('a').cloneNode(true);
  const url = new URL(link.href);
  url.searchParams.set('utm_content', url.searchParams.get('utm_content').replace(/_upload$/, '_limit'));
  link.href = url.href;
  const note = offer.querySelector('small').cloneNode(true);
  $('alert').append(note, link);
  $('alert').scrollIntoView({ block: 'center' });
}

function fail(message) {
  clear();
  warn(message);
}
const limit = 600,
  maxBytes = 50 * 1024 * 1024;
async function transcribe(input) {
  if (job || !$('result').hidden) return;
  const language = input ? picker.value : defaultCode;
  const current = begin(
    localize('Lendo áudio…', 'Reading audio…'),
    input?.name || localize('Festival de música', 'Slow communication')
  );
  try {
    const file =
      input ||
      new File(
        [await (await fetch(demo)).blob()],
        localize('Festival de música.wav', 'Slow communication.wav'),
        {
          type: 'audio/wav',
        }
      );
    if (current !== job) return;
    if (!file.size)
      return fail(
        localize(
          'Não foi possível ler o áudio. Tente um arquivo WAV ou MP3 válido.',
          'Unable to read this audio. Try a valid WAV or MP3 file.'
        )
      );
    if (file.size > maxBytes)
      return fileLimit(
        localize(
          'Escolha um arquivo de áudio de até 50 MB.',
          'Choose an audio file up to 50 MB.'
        )
      );
    // Reject long compressed files before allocating full PCM when metadata is available.
    const probe = document.createElement('audio');
    const object = URL.createObjectURL(file);
    try {
      const seconds = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(0), 2000);
        const finish = (value) => {
          clearTimeout(timer);
          resolve(value);
        };
        probe.onloadedmetadata = () => finish(probe.duration);
        probe.onerror = () => finish(0);
        probe.preload = 'metadata';
        probe.src = object;
      });
      if (current !== job) return;
      if (Number.isFinite(seconds) && seconds > limit + 0.1)
        return fileLimit(
          localize(
            'Escolha um áudio de até 10 minutos.',
            'Choose a recording up to 10 minutes long.'
          )
        );
    } finally {
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(object);
    }
    const preparing = prepare(language);
    const buffer = await decode(file);
    if (current !== job) return;
    const duration = buffer.duration;
    if (duration > limit + 0.1)
      return fileLimit(
        localize(
          'O áudio ultrapassa 10 minutos. Escolha uma gravação mais curta.',
          'This recording exceeds 10 minutes. Choose a shorter clip.'
        )
      );
    const pcm = new Float32Array(buffer.length);
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      const data = buffer.getChannelData(i);
      for (let k = 0; k < data.length; k++)
        pcm[k] += data[k] / buffer.numberOfChannels;
    }
    $('job').textContent = localize(
      'Preparando uso offline…',
      'Setting up offline access…'
    );
    const compressed = await preparing;
    if (current !== job || !compressed) return;
    $('job').textContent = localize(
      'Transcrevendo áudio…',
      'Transcribing audio…'
    );
    $('preview').dir = 'auto';
    $('preview').lang = tag(language);
    $('progress').hidden = false;
    $('progress').removeAttribute('value');
    $('detail').textContent = localize(
      'Reconhecendo a fala…',
      'Recognizing speech…'
    );
    const words = [];
    const worker = (current.worker = new Worker('/asr.js'));
    const engineError = () => {
      if (current === job)
        fail(
          localize(
            'Não foi possível iniciar o modelo. Reabra a página com conexão em um navegador atualizado.',
            'Unable to start transcription. Reopen the page online in an up-to-date browser.'
          )
        );
    };
    worker.onerror = engineError;
    worker.onmessage = ({ data }) => {
      if (current !== job) return;
      if (data.error) return engineError();
      if (data.words) {
        words.push(...data.words);
        $('preview').hidden = false;
        $('preview').textContent = render(
          cues(words.slice(-45), duration),
          'txt'
        );
      }
      if (data.progress) {
        const pct = Math.floor(data.progress * 100);
        $('progress').value = pct;
        $('detail').textContent =
          pct + '% · ' + clock(duration) + localize(' de áudio', ' of audio');
      }
      if (data.done) {
        worker.terminate();
        job = null;
        lines = cues(words, duration);
        if (!lines.length)
          return fail(
            localize(
              'Nenhuma fala detectada. Experimente outra gravação.',
              'No speech detected. Try another recording.'
            )
          );
        const entry = {
          id: crypto.randomUUID(),
          title: file.name,
          language,
          duration,
          lines,
          modified: Date.now(),
          file,
          saved: false,
        };
        entries.unshift(entry);
        currentEntry = entry;
        showEntries();
        url = URL.createObjectURL(file);
        audio.src = url;
        name = file.name.replace(/\.[^.]+$/, '');
        setupEditor(!input ? 'try' : $('recordPane').hidden ? 'choose' : 'record');
        showResult(file.name, duration);
        if ($('remember').checked) saveEntry(entry);
        $('remember').checked = false;
      }
    };
    worker.postMessage({ samples: pcm, language, compressed }, [
      pcm.buffer,
      compressed,
    ]);
  } catch {
    if (current === job)
      fail(
        localize(
          'Não foi possível ler o áudio. Tente um arquivo WAV ou MP3 válido.',
          'Unable to read this audio. Try a valid WAV or MP3 file.'
        )
      );
  }
}
$('choose').onclick = () => $('file').click();
if (landing) {
  $('selectPane').onclick = (event) => {
    if (!event.target.closest('button,input')) $('file').click();
  };
} else document.querySelector('.emblem').onclick = $('choose').onclick;
$('file').onchange = (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file) transcribe(file);
};
$('try').onclick = () => transcribe();
window.ondragover = (event) => {
  event.preventDefault();
  if (!$('home').hidden) $('drop').classList.add('over');
};
window.ondragleave = (event) => {
  if (!event.relatedTarget) $('drop').classList.remove('over');
};
window.ondrop = (event) => {
  event.preventDefault();
  $('drop').classList.remove('over');
  if ($('home').hidden) return;
  if (event.dataTransfer.files.length !== 1)
    return warn(
      localize(
        'Escolha um arquivo de áudio por vez.',
        'Choose one recording at a time.'
      )
    );
  transcribe(event.dataTransfer.files[0]);
};

$('record').onclick = async () => {
  const current = begin(
    localize('Aguardando o microfone…', 'Waiting for the microphone…'),
    localize(
      'Permita o uso do microfone no navegador.',
      'Allow microphone access in your browser.'
    )
  );
  let stream;
  const release = () => stream?.getTracks().forEach((track) => track.stop());
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (current !== job) return release();
    const rec = new MediaRecorder(stream);
    const chunks = [];
    let save = true;
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const start = performance.now();
    const tick = setInterval(() => {
      const secs = (performance.now() - start) / 1000;
      $('detail').textContent = clock(secs) + ' / 10:00';
      if (secs >= 599) recording?.(true);
    }, 250);
    recording = (keep) => {
      save = keep;
      recording = null;
      clearInterval(tick);
      if (rec.state !== 'inactive') rec.stop();
      release();
    };
    rec.onstop = () => {
      clearInterval(tick);
      release();
      if (current !== job || !save) return;
      recording = null;
      job = null;
      const type = chunks[0]?.type || rec.mimeType;
      const ext = type.includes('mp4')
        ? 'm4a'
        : type.includes('ogg')
          ? 'ogg'
          : 'webm';
      transcribe(
        new File(chunks, [localize('Gravação', 'Recording'), ext].join('.'), {
          type,
        })
      );
    };
    rec.onerror = () => {
      if (current === job)
        fail(
          localize(
            'A gravação foi interrompida. Tente de novo.',
            'Recording was interrupted. Try again.'
          )
        );
    };
    rec.start();
    prepare(picker.value);
    $('job').textContent = localize('Gravando…', 'Recording…');
    $('filename').textContent = localize('Microfone ligado', 'Microphone on');
    $('stop').hidden = false;
    $('progress').hidden = true;
  } catch {
    release();
    if (current === job)
      fail(
        localize(
          'Não foi possível gravar. Verifique o microfone e a permissão do navegador.',
          'Could not record. Check microphone access in the browser.'
        )
      );
  }
};
$('stop').onclick = () => recording?.(true);
window.addEventListener('pagehide', () => {
  if (recording) clear();
});

function resize(field) {
  field.style.height = 'auto';
  field.style.height = field.scrollHeight + 2 + 'px';
}
function countLabel(count, type) {
  const forms = pageData?.plurals?.[type];
  if (forms)
    return count + ' ' + forms[new Intl.PluralRules(locale).select(count)];
  if (type === 'match')
    return count === 1
      ? localize('1 ocorrência', '1 match')
      : count + localize(' ocorrências', ' matches');
  return (
    count +
    (count === 1
      ? localize(' palavra', ' word')
      : localize(' palavras', ' words'))
  );
}
function stats() {
  const text = render(lines, 'txt');
  const count = Intl.Segmenter
    ? Array.from(
        new Intl.Segmenter(tag(currentEntry.language || 'pt'), {
          granularity: 'word',
        }).segment(text)
      ).filter((part) => part.isWordLike).length
    : text.match(/\S+/g)?.length || 0;
  $('stats').textContent =
    countLabel(count, 'word') + ' · ' + label(currentEntry.language);
  for (const id of ['txt', 'srt', 'vtt', 'copyText'])
    $(id).disabled = !text.trim();
}
function showResult(title, duration) {
  $('title').textContent = title;
  $('duration').textContent = clock(Math.round(duration));
  $('title').title = title;
  $('seek').max = duration;
  const rows = lines.map((line, i) => {
    const row = document.createElement('div');
    row.className = 'cue';
    const button = document.createElement('button');
    button.textContent = clock(line.start);
    button.setAttribute(
      'aria-label',
      localize('Ouvir trecho ', 'Play segment ') +
        (i + 1) +
        localize(' em ', ' at ') +
        clock(line.start)
    );
    button.onclick = () => {
      audio.currentTime = line.start;
      play();
    };
    const field = document.createElement('textarea');
    field.spellcheck = false;
    field.lang = tag(currentEntry.language || 'pt');
    field.dir = 'auto';
    field.rows = 1;
    field.value = line.text;
    field.setAttribute('aria-label', localize('Trecho ', 'Segment ') + (i + 1));
    field.onfocus = () => {
      field.dataset.initial = field.value;
    };
    field.oninput = () => {
      if (field.dataset.initial !== undefined) {
        rememberEdit();
        delete field.dataset.initial;
      }
      line.text = field.value;
      changed();
      resize(field);
      stats();
    };
    const copy = document.createElement('button');
    copy.className = 'copyCue';
    copy.setAttribute(
      'aria-label',
      localize('Copiar trecho ', 'Copy segment ') + (i + 1)
    );
    copy.title = localize('Copiar este trecho', 'Copy this segment');
    copy.append($('copyText').querySelector('svg').cloneNode(true));
    copy.onclick = async () => {
      if (!line.text.trim()) return;
      try {
        await navigator.clipboard.writeText(line.text.trim());
        const icon = copy.querySelector('use');
        icon.setAttribute('href', '#check');
        copy.title = localize('Trecho copiado', 'Segment copied');
        setTimeout(() => {
          icon.setAttribute('href', '#copy');
          copy.title = localize('Copiar este trecho', 'Copy this segment');
        }, 1800);
      } catch {
        field.focus();
        field.select();
        warn(
          localize(
            'Trecho selecionado. Use a opção Copiar do dispositivo.',
            'Text selected. Use your device’s Copy command.'
          )
        );
      }
    };
    row.append(button, field, copy);
    return row;
  });
  $('lines').replaceChildren(...rows);
  if ($('result').hidden) view('result');
  stats();
  sync();
  fit();
}
function fit() {
  const fields = document.querySelectorAll('textarea');
  for (const f of fields) f.style.height = 'auto';
  const heights = Array.from(fields, (f) => f.scrollHeight);
  fields.forEach((f, i) => (f.style.height = heights[i] + 2 + 'px'));
}
window.addEventListener('resize', fit);
$('copyText').onclick = async () => {
  try {
    await navigator.clipboard.writeText(render(lines, 'txt'));
    $('copyText').lastChild.textContent = localize('Copiado!', 'Copied!');
    setTimeout(
      () => ($('copyText').lastChild.textContent = localize('Copiar', 'Copy')),
      1600
    );
  } catch {
    warn(
      localize(
        'Não foi possível copiar. Baixe o TXT.',
        'Could not copy. Download the TXT file.'
      )
    );
  }
};
for (const format of ['txt', 'srt', 'vtt']) {
  $(format).onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([render(lines, format) + '\n'], {
        type: 'text/plain;charset=utf-8',
      })
    );
    link.download = name + '.' + format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };
}

// Navigation never reloads the document or passes a file to another origin.
function drawer(open) {
  $('sidebar').classList.toggle('open', open);
  $('shade').hidden = !open;
  $('openMenu').setAttribute('aria-expanded', String(open));
  document.querySelector('main').inert = open;
  if (open) $('closeMenu').focus();
}
$('openMenu').onclick = () => drawer(true);
$('shade').onclick = $('closeMenu').onclick = () => {
  drawer(false);
  $('openMenu').focus();
};
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('shade').hidden && !$('modal').open)
    $('closeMenu').click();
});
matchMedia('(max-width:980px)').onchange = () => drawer(false);
for (const a of document.querySelectorAll('#sidebar a'))
  a.onclick = () => drawer(false);
$(landing ? 'sourceInfo' : 'licenseLink').onclick = () => $('credits').click();
function mode(record) {
  $('recordPane').hidden = !record;
  $('selectPane').hidden = record;
  $('chooseMode').setAttribute('aria-pressed', String(!record));
  $('recMode').setAttribute('aria-pressed', String(record));
  if (landing) return;
  $('start').classList.toggle('selected', !record);
  $('micTab').classList.toggle('selected', record);
}
function tab(mine) {
  $('sample').hidden = mine;
  $('history').hidden = !mine;
  $('mine').setAttribute('aria-pressed', String(mine));
  $('examples').setAttribute('aria-pressed', String(!mine));
  if (mine && !$('home').hidden) audio.pause();
}
function home(mine = false, record = false) {
  drawer(false);
  if (
    job &&
    !confirm(
      localize('Interromper a tarefa em andamento?', 'Stop the current task?')
    )
  )
    return false;
  clear();
  mode(record);
  if (landing) filesPanel(mine);
  else {
    tab(mine || entries.length > 0);
    if (mine) $('library').scrollIntoView({ block: 'nearest' });
  }
  return true;
}
if (landing) {
  $('files').onclick = () => {
    drawer(false);
    if (currentEntry) home(true);
    else filesPanel($('library').hidden);
  };
  $('closeFiles').onclick = () => {
    filesPanel(false);
    $('files').focus();
  };
} else {
  $('mine').onclick = () => tab(true);
  $('examples').onclick = () => tab(false);
  $('start').onclick = () => home();
  $('files').onclick = () => home(true);
  $('micTab').onclick = () => home(false, true);
}
$('chooseMode').onclick = () => mode(false);
$('recMode').onclick = () => mode(true);
for (const btn of document.querySelectorAll('.create'))
  btn.onclick = () => {
    if (home()) $('file').click();
  };
$('reviewSample')?.addEventListener('click', () => {
  if (home()) {
    if (!landing) tab(false);
    transcribe();
  }
});

let currentEntry = null;
let pendingSaves = 0;
const entries = [];
const undo = [];
function showEntries() {
  $('count').textContent = entries.length;
  if (landing) $('count').hidden = !entries.length;
  else $('total').textContent = entries.length;
  const rows = entries.map((entry) => {
    const row = document.createElement('div');
    row.className = 'entry';
    const open = document.createElement('button');
    const title = document.createElement('strong');
    title.textContent = entry.title;
    const note = document.createElement('small');
    note.textContent =
      clock(Math.round(entry.duration)) +
      ' · ' +
      label(entry.language) +
      ' · ' +
      (entry.saved
        ? localize('Neste navegador', 'Saved in this browser')
        : localize('Só nesta aba', 'This tab only')) +
      ' · ' +
      new Date(entry.modified).toLocaleString(locale, {
        dateStyle: 'short',
        timeStyle: 'short',
      });
    open.append(title, note);
    open.onclick = async () => {
      try {
        const file = entry.file || (await library.track(entry.id));
        if (job || currentEntry || !entries.includes(entry)) return;
        if (!file) throw new Error();
        resetAudio();
        url = URL.createObjectURL(file);
        audio.src = url;
        currentEntry = entry;
        lines = entry.lines;
        name = entry.title.replace(/\.[^.]+$/, '');
        setupEditor('files');
        showResult(entry.title, entry.duration);
      } catch {
        warn(
          localize(
            'Não foi possível abrir a gravação. Escolha o arquivo original.',
            'Could not open the recording. Select the original file.'
          )
        );
      }
    };
    const del = document.createElement('button');
    del.textContent = localize('Apagar', 'Delete');
    del.setAttribute(
      'aria-label',
      localize('Apagar ', 'Delete ') + entry.title
    );
    del.disabled = !!entry.writing;
    del.onclick = async () => {
      if (
        !confirm(
          localize(
            'Apagar o áudio e a transcrição de “',
            'Delete the audio and transcript for “'
          ) +
            entry.title +
            '”?'
        )
      )
        return;
      try {
        del.disabled = true;
        if (entry.persisted) await library.remove(entry.id);
        entries.splice(entries.indexOf(entry), 1);
        showEntries();
      } catch {
        del.disabled = false;
        warn(
          localize(
            'Não foi possível apagar. Tente novamente.',
            'Could not delete this recording. Try again.'
          )
        );
      }
    };
    row.append(open, del);
    return row;
  });
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.textContent = localize(
      'Escolha um áudio ou grave uma mensagem para ver a transcrição aqui.',
      'Choose a file or record a message to see its transcript here.'
    );
    rows.push(empty);
  }
  $('history').replaceChildren(...rows);
}
showEntries();
library
  .list()
  .then((drafts) => {
    entries.push(
      ...drafts
        .sort((a, b) => b.modified - a.modified)
        .map((d) => ({ ...d, saved: true, persisted: true }))
    );
    showEntries();
    if (!landing && drafts.length && !job && !currentEntry) tab(true);
  })
  .catch(() => {
    $('remember').disabled = true;
    $('save').disabled = true;
    warn(
      localize(
        'O armazenamento local está indisponível. Baixe o texto antes de sair.',
        'Local storage is unavailable. Download the transcript before you leave.'
      )
    );
  });
function savedState() {
  if (!currentEntry) return;
  const entry = currentEntry;
  $('save').hidden = entry.saved || entry.writing;
  $('saving').textContent = entry.writing
    ? localize('Salvando…', 'Saving…')
    : entry.saved
      ? localize(
          'Alterações salvas neste navegador.',
          'Changes saved in this browser.'
        )
      : localize(
          'Disponível só nesta aba. Baixe ou guarde antes de sair.',
          'Only available in this tab. Download or save before leaving.'
        );
}
async function saveEntry(entry) {
  if (entry.writing) {
    entry.again = true;
    return;
  }
  entry.writing = true;
  pendingSaves++;
  if (currentEntry === entry) savedState();
  try {
    do {
      entry.again = false;
      const { id, title, language, duration, modified, lines: edits } = entry;
      await library.store(
        { id, title, language, duration, modified, lines: edits },
        entry.persisted ? null : entry.file
      );
      entry.saved = entry.persisted = true;
    } while (entry.again);
    entry.edited = false;
    delete entry.file;
    if (currentEntry === entry) dirty = false;
  } catch {
    entry.saved = false;
    entry.edited = true;
    warn(
      localize(
        'Falha ao salvar neste navegador. Baixe o texto antes de fechar a aba.',
        'Could not save in this browser. Download your text before closing the tab.'
      )
    );
  } finally {
    entry.writing = false;
    pendingSaves--;
    showEntries();
    if (currentEntry === entry) savedState();
  }
}
$('save').onclick = () => {
  if (currentEntry) saveEntry(currentEntry);
};
function setupEditor(target) {
  if (
    !review ||
    review.id !== currentEntry.id ||
    history.state?.review !== review.key
  ) {
    review = { key: crypto.randomUUID(), id: currentEntry.id, target };
    try {
      history.pushState({ review: review.key }, '');
    } catch {
      // The in-page buttons also work in restricted browser contexts.
    }
  }
  $('find').hidden = true;
  $('search').setAttribute('aria-expanded', 'false');
  $('find').reset();
  $('occurrences').textContent = '';
  undo.length = 0;
  $('undo').disabled = true;
  dirty = !!currentEntry.edited;
  savedState();
}
function changed() {
  currentEntry.edited = true;
  currentEntry.modified = Date.now();
  dirty = true;
  if (currentEntry.saved || currentEntry.writing) saveEntry(currentEntry);
  else showEntries();
  updateMatches();
}
function rememberEdit() {
  undo.push(lines.map((line) => line.text));
  if (undo.length > 30) undo.shift();
  $('undo').disabled = false;
}
function redraw() {
  const top = $('lines').scrollTop;
  showResult(currentEntry.title, currentEntry.duration);
  $('lines').scrollTop = top;
  changed();
}
$('undo').onclick = () => {
  const edits = undo.pop();
  if (!edits) return;
  lines.forEach((line, i) => (line.text = edits[i]));
  $('undo').disabled = !undo.length;
  redraw();
};
$('search').onclick = () => {
  $('find').hidden = !$('find').hidden;
  $('search').setAttribute('aria-expanded', String(!$('find').hidden));
  if (!$('find').hidden) $('query').focus();
  updateMatches();
};
function updateMatches() {
  const query = $('query').value;
  let count = 0;
  lines.forEach((line, i) => {
    const hits = query ? line.text.split(query).length - 1 : 0;
    count += hits;
    $('lines').children[i].classList.remove('currentHit');
    $('lines').children[i].classList.toggle(
      'match',
      !!hits && !$('find').hidden
    );
  });
  $('occurrences').textContent = query ? countLabel(count, 'match') : '';
  $('replaceAll').disabled = $('nextHit').disabled = !count;
  hitIndex = -1;
}
let hitIndex = -1;
function nextHit() {
  const hits = document.querySelectorAll('.cue.match');
  if (!hits.length) return;
  hitIndex = (hitIndex + 1) % hits.length;
  for (const row of document.querySelectorAll('.currentHit'))
    row.classList.remove('currentHit');
  const current = hits[hitIndex];
  current.classList.add('currentHit');
  current.scrollIntoView({ block: 'nearest' });
}
$('nextHit').onclick = nextHit;
$('find').onsubmit = (event) => {
  event.preventDefault();
  nextHit();
};
$('query').oninput = () => {
  updateMatches();
  nextHit();
};
$('replaceAll').onclick = (e) => {
  e.preventDefault();
  const query = $('query').value;
  if (!query) return;
  rememberEdit();
  for (const line of lines)
    line.text = line.text.replaceAll(query, () => $('substitute').value);
  redraw();
};
