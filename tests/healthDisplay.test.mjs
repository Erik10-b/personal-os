import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
function compile(path, dependencies = {}) {
  const result = {};
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(name => dependencies[name] ?? require(name), result);
  return result;
}
const display = compile('../lib/healthDisplay.ts');
test('Health calendar day uses Berlin at midnight and across summer time', () => {
  assert.equal(display.healthDay(new Date('2026-11-02T23:30:00Z')), '2026-11-03');
  assert.equal(display.healthDay(new Date('2026-07-01T22:30:00Z')), '2026-07-02');
  assert.equal(display.healthDay(new Date('2026-11-02T22:30:00Z')), '2026-11-02');
});
test('shortcut URL targets the exact installed name without credentials', () => {
  const url = new URL(display.healthShortcutUrl);
  assert.equal(url.protocol, 'shortcuts:');
  assert.equal(url.hostname, 'run-shortcut');
  assert.equal(url.searchParams.get('name'), 'Personal OS - Health');
  assert.equal([...url.searchParams].length, 1);
});
const { HomeStepsCard } = compile('../components/health/HomeStepsCard.tsx', {
  'next/link': { default: ({ children, ...props }) => React.createElement('a', props, children) },
  './HealthSyncButton': { HealthReturnRefresh: () => null, HealthSyncButton: () => React.createElement('a', { href: display.healthShortcutUrl }, 'Health synchronisieren') },
});
test('home card distinguishes missing, unavailable, zero and imported steps', () => {
  const render = props => renderToStaticMarkup(React.createElement(HomeStepsCard, props));
  const missing = render({ daily: null, available: true });
  assert.ok(missing.includes('<strong>—</strong>'));
  assert.ok(missing.includes('Heute noch nicht übertragen'));
  assert.ok(render({ daily: null, available: false }).includes('Health gerade nicht erreichbar'));
  const zero = render({ daily: { steps: 0, observed_at: '2026-11-03T07:15:00Z' }, available: true });
  assert.ok(zero.includes('<strong>0</strong>'));
  assert.ok(zero.includes('Datenstand 08:15 Uhr'));
  const steps = render({ daily: { steps: 6233, observed_at: '2026-11-03T07:15:00Z' }, available: true });
  assert.ok(steps.includes('6.233'));
  assert.ok(steps.includes('Health synchronisieren'));
});
