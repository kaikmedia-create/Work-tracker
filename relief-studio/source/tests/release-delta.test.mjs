import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {applySourceEdits, applyVerifiedDelta} from '../public/release-delta.mjs';
import {removeLegacySimpleStudio} from '../tools/source-layers.mjs';
const hash = value => createHash('sha256').update(value).digest('hex');
const change = () => ({base:hash('a\nb\nc'),result:hash('a\nB\nc\nd'),edits:[[1,1,['B']],[3,0,['d']]]});
const files = () => ({'public/a.js':'a\nb\nc','public/b.js':'a\nb\nc'});
const patch = () => ({version:'test', changes:{'public/a.js':change(),'public/b.js':change()}});
const names = Object.keys(files());
test('verified edits use original line offsets',async()=>assert.equal(await applySourceEdits('a\nb\nc',change(),'a',hash),'a\nB\nc\nd'));
test('async browser-style digest is supported',async()=>assert.equal(await applySourceEdits('a\nb\nc',change(),'a',async s=>hash(s)),'a\nB\nc\nd'));
test('package applies all files without adding targets',async()=>{const f=files();assert.equal(await applyVerifiedDelta(f,patch(),'test',names,hash),f);assert.deepEqual(f,{'public/a.js':'a\nB\nc\nd','public/b.js':'a\nB\nc\nd'});});
test('package is atomic when the second checksum is wrong',async()=>{const f=files(),before={...f},p=patch();p.changes['public/b.js'].result='0'.repeat(64);await assert.rejects(()=>applyVerifiedDelta(f,p,'test',names,hash),/Prüfsumme/);assert.deepEqual(f,before);});
test('unrecognized source is never overwritten',async()=>await assert.rejects(()=>applySourceEdits('changed',change(),'a',hash),/refusing overwrite/));
for(const [label,edit] of [['negative offset',[-1,0,[]]],['negative count',[0,-1,[]]],['fractional offset',[.5,1,[]]],['past end',[3,1,[]]],['non-string line',[0,0,[42]]],['embedded newline',[0,0,['x\ny']]],['invalid tuple',[0,0]]]){
 test('reject '+label,async()=>{const c=change();c.edits=[edit];await assert.rejects(()=>applySourceEdits('a\nb\nc',c,'a',hash),/Invalid source edit/);});
}
test('overlapping edits are rejected',async()=>{const c=change();c.edits=[[0,2,[]],[1,1,[]]];await assert.rejects(()=>applySourceEdits('a\nb\nc',c,'a',hash),/Invalid source edit/);});
for(const reason of ['version','missing','unexpected','checksum'])test('reject package '+reason,async()=>{const p=patch();if(reason==='version')p.version='bad';if(reason==='missing')delete p.changes['public/a.js'];if(reason==='unexpected')p.changes['other.js']=change();if(reason==='checksum')p.changes['public/a.js'].base='bad';const f=files();await assert.rejects(()=>applyVerifiedDelta(f,p,'test',names,hash));assert.deepEqual(f,files());});
test('legacy UI migration removes only the exact published footer',async()=>{const old=await readFile(new URL('./fixtures/studio-simple-v1-app.txt',import.meta.url),'utf8');assert.equal(removeLegacySimpleStudio('public/app.js','original\n'+old),'original\n');assert.throws(()=>removeLegacySimpleStudio('public/app.js','original\n'+old+'edit'),/refusing/);assert.throws(()=>removeLegacySimpleStudio('public/app.js',old.replace('Dein Ort.','Changed.')),/refusing/);assert.equal(removeLegacySimpleStudio('public/core.js',old),old);});
