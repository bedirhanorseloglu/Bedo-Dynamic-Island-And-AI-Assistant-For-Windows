import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';

function load(name) {
  const output = buildSync({
    entryPoints: ['src/components/bedo/' + name + '.jsx'],
    bundle: true, write: false, platform: 'node', packages: 'external',
  });
  const component = { exports: {} };
  new Function('module', 'require', output.outputFiles[0].text)(component, createRequire(import.meta.url));
  return component.exports.default;
}
const Conversation = load('BedoConversation');
const render = props => renderToStaticMarkup(React.createElement(Conversation, {
  userTranscript: 'Hello', langCode: 'en', documentVisible: true, ...props,
}));

test('camera waits for a decoded image before showing the live badge', () => {
  const Preview = load('CameraPreview');
  for (const frame of [null, 'pending.jpg']) {
    const html = renderToStaticMarkup(React.createElement(Preview, { frame, langCode: 'en' }));
    assert.match(html, /Starting camera/);
    assert.doesNotMatch(html, /cam-badge/);
  }
});

test('initialisation marks the current stage without a separate halo', () => {
  const html = renderToStaticMarkup(React.createElement(load('BedoProgress'), {
    stage: { stepIndex: 1, totalSteps: 3 }, children: 'Preparing memory',
  }));
  assert.match(html, /data-step="done".*data-step="current".*data-step="next"/);
});

test('listening wave pauses when hidden', () => {
  assert.match(render({ listening: true }), /data-active="true"/);
  assert.match(render({ listening: true, documentVisible: false }), /data-active="false"/);
  assert.doesNotMatch(render({ listening: false }), /conversation-wave/);
});
test('conversation displays research, thinking and answer states', () => {
  assert.match(render({ researchState: { phase: 'searching' } }), /Searching web/);
  assert.match(render({ isThinking: true }), /Thinking/);
  assert.match(render({ reply: 'Good morning' }), /Good morning/);
});

test('a late microphone sample cannot replace a pending or streaming answer', () => {
  assert.match(render({ listening: true, isThinking: true }), /data-phase="thinking"/);
  const html = render({ listening:true, isThinking:true, reply:'Ready', isStreaming:true });
  assert.match(html, /data-phase="reply"/);
  assert.doesNotMatch(html, /conversation-wave/);
});
