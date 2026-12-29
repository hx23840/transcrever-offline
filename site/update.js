// Refresh only this opt-in tab. Other tabs can hold unsaved recordings.
async function openCurrentVersion() {
  const target = location.search === '?en' ? '/en/' : '/';
  const link = document.querySelector('a');
  link.href = target;
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.update();
      const worker = registration.installing || registration.waiting;
      if (worker) {
        await new Promise((resolve, reject) => {
          const check = () => {
            if (worker.state === 'activated') resolve();
            if (worker.state === 'redundant') reject(new Error('install'));
          };
          worker.addEventListener('statechange', check);
          check();
        });
      }
    }
    location.replace(target);
  } catch {
    document.querySelector('p').textContent =
      'Verifique a conexão e tente de novo. Check your connection and retry.';
  }
}
openCurrentVersion();
