'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { DEFAULT_OLLAMA_PORT, parseOllamaPortOverride, applyOllamaPort } = require('./ollama-port');

test('no override keeps the default port and leaves OLLAMA_HOST alone', () => {
  const env = { OLLAMA_HOST: '0.0.0.0' };
  assert.strictEqual(applyOllamaPort(env), DEFAULT_OLLAMA_PORT);
  assert.strictEqual(env.OLLAMA_HOST, '0.0.0.0');
});

test('an empty override is no override', () => {
  const env = { STENOAI_OLLAMA_PORT: '' };
  assert.strictEqual(applyOllamaPort(env), 11434);
  assert.strictEqual(env.OLLAMA_HOST, undefined);
});

test('a valid override moves the port and points OLLAMA_HOST at loopback', () => {
  const env = { STENOAI_OLLAMA_PORT: ' 11534 ' };
  assert.strictEqual(applyOllamaPort(env), 11534);
  assert.strictEqual(env.OLLAMA_HOST, '127.0.0.1:11534');
});

test('malformed or out-of-range overrides are ignored', () => {
  for (const raw of ['abc', '80', '1023', '65536', '11534x', '-1', '1e4', '0x2d0e']) {
    assert.strictEqual(parseOllamaPortOverride(raw), null, raw);
  }
  assert.strictEqual(parseOllamaPortOverride(undefined), null);
});
