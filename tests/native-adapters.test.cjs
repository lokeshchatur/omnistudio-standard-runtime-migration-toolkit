const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const { root, pluginRoot } = require('../scripts/lib/config.cjs');

test('patched parser accepts surrogate input through the pinned HTML consumer', () => {
  const { JSDOM } = require('jsdom');
  assert.doesNotThrow(() => new JSDOM('<p>\uDC00\uDC00</p>'));
});

test('actual pinned native Apex/LWC assessment adapters produce diffs without org access', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-native-adapter-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, value); };
  const base = path.join(directory, 'force-app/main/default');
  const apex = path.join(base, 'classes/Example.cls');
  const lwc = path.join(base, 'lwc/example/example.js');
  write(apex, 'global class Example implements omnistudio.VlocityOpenInterface2 { global Object invokeMethod(String name, Map<String,Object> input, Map<String,Object> output, Map<String,Object> options) { return true; } }');
  write(lwc, "import { LightningElement } from 'lwc';\nimport { OmniscriptBaseMixin } from 'omnistudio/omniscriptBaseMixin';\nexport default class Example extends OmniscriptBaseMixin(LightningElement) {}\n");
  write(path.join(base, 'lwc/example/example.html'), '<template><omnistudio-input></omnistudio-input></template>');
  write(path.join(base, 'lwc/example/example.js-meta.xml'), '<LightningComponentBundle xmlns="http://soap.sforce.com/2006/04/metadata"><apiVersion>68.0</apiVersion><isExposed>false</isExposed><runtimeNamespace>omnistudio</runtimeNamespace></LightningComponentBundle>');
  const originals = [apex, lwc].map(file => fs.readFileSync(file, 'utf8'));
  const runner = path.join(directory, 'runner.cjs');
  write(runner, `
const assert=require('node:assert/strict'),path=require('path');
const fail=()=>{throw Error('Org/network access forbidden in native adapter test');};
for(const name of ['http','https']){const module=require(name);module.request=module.get=fail;}
require('net').Socket.prototype.connect=fail;global.fetch=fail;
const plugin=${JSON.stringify(pluginRoot())};
const load=name=>require(path.join(plugin,'lib',name));
require(${JSON.stringify(path.join(root, 'node_modules/@salesforce/core'))}).Org.create=fail;
load('utils/logger/fileLogger').FileLogger.writeLog=()=>{};
load('utils/logger').Logger.sfLogger={info(){},debug(){},warn(){},error(){}};
load('migration/base').createProgressBar=()=>({start(){},update(){},stop(){}});
const org={getConnection:fail};
const apex=new (load('migration/related/ApexMigration').ApexMigration)(${JSON.stringify(directory)},'omnistudio',org).assess();
const lwc=new (load('migration/related/LwcMigration').LwcMigration)(${JSON.stringify(directory)},'omnistudio',org).assessment();
assert.equal(apex.length,1);assert.equal(apex[0].errors.length,0,JSON.stringify(apex));assert.ok(apex[0].diff.length);assert.ok(JSON.stringify(apex).includes('Callable'));
assert.equal(lwc.length,1);assert.equal(lwc[0].errors.length,0);assert.ok(JSON.stringify(lwc).includes('c/omniscriptBaseMixin'));
assert.equal(typeof load('commands/omnistudio/migration/assess').default.run,'function');
assert.equal(typeof load('commands/omnistudio/migration/migrate').default.run,'function');
`);
  const result = cp.spawnSync(process.execPath, [runner], { encoding: 'utf8', cwd: directory });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.deepEqual([apex, lwc].map(file => fs.readFileSync(file, 'utf8')), originals);
});
