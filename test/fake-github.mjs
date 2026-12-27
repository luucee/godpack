// GitHub in memoria: solo le chiamate che usa docs/js/github.js.
import { createHash } from 'node:crypto';
const id = (x) => createHash('sha1').update(x).digest('hex');
export function fakeGitHub({ repo = 'tizio/collezione', token = 'segreto', isPrivate = true, canWrite = true } = {}) {
  const blobs = new Map(), trees = new Map(), commits = new Map(), log = [];
  let ref = null, failAfter = Infinity;
  const put = (buf) => { const s = id(Buffer.concat([Buffer.from('b'), buf])); blobs.set(s, buf); return s; };
  const tree = (files) => { const s = id(JSON.stringify([...files].sort())); trees.set(s, files); return s; };
  const commit = (t, message, parents) => { const s = id(t + message + commits.size); commits.set(s, { tree: t, message, parents }); return s; };
  const handle = (method, url, headers, text) => {
    const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), u = new URL(url), body = text ? JSON.parse(text) : null;
    const j = (status, o) => ({ status, body: Buffer.from(JSON.stringify(o)), type: 'application/json' });
    if (!u.pathname.startsWith(`/repos/${repo}`)) return j(404, {});
    if (h.authorization && h.authorization !== `Bearer ${token}`) return j(401, {});
    if (!h.authorization && isPrivate) return j(404, {});
    const p = u.pathname.slice(`/repos/${repo}`.length);
    if (method !== 'GET') {
      if (!canWrite || !h.authorization) return j(403, { message: 'Resource not accessible by personal access token' });
      if (--failAfter < 0) return null; // connessione caduta
      log.push(`${method} ${p}`);
    }
    if (p === '') return j(200, { full_name: repo, private: isPrivate, default_branch: 'main' });
    if (p === '/git/ref/heads/main') return ref ? j(200, { object: { sha: ref } }) : j(409, { message: 'Git Repository is empty.' });
    let m;
    if ((m = /^\/git\/commits\/(\w+)$/.exec(p))) return j(200, { sha: m[1], tree: { sha: commits.get(m[1]).tree } });
    if ((m = /^\/git\/trees\/(\w+)$/.exec(p)) && method === 'GET') return j(200, { tree: [...trees.get(m[1])].map(([path, sha]) => ({ path, sha, type: 'blob' })) });
    if ((m = /^\/git\/blobs\/(\w+)$/.exec(p))) return h.accept.includes('raw') ? { status: 200, body: blobs.get(m[1]), type: 'application/octet-stream' } : j(500, {});
    if (p.startsWith('/contents/') && method === 'PUT') { ref = commit(tree(new Map([[p.slice(10), put(Buffer.from(body.content, 'base64'))]])), body.message, []); return j(201, {}); }
    if (!ref) return j(409, { message: 'Git Repository is empty.' });
    if (p === '/git/blobs') return j(201, { sha: put(Buffer.from(body.content, body.encoding)) });
    if (p === '/git/trees') {
      const f = new Map(trees.get(body.base_tree));
      for (const e of body.tree) if (e.sha === null) f.delete(e.path); else f.set(e.path, e.sha || put(Buffer.from(e.content)));
      return j(201, { sha: tree(f) });
    }
    if (p === '/git/commits') return j(201, { sha: commit(body.tree, body.message, body.parents) });
    if (p === '/git/refs/heads/main' && method === 'PATCH') { if (commits.get(body.sha).parents[0] !== ref) return j(422, {}); ref = body.sha; return j(200, {}); }
    return j(404, {});
  };
  const files = () => (ref ? trees.get(commits.get(ref).tree) : new Map());
  return {
    handle, log, files, commits, breakAfter: (n) => { failAfter = n; },
    read: (path) => blobs.get(files().get(path)),
    fetch: async (url, o = {}) => { const r = handle(o.method || 'GET', url, o.headers || {}, o.body); if (!r) throw new TypeError('rete'); return new Response(r.body, { status: r.status, headers: { 'content-type': r.type } }); },
  };
}
