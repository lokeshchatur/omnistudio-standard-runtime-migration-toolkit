const fs = require('node:fs');
const path = require('node:path');
const { Org } = require('@salesforce/core');
const { config, checkedOrg, requireApply, readJson, save, pluginRoot } = require('./lib/config.cjs');
const { sha256, reviewedReadiness, verifyBackup, verifyRuntimeDependencies } = require('./lib/safety.cjs');

async function main() {
  const cfg = config();
  requireApply(cfg);
  const readiness = reviewedReadiness(cfg);
  const { c } = await checkedOrg(cfg);
  await verifyRuntimeDependencies(c, readiness);
  const before = readJson(path.join(cfg.work, 'preflight.json'));
  const settings = await c.metadata.read('OmniStudioSettings', ['OmniStudio']);
  const value = item => Array.isArray(item) ? item[0] : item;
  for (const key of ['enableOmniStudioMetadata', 'enableStandardOmniStudioRuntime']) {
    if (String(value(settings)[key]) !== String(value(before.settings)[key])) throw Error('Reviewed starting setting changed: ' + key);
  }
  if (![true, 'true'].includes(value(settings).enableOmniStudioMetadata)) throw Error('This procedure requires standard data model with Metadata API enabled');
  if (fs.existsSync(cfg.migration)) throw Error('Migration working copy already exists');
  const plugin = pluginRoot();
  const command = require(path.join(plugin, 'lib/commands/omnistudio/migration/migrate')).default;
  // Pin connections created internally by the assistant as well as the initial preflight connection.
  const originalConnection = Org.prototype.getConnection;
  Org.prototype.getConnection = function(...args) {
    const connection = originalConnection.apply(this, args);
    if (String(connection.getAuthInfoFields().orgId).slice(0, 15) !== cfg.expectedOrgId.slice(0, 15)) throw Error('Assistant resolved an unexpected org');
    return connection;
  };
  const stateDir = path.join(cfg.root, '.migration-state');
  fs.mkdirSync(stateDir, { recursive: true });
  const marker = path.join(stateDir, cfg.expectedOrgId.slice(0, 15) + '.json');
  const state = {
    orgId: cfg.expectedOrgId, target: cfg.targetOrg, startedAt: new Date().toISOString(),
    phase: 'preparing-working-copy', assistantInvoked: false, toolVersion: '2.0.0-rc.71',
    project: cfg.migration, readinessReviewSha256: readiness.reviewSha256,
  };
  fs.writeFileSync(marker, JSON.stringify(state, null, 2) + '\n', { flag: 'wx' });
  try {
    const inventory = verifyBackup(cfg);
    for (const entry of inventory.files.filter(item => item.file === 'sfdx-project.json' || item.file.startsWith('force-app/'))) {
      const destination = path.join(cfg.migration, entry.file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(path.join(cfg.backup, entry.file), destination);
      if (sha256(fs.readFileSync(destination)) !== entry.sha256) throw Error('Working copy differs from backup: ' + entry.file);
    }
    const execution = path.join(cfg.work, 'execution');
    fs.mkdirSync(execution, { recursive: true });
    process.chdir(execution);
    console.log('Select existing project: ' + cfg.migration + '\nAnswer n to automatic deployment. Read the native consent prompts.');
    state.phase = 'assistant-invoked';
    state.assistantInvoked = true;
    save(marker, state);
    const result = await command.run(['-u', cfg.targetOrg, '-a', '--relatedobjects', 'apex,lwc,flexipage,expsites'], plugin);
    save(path.join(cfg.work, 'migration-command-result.json'), result ?? null);
    state.phase = 'assistant-returned';
    state.finishedAt = new Date().toISOString();
    save(marker, state);
    console.log('Inspect the native migration report and validate deployment and business outcomes.');
  } catch (error) {
    save(marker, { ...state, phase: 'stopped-for-inspection', error: error.message, finishedAt: new Date().toISOString() });
    throw error;
  } finally {
    Org.prototype.getConnection = originalConnection;
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
