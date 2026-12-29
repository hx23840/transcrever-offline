// Persist only explicit saves. Edits update small records without rewriting the audio.
let pending;
function database() {
  if (!pending)
    pending = new Promise((resolve, reject) => {
      const open = indexedDB.open('transcrever-offline', 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('tracks');
        open.result.createObjectStore('drafts', { keyPath: 'id' });
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  return pending;
}
async function transaction(write, fn) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      ['drafts', 'tracks'],
      write ? 'readwrite' : 'readonly'
    );
    tx.onabort = () => reject(tx.error);
    const request = fn(tx.objectStore('drafts'), tx.objectStore('tracks'));
    tx.oncomplete = () => resolve(request.result);
  });
}
export const list = () => transaction(false, (drafts) => drafts.getAll());
export const track = (id) => transaction(false, (_, tracks) => tracks.get(id));
export const remove = (id) =>
  transaction(true, (drafts, tracks) => {
    tracks.delete(id);
    return drafts.delete(id);
  });
export const store = (draft, blob) =>
  transaction(true, (drafts, tracks) => {
    if (blob) tracks.put(blob, draft.id);
    else {
      // A different tab may have removed the recording. Do not resurrect its text.
      const check = tracks.getKey(draft.id);
      check.onsuccess = () => {
        if (check.result === undefined) drafts.transaction.abort();
      };
    }
    return drafts.put(draft);
  });
