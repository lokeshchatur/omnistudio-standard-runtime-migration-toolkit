const fs = require('node:fs');
const path = require('node:path');
const { config, checkedOrg, requireApply, save } = require('./lib/config.cjs');
const { labelRecovery } = require('./lib/safety.cjs');
const successfulStatuses = new Set(['created', 'skipped', 'success', 'succeeded', 'existing', 'already_exists', 'already exists']);
async function main() {
  const cfg = config();
  requireApply(cfg);
  const steps = labelRecovery(cfg);
  const { c } = await checkedOrg(cfg);
  const settings = await c.metadata.read('LanguageSettings', ['Language']);
  if (![true, 'true'].includes((Array.isArray(settings) ? settings[0] : settings).enableTranslationWorkbench)) throw Error('Enable Translation Workbench first');
  const output = path.join(cfg.work, 'label-step-retry-result.json');
  const result = { orgId: cfg.expectedOrgId, attemptedAt: new Date().toISOString(), selectedSteps: steps };
  fs.writeFileSync(output, JSON.stringify(result, null, 2), { flag: 'wx' });
  for (const step of steps) {
    result.inProgress = step;
    save(output, result);
    result[step] = await c.request({ method: 'POST', url: '/services/data/v' + cfg.apiVersion + '/connect/omni-runtime/omniscript/' + step, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ namespace: cfg.namespace }) });
    delete result.inProgress;
    save(output, result);
    const values = result[step]?.results;
    if (!values || typeof values !== 'object') throw Error('Unexpected label response. Inspect saved evidence before further action.');
    const entries = Array.isArray(values) ? values : Object.values(values);
    if (entries.some(entry => !entry || !successfulStatuses.has(String(entry.status).toLowerCase()) || entry.errors?.length)) {
      throw Error('Label results contain unsuccessful or unknown statuses. Inspect saved evidence.');
    }
    console.log(step + ': ' + entries.length + ' response entries. Verify actual created labels/translations separately.');
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
