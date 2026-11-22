import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './fixture.mjs';
import '../public/poster.js';
import {removeLegacySimpleStudio} from '../tools/source-layers.mjs';
import {applySimpleStudio as applyLegacyStudio} from './fixtures/studio-simple-v2.mjs';
const R = globalThis.RS;

test('poster base layers are always enabled, including explicit legacy false values', () => {
  for (const value of [false, true, 0, null, undefined]) {
    const settings = R.cleanSettings({mode:'poster', showBuildings:value, showLabels:value});
    assert.equal(settings.showBuildings, true);
    assert.equal(settings.showLabels, true);
  }
});
test('poster layer policy does not change model settings', () => {
  const settings = R.cleanSettings({mode:'model', showBuildings:false, showLabels:false});
  assert.equal(settings.showBuildings, false);
  assert.equal(settings.showLabels, false);
});
test('old project imports enable both layers without losing data or road thickness', () => {
  const input = structuredClone(fixture);
  Object.assign(input.settings, {mode:'poster', showBuildings:false, showLabels:false,
    major:4.1, secondary:3.9, local:3, paths:2});
  const output = R.validateProject(input);
  assert.equal(output.settings.showBuildings, true);
  assert.equal(output.settings.showLabels, true);
  for (const key of ['major','secondary','local','paths']) assert.equal(output.settings[key], input.settings[key]);
  assert.deepEqual(output.data, input.data);
});
test('preview and export scenes include buildings and names despite old disabled layer flags', () => {
  for (const options of [{}, {preview:true}, {preview:true,designPreview:true}]) {
    const settings = {mode:'poster', showBuildings:false, showLabels:false, contours:false};
    const scene = R.posterScene(fixture.data, settings, options);
    assert.ok(scene.ops.some(op => op.role === 'landmark' && op.value === 'Testburg'));
    assert.ok(scene.ops.filter(op => op.type === 'polygon').length >= fixture.data.buildings.length);
  }
});
test('individual marker choices and collision policy are not overwritten by enabling the layer', () => {
  const scene = R.posterScene(fixture.data, {mode:'poster',showLabels:false,
    landmarkOverrides:{'way/castle':{label:false}}});
  assert.ok(!scene.ops.some(op => op.role === 'landmark' && op.value === 'Testburg'));
});
const legacyLayers = applyLegacyStudio({'public/app.js':'', 'public/style.css':''});
for (const [name, footer] of Object.entries(legacyLayers)) {
  test(`known published ${name} footer migrates byte-exactly`, () => {
    const base = '/* verified source */\n';
    assert.equal(removeLegacySimpleStudio(name, base + footer), base);
  });
  test(`modified legacy ${name} footer is not silently removed`, () => {
    assert.throws(() => removeLegacySimpleStudio(name, footer + '// modified'), /refusing/);
  });
}
