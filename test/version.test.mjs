import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION } from '../docs/js/version.js';

const sw = fs.readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8');
test('versione dell’app e cache coincidono', () => assert.ok(sw.includes(`'godpack-${VERSION}'`)));
test('tutti i moduli sono disponibili senza internet', () => {
  for (const f of fs.readdirSync(new URL('../docs/js/', import.meta.url))) assert.ok(sw.includes(`'${f.replace('.js', '')}'`), f);
});
