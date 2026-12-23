const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const { root, requireApply } = require('../scripts/lib/config.cjs');
const { sha256, evidenceFiles, backupFiles, verifyBackup, reviewedReadiness, verifyRuntimeDependencies, labelRecovery } = require('../scripts/lib/safety.cjs');
const id = '00D000000000000AAA';
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); };
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-hardening-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const work = path.join(directory, 'work');
  const cfg = { root: directory, work, expectedOrgId: id, targetOrg: 'OfflineTest', namespace: 'omnistudio', apiVersion: '68.0', backup: path.join(work, 'backup-project'), migration: path.join(work, 'migration-project') };
  const configFile = path.join(directory, 'config.json');
  write(configFile, { targetOrg: cfg.targetOrg, expectedOrgId: id, namespace: 'omnistudio', apiVersion: '68.0', workDir: './work' });
  write(path.join(cfg.backup, 'sfdx-project.json'), { packageDirectories: [{ path: 'force-app', default: true }], sourceApiVersion: '68.0' });
  write(path.join(cfg.backup, 'force-app/main/default/classes/Example.cls'), 'public class Example {}');
  write(path.join(work, 'backup-retrieve-result.json'), { status: 0, result: { status: 'Succeeded', success: true } });
  write(path.join(work, 'backup-before-migration.zip'), 'archive bytes for hash validation');
  write(path.join(work, 'backup-sha256.json'), { orgId: id, files: backupFiles(cfg.backup).map(file => ({ file, sha256: sha256(fs.readFileSync(path.join(cfg.backup, file))) })), zipSha256: sha256(fs.readFileSync(path.join(work, 'backup-before-migration.zip'))) });
  write(path.join(work, 'preflight.json'), { orgId: id, collection: { complete: true }, settings: { enableOmniStudioMetadata: true, enableStandardOmniStudioRuntime: false }, experienceSettings: {}, interactionConfig: [] });
  write(path.join(work, 'collection-status.json'), { orgId: id, complete: true });
  write(path.join(work, 'local-summary.json'), { parseErrors: [] });
  write(path.join(work, 'org-summary.json'), { parseErrors: [] });
  write(path.join(work, 'verification.json'), { orgId: id, comparison: { sameOrg: true, settingsUnchanged: true, experienceSettingsUnchanged: true, interactionConfigUnchanged: true } });
  write(path.join(work, 'official-full-result.json'), { apexAssessmentInfos: [], lwcAssessmentInfos: [] });
  const review = { orgId: id, decision: 'ready', reviewedBy: 'Offline reviewer', reviewedAt: '2026-01-01T00:00:00.000Z', coverageReviewed: true, warningsReviewed: true, unresolvedBlockers: [], runtimeDependencies: { reviewed: true, customizationBundleRequired: false, bundleVersion: '', lwcModules: [], messageChannels: [] } };
  const bind = () => { review.evidenceSha256 = Object.fromEntries(evidenceFiles.map(name => [name, sha256(fs.readFileSync(path.join(work, name)))])); write(path.join(work, 'readiness-review.json'), review); };
  bind();
  // All connections, native assistant calls and writes below are local mocks. Network is blocked.
  const preload = path.join(directory, 'preload.cjs');
  write(preload, `
const fs=require('fs'),path=require('path'),Module=require('module');
const configPath=${JSON.stringify(path.join(root, 'scripts/lib/config.cjs'))};
const config=require(configPath),cfg=config.config(),directory=${JSON.stringify(directory)};
const fail=()=>{throw Error('Network forbidden in offline tests');};
for(const name of ['http','https']){const module=require(name);module.request=module.get=fail;}
require('net').Socket.prototype.connect=fail;global.fetch=fail;
const list=records=>({records,done:true});
const connection={instanceUrl:'https://example.invalid',getAuthInfoFields:()=>({orgId:process.env.WRONG_INTERNAL?'different':cfg.expectedOrgId,userId:'offline'}),
query:async q=>{if(q.includes('FROM Organization'))return list([{Id:cfg.expectedOrgId,IsSandbox:true}]);if(process.env.FAIL_READS)throw Error('Mock denied read');return list([]);},
metadata:{read:async type=>{if(process.env.FAIL_READS)throw Error('Mock denied metadata');return type==='OmniStudioSettings'?JSON.parse(fs.readFileSync(path.join(cfg.work,'preflight.json'))).settings:type==='LanguageSettings'?{enableTranslationWorkbench:true}:{};}},
tooling:{query:async()=>list([{DeveloperName:'omniscriptBaseMixin',NamespacePrefix:null}])},
sobject:()=>({describe:async()=>{if(process.env.FAIL_READS)throw Error('Mock denied describe');return {fields:[{name:'Id',type:'id'}]};}}),
request:async request=>{fs.appendFileSync(path.join(directory,'requests.txt'),request.url+'\\n');return {results:[{status:process.env.LABEL_STATUS||'Created'}]};}};
class Org{static async create(){return new Org();}getConnection(){return connection;}getOrgId(){return cfg.expectedOrgId;}getUsername(){return 'offline';}}
const load=Module._load;Module._load=function(request,...args){if(request==='@salesforce/core')return {Org};return load.call(this,request,...args);};
config.config=()=>({...cfg,root:directory});config.pluginRoot=()=>path.join(directory,'plugin');
`);
  write(path.join(directory, 'plugin/lib/commands/omnistudio/migration/migrate.js'), `exports.default={run:async args=>{require('fs').writeFileSync(${JSON.stringify(path.join(directory, 'native-called.json'))},JSON.stringify(args));return {results:[]};}};`);
  const run = (name, args = [], environment = {}) => cp.spawnSync(process.execPath, ['--require', preload, path.join(root, 'scripts', name), ...args], { encoding: 'utf8', env: { ...process.env, OMNI_MIGRATION_CONFIG: configFile, ...environment } });
  return { directory, work, cfg, review, bind, run };
}

test('write confirmation rejects missing flag and mismatching ID', () => {
  assert.throws(() => requireApply({ expectedOrgId: id }, ['--apply', id]));
  assert.throws(() => requireApply({ expectedOrgId: id }, ['--apply', '--confirm-org', 'other']));
  assert.doesNotThrow(() => requireApply({ expectedOrgId: id }, ['--apply', '--confirm-org', id]));
});

test('backup rejects added files, modified source, archive and failed retrieval', t => {
  const f = fixture(t); assert.ok(verifyBackup(f.cfg));
  const added = path.join(f.cfg.backup, 'force-app/main/default/classes/Added.cls');
  write(added, 'extra'); assert.throws(() => verifyBackup(f.cfg), /file set/); fs.unlinkSync(added);
  const source = path.join(f.cfg.backup, 'force-app/main/default/classes/Example.cls');
  write(source, 'modified'); assert.throws(() => verifyBackup(f.cfg), /source changed/); write(source, 'public class Example {}');
  write(path.join(f.work, 'backup-before-migration.zip'), 'tampered'); assert.throws(() => verifyBackup(f.cfg), /archive hash/);
  write(path.join(f.work, 'backup-retrieve-result.json'), { status: 1 }); assert.throws(() => verifyBackup(f.cfg), /Successful metadata retrieval/);
});

test('snapshot requires successful retrieval, rejects overwrite and excludes credentials', t => {
  const f = fixture(t);
  for (const file of ['backup-before-migration.zip', 'backup-sha256.json']) fs.unlinkSync(path.join(f.work, file));
  write(path.join(f.cfg.backup, '.npmrc'), 'private placeholder');
  let result = f.run('snapshot-backup.cjs'); assert.equal(result.status, 0, result.stderr);
  assert.ok(verifyBackup(f.cfg)); assert.ok(!read(path.join(f.work, 'backup-sha256.json')).files.some(entry => entry.file === '.npmrc'));
  result = f.run('snapshot-backup.cjs'); assert.notEqual(result.status, 0); assert.match(result.stderr, /already exists/);
});

test('readiness binds reviewed evidence and blocks collection, parsing and state failures', t => {
  const f = fixture(t); assert.ok(reviewedReadiness(f.cfg));
  write(path.join(f.work, 'local-summary.json'), { parseErrors: ['bad JSON'] });
  assert.throws(() => reviewedReadiness(f.cfg), /evidence changed/); f.bind();
  assert.throws(() => reviewedReadiness(f.cfg), /parse errors/);
  write(path.join(f.work, 'local-summary.json'), { parseErrors: [] });
  write(path.join(f.work, 'collection-status.json'), { orgId: id, complete: false }); f.bind();
  assert.throws(() => reviewedReadiness(f.cfg), /Complete org collection/);
  write(path.join(f.work, 'collection-status.json'), { orgId: id, complete: true });
  write(path.join(f.work, 'verification.json'), { orgId: id, comparison: { sameOrg: true } }); f.bind();
  assert.throws(() => reviewedReadiness(f.cfg), /state changes/);
});

test('readiness rejects pending reviews, blockers and native assessment failures', t => {
  const f = fixture(t);
  f.review.decision = 'pending'; f.bind(); assert.throws(() => reviewedReadiness(f.cfg), /ready decision/);
  f.review.decision = 'ready'; f.review.unresolvedBlockers = ['unfixed']; f.bind(); assert.throws(() => reviewedReadiness(f.cfg), /blockers/);
  f.review.unresolvedBlockers = [];
  write(path.join(f.work, 'official-full-result.json'), { apexAssessmentInfos: [{ status: 'Failed' }], lwcAssessmentInfos: [] }); f.bind();
  assert.throws(() => reviewedReadiness(f.cfg), /unresolved failures/);
});

test('readiness infers runtime imports, requires supported bundle and preserves app-only dependencies', t => {
  const f = fixture(t);
  write(path.join(f.work, 'official-full-result.json'), { apexAssessmentInfos: [], lwcAssessmentInfos: [{ changeInfos: [{ diff: JSON.stringify([{ new: "import base from 'c/omniscriptBaseMixin'; import channel from '@salesforce/messageChannel/omniChannel__c';" }]) }] }] });
  f.bind(); assert.throws(() => reviewedReadiness(f.cfg), /254 or higher/);
  f.review.runtimeDependencies.bundleVersion = '254.0.0'; f.bind();
  const result = reviewedReadiness(f.cfg); assert.deepEqual(result.lwcModules, ['omniscriptBaseMixin']); assert.deepEqual(result.messageChannels, ['omniChannel__c']);
  write(path.join(f.work, 'official-full-result.json'), { apexAssessmentInfos: [], lwcAssessmentInfos: [] });
  f.review.runtimeDependencies.bundleVersion = ''; f.review.runtimeDependencies.lwcModules = ['applicationInput']; f.bind();
  assert.doesNotThrow(() => reviewedReadiness(f.cfg));
});

test('runtime dependency lookup paginates and validates namespaced channels', async () => {
  const connection = { tooling: { query: async () => ({ records: [], done: false, nextRecordsUrl: 'page2' }), queryMore: async () => ({ records: [{ DeveloperName: 'omniscriptBaseMixin', NamespacePrefix: null }, { DeveloperName: 'Bridge', NamespacePrefix: 'example' }], done: true }) } };
  await verifyRuntimeDependencies(connection, { lwcModules: ['omniscriptBaseMixin'], messageChannels: ['example__Bridge__c'] });
  await assert.rejects(verifyRuntimeDependencies(connection, { lwcModules: ['missing'], messageChannels: [] }), /Missing LightningComponentBundle/);
});

test('normal migration entry point blocks missing readiness before invocation or marker', t => {
  const f = fixture(t); fs.unlinkSync(path.join(f.work, 'readiness-review.json'));
  const result = f.run('run-migration-once.cjs', ['--apply', '--confirm-org', id]);
  assert.notEqual(result.status, 0); assert.ok(!fs.existsSync(path.join(f.directory, 'native-called.json'))); assert.ok(!fs.existsSync(path.join(f.directory, '.migration-state')));
});

test('normal migration entry point uses verified copy and preserves single-attempt evidence', t => {
  const f = fixture(t); const args = ['--apply', '--confirm-org', id];
  let result = f.run('run-migration-once.cjs', args); assert.equal(result.status, 0, result.stderr);
  const marker = path.join(f.directory, '.migration-state', id.slice(0, 15) + '.json');
  const state = read(marker); assert.equal(state.assistantInvoked, true); assert.equal(state.phase, 'assistant-returned');
  assert.equal(fs.readFileSync(path.join(f.cfg.migration, 'force-app/main/default/classes/Example.cls'), 'utf8'), 'public class Example {}');
  fs.rmSync(f.cfg.migration, { recursive: true }); // A lost working copy must not bypass the retained marker.
  const nativeBefore = fs.statSync(path.join(f.directory, 'native-called.json')).mtimeMs;
  result = f.run('run-migration-once.cjs', args); assert.notEqual(result.status, 0); assert.equal(fs.statSync(path.join(f.directory, 'native-called.json')).mtimeMs, nativeBefore);
  assert.deepEqual(read(marker), state);
});

test('local inventory includes Integration Procedure folder with no LWC directory and fails malformed JSON', t => {
  const f = fixture(t); const source = path.join(f.cfg.backup, 'force-app/main/default/omniIntegrationProcedures/Example.oip-meta.xml');
  write(source, '<OmniIntegrationProcedure><name>Example</name><isActive>true</isActive><propertySetConfig>{}</propertySetConfig></OmniIntegrationProcedure>');
  let result = f.run('assess-local.cjs'); assert.equal(result.status, 0, result.stderr);
  assert.equal(read(path.join(f.work, 'local-summary.json')).counts['Integration Procedure'], 1);
  write(source, '<OmniIntegrationProcedure><name>Example</name><propertySetConfig>{bad</propertySetConfig></OmniIntegrationProcedure>');
  result = f.run('assess-local.cjs'); assert.notEqual(result.status, 0); assert.equal(read(path.join(f.work, 'local-summary.json')).parseErrors.length, 1);
});

test('missing LWC status field is unknown, rather than non-LWC', t => {
  const f = fixture(t);
  for (const name of ['OmniProcessElement', 'OmniDataTransform', 'OmniUiCard', 'OmniDataTransformItem']) write(path.join(f.work, 'org-' + name + '.json'), []);
  write(path.join(f.work, 'org-dm-feature-details.json'), []);
  write(path.join(f.work, 'org-OmniProcess.json'), [{ Id: 'example', Name: 'Example', IsActive: true }]);
  const result = f.run('analyze-org.cjs'); assert.equal(result.status, 0, result.stderr);
  const codes = read(path.join(f.work, 'org-component-inventory.json'))[0].signalCodes;
  assert.ok(codes.includes('LWC_STATUS_UNKNOWN')); assert.ok(!codes.includes('NON_LWC_REVIEW'));
});

test('read collectors save errors and return failure rather than successful zero counts', t => {
  const f = fixture(t);
  let result = f.run('preflight.cjs', [], { FAIL_READS: '1' }); assert.notEqual(result.status, 0);
  assert.equal(read(path.join(f.work, 'preflight.json')).collection.complete, false);
  assert.equal(JSON.parse(result.stdout).processes, null);
  result = f.run('read-org.cjs', [], { FAIL_READS: '1' }); assert.notEqual(result.status, 0);
  assert.equal(read(path.join(f.work, 'collection-status.json')).complete, false);
});

function recoveryFixture(t, state = { assistantInvoked: true }) {
  const f = fixture(t);
  write(path.join(f.directory, '.migration-state', id.slice(0, 15) + '.json'), { orgId: id, project: f.cfg.migration, ...state });
  write(path.join(f.work, 'failure.json'), { operation: 'clone-custom-label-localizations', error: 'Mock localization failure' });
  write(path.join(f.work, 'label-recovery-review.json'), { orgId: id, reviewedBy: 'Offline reviewer', failedSteps: ['clone-custom-label-localizations'], failureEvidenceFile: 'failure.json', failureEvidenceSha256: sha256(fs.readFileSync(path.join(f.work, 'failure.json'))) });
  return f;
}

test('label recovery only POSTs reviewed failed operation and retains unknown statuses', t => {
  const f = recoveryFixture(t);
  const result = f.run('retry-label-step.cjs', ['--apply', '--confirm-org', id], { LABEL_STATUS: 'Unknown' });
  assert.notEqual(result.status, 0); assert.match(result.stderr, /unknown statuses/);
  const requests = fs.readFileSync(path.join(f.directory, 'requests.txt'), 'utf8').trim().split('\n');
  assert.equal(requests.length, 1); assert.match(requests[0], /clone-custom-label-localizations$/);
  assert.equal(read(path.join(f.work, 'label-step-retry-result.json'))['clone-custom-label-localizations'].results[0].status, 'Unknown');
});

test('label recovery supports completed legacy markers but rejects preparation-only attempts', t => {
  const legacy = recoveryFixture(t, { assistantInvoked: undefined, phase: 'Assistant returned; inspect reports', finishedAt: '2026-01-01T00:00:00Z' });
  assert.deepEqual(labelRecovery(legacy.cfg), ['clone-custom-label-localizations']);
  const stopped = recoveryFixture(t, { assistantInvoked: false, phase: 'stopped-for-inspection' });
  assert.throws(() => labelRecovery(stopped.cfg), /No confirmed assistant invocation/);
});
