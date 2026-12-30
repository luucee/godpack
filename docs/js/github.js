// Un repository GitHub come cassetto della collezione. Lo usano l'iPhone (scrive) e il sito per PC (legge).
// Nel repository: godpack.json con i dati, foto/<id>.jpg con le foto delle tue carte.
const API = 'https://api.github.com', FILE = 'godpack.json', DIR = 'foto/';

export class SyncError extends Error {}
const TEXT = {
  401: 'Il token non è valido o è scaduto.', 404: 'Repository non trovato: controlla il nome e che il token possa vederlo.',
  offline: 'GitHub non risponde: controlla la connessione.', limit: 'GitHub chiede di aspettare: riprova più tardi.', write: 'Il token non può scrivere in questo repository: serve il permesso Contents «Read and write».',
};

// "https://github.com/nome/repo.git", "nome/repo" -> "nome/repo"
export function parseRepo(text) {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(String(text).trim());
  return m && !/^\.+$/.test(m[2]) ? `${m[1]}/${m[2]}` : '';
}

async function call(cfg, path, { method = 'GET', body, raw, none = [] } = {}) {
  let r;
  try {
    r = await fetch(`${API}/repos/${cfg.repo}${path}`, {
      method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: { Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch (e) { throw new SyncError(TEXT.offline); }
  if (none.includes(r.status)) return null;
  if (!r.ok) {
    const limited = r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.get('retry-after')));
    const e = new SyncError(limited ? TEXT.limit : r.status === 403 && method !== 'GET' ? TEXT.write : TEXT[r.status] || `GitHub ha risposto con un errore (${r.status}).`);
    e.status = r.status;
    throw e;
  }
  return raw ? r : r.json();
}

// Esiste? È privato? Il ramo da usare è quello predefinito.
export async function info(cfg) {
  const r = await call(cfg, '');
  return { repo: r.full_name, private: r.private, branch: r.default_branch || 'main' };
}

async function head(cfg) { // null: repository ancora vuoto
  const { branch } = await info(cfg), ref = await call(cfg, `/git/ref/heads/${encodeURIComponent(branch)}`, { none: [404, 409] });
  if (!ref) return { branch, files: new Map() };
  const commit = await call(cfg, `/git/commits/${ref.object.sha}`), tree = await call(cfg, `/git/trees/${commit.tree.sha}?recursive=1`);
  return { branch, commit: commit.sha, tree: commit.tree.sha, files: new Map(tree.tree.filter((f) => f.type === 'blob').map((f) => [f.path, f.sha])) };
}
const blob = (cfg, sha) => call(cfg, `/git/blobs/${sha}`, { raw: true });

// Legge la collezione. photo(id) restituisce la foto (Blob) o null.
export async function open(cfg) {
  const h = await head(cfg), sha = h.files.get(FILE);
  let data = null;
  if (sha) { try { data = await (await blob(cfg, sha)).json(); } catch (e) { if (e instanceof SyncError) throw e; } if (!data || data.app !== 'godpack' || !Array.isArray(data.items)) throw new SyncError('Il file della collezione nel repository è danneggiato.'); }
  return { data, head: h, photo: async (id) => {
    const s = h.files.get(`${DIR}${id}.jpg`);
    // Repository pubblico senza token: GitHub concede poche letture all'ora, le foto passano dal sito dei file.
    if (s && !cfg.token) { const r = await fetch(`https://raw.githubusercontent.com/${cfg.repo}/${h.commit}/${DIR}${encodeURIComponent(id)}.jpg`).catch(() => null); if (r && r.ok) return new Blob([await r.arrayBuffer()], { type: 'image/jpeg' }); }
    return s ? new Blob([await (await blob(cfg, s)).arrayBuffer()], { type: 'image/jpeg' }) : null;
  } };
}

export function base64(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}

// Ciò che cambia da solo a ogni invio non conta come novità.
const same = (a, b) => { const f = ({ saved, ...d }) => JSON.stringify(d); return !!a && f(a) === f(b); };

/* Scrive solo le differenze. data: contenuto di godpack.json; ids: foto da tenere (null = non toccare le foto);
   load(id) -> ArrayBuffer; step(fatte, totali); force: sostituisce anche la collezione di un altro dispositivo. */
export async function push(cfg, data, { ids = null, load, step = () => {}, force = false } = {}) {
  let { head: h, data: old } = await open(cfg);
  if (old && !force) {
    if (old.device !== data.device) { const e = new SyncError('Il repository contiene la collezione di un altro dispositivo.'); e.other = old; throw e; }
    if (old.items.length && !data.items.length) { const e = new SyncError('La collezione su questo telefono è vuota, quella nel repository no.'); e.other = old; throw e; }
  }
  const text = JSON.stringify(data);
  if (!h.commit) { // repository vuoto: il primo file crea il ramo
    await call(cfg, `/contents/${FILE}`, { method: 'PUT', body: { message: 'Godpack: prima sincronizzazione', content: base64(new TextEncoder().encode(text)) } });
    h = await head(cfg); old = data;
  }
  const commit = async (tree, message) => {
    const t = await call(cfg, '/git/trees', { method: 'POST', body: { base_tree: h.tree, tree: tree.map((f) => ({ mode: '100644', type: 'blob', ...f })) } });
    const c = await call(cfg, '/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [h.commit] } });
    await call(cfg, `/git/refs/heads/${encodeURIComponent(h.branch)}`, { method: 'PATCH', body: { sha: c.sha } });
    h.commit = c.sha; h.tree = t.sha;
  };
  const keep = ids && new Set(ids.map((id) => `${DIR}${id}.jpg`));
  const gone = keep ? [...h.files.keys()].filter((p) => p.startsWith(DIR) && !keep.has(p)) : [];
  const todo = keep ? ids.filter((id) => !h.files.has(`${DIR}${id}.jpg`)) : [];
  const changed = !same(old, data);
  if (changed || gone.length) await commit([...(changed ? [{ path: FILE, content: text }] : []), ...gone.map((path) => ({ path, sha: null }))], 'Godpack: aggiorna la collezione');
  // Le foto a gruppi: se la connessione cade, al prossimo giro riparte da dove era arrivata.
  let sent = 0;
  step(0, todo.length);
  for (let i = 0; i < todo.length; i += 8) {
    const files = [];
    for (const id of todo.slice(i, i + 8)) {
      const buf = await load(id);
      if (buf) files.push({ path: `${DIR}${id}.jpg`, sha: (await call(cfg, '/git/blobs', { method: 'POST', body: { content: base64(buf), encoding: 'base64' } })).sha });
      step(++sent, todo.length);
    }
    if (files.length) await commit(files, `Godpack: ${files.length === 1 ? 'aggiunge una foto' : `aggiunge ${files.length} foto`}`);
  }
  return { changed, photos: sent, removed: gone.length };
}

// Pagine di GitHub già compilate, così restano da fare solo pochi tocchi.
export const newRepoUrl = 'https://github.com/new?name=godpack-collezione&visibility=private&description=La+mia+collezione+Godpack';
export const newTokenUrl = (write) => `https://github.com/settings/personal-access-tokens/new?name=${write ? 'Godpack+iPhone' : 'Godpack+PC'}&description=${write ? 'Scrive+la+collezione' : 'Legge+la+collezione'}&contents=${write ? 'write' : 'read'}&expires_in=366`;
