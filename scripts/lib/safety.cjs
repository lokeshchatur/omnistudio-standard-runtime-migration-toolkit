const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { readJson, contained } = require('./config.cjs');

const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const evidenceFiles = ['preflight.json', 'collection-status.json', 'local-summary.json', 'org-summary.json', 'official-full-result.json', 'backup-sha256.json', 'verification.json'];
const excluded = new Set(['.git', '.sf', '.sfdx', 'node_modules', '.npmrc']);

function backupFiles(base, directory = base) {
  const names = [];
  if (fs.lstatSync(directory).isSymbolicLink()) throw Error('Backup directories must not be symbolic links');
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (excluded.has(entry.name)) continue;
    if (entry.isSymbolicLink()) throw Error('Backup must not contain symbolic links');
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) names.push(...backupFiles(base, file));
    else names.push(contained(base, file).replaceAll('\\', '/'));
  }
  return names.sort();
}

function successfulRetrieval(cfg) {
  const result = readJson(path.join(cfg.work, 'backup-retrieve-result.json'));
  if (result.status !== 0 || result.result?.status !== 'Succeeded' || result.result?.success === false) {
    throw Error('Successful metadata retrieval evidence is required before snapshotting or migration');
  }
  if (!fs.existsSync(path.join(cfg.backup, 'sfdx-project.json'))) throw Error('Missing backup project configuration');
  const files = backupFiles(cfg.backup);
  if (!files.some(name => name.startsWith('force-app/main/default/'))) throw Error('Backup contains no retrieved metadata');
  return files;
}

function verifyBackup(cfg) {
  const files = successfulRetrieval(cfg);
  const inventory = readJson(path.join(cfg.work, 'backup-sha256.json'));
  if (inventory.orgId !== cfg.expectedOrgId || !Array.isArray(inventory.files) || !inventory.files.length) {
    throw Error('Backup inventory must identify this org and contain files');
  }
  const recordedFiles = inventory.files.map(entry => entry.file).sort();
  if (JSON.stringify(files) !== JSON.stringify(recordedFiles)) throw Error('Backup file set changed or inventory contains duplicates');
  for (const entry of inventory.files) {
    const file = path.resolve(cfg.backup, entry.file);
    contained(cfg.backup, file);
    if (sha256(fs.readFileSync(file)) !== entry.sha256) throw Error('Backup source changed: ' + entry.file);
  }
  const archive = fs.readFileSync(path.join(cfg.work, 'backup-before-migration.zip'));
  if (sha256(archive) !== inventory.zipSha256) throw Error('Backup archive hash mismatch');
  return inventory;
}

function unresolvedAssessment(value) {
  if (!value || typeof value !== 'object') return false;
  if (value.error || (Array.isArray(value.errors) && value.errors.length)) return true;
  if (typeof value.status === 'string' && /fail|manual intervention|blocked/i.test(value.status)) return true;
  if (typeof value.failed === 'number' && value.failed > 0) return true;
  return Object.values(value).some(unresolvedAssessment);
}

function reviewedReadiness(cfg) {
  verifyBackup(cfg);
  const reviewFile = path.join(cfg.work, 'readiness-review.json');
  const review = readJson(reviewFile);
  if (review.orgId !== cfg.expectedOrgId || review.decision !== 'ready' || !review.reviewedBy?.trim() || /REPLACE/.test(review.reviewedBy)) {
    throw Error('Readiness review must record this org, a reviewer and a ready decision');
  }
  if (!Number.isFinite(Date.parse(review.reviewedAt)) || Date.parse(review.reviewedAt) > Date.now()) throw Error('Invalid readiness review time');
  if (review.coverageReviewed !== true || review.warningsReviewed !== true || !Array.isArray(review.unresolvedBlockers) || review.unresolvedBlockers.length) {
    throw Error('Review coverage and warnings and resolve all blockers before migration');
  }
  for (const name of evidenceFiles) {
    if (sha256(fs.readFileSync(path.join(cfg.work, name))) !== review.evidenceSha256?.[name]) throw Error('Readiness evidence changed or is unbound: ' + name);
  }
  const preflight = readJson(path.join(cfg.work, 'preflight.json'));
  const collection = readJson(path.join(cfg.work, 'collection-status.json'));
  const local = readJson(path.join(cfg.work, 'local-summary.json'));
  const orgSummary = readJson(path.join(cfg.work, 'org-summary.json'));
  const verification = readJson(path.join(cfg.work, 'verification.json'));
  if (preflight.orgId !== cfg.expectedOrgId || preflight.collection?.complete !== true) throw Error('Complete preflight for this org is required');
  if (collection.orgId !== cfg.expectedOrgId || collection.complete !== true) throw Error('Complete org collection is required');
  if (!Array.isArray(local.parseErrors) || local.parseErrors.length) throw Error('Resolve local assessment parse errors');
  if (!Array.isArray(orgSummary.parseErrors) || orgSummary.parseErrors.length) throw Error('Resolve org assessment parse errors');
  if (verification.orgId !== cfg.expectedOrgId || ['sameOrg', 'settingsUnchanged', 'experienceSettingsUnchanged', 'interactionConfigUnchanged'].some(key => verification.comparison?.[key] !== true)) throw Error('Review unexpected assessment-time state changes before migration');
  const assessment = readJson(path.join(cfg.work, 'official-full-result.json'));
  if (!Array.isArray(assessment.apexAssessmentInfos) || !Array.isArray(assessment.lwcAssessmentInfos)) throw Error('Full related assessment is required');
  if (unresolvedAssessment(assessment)) throw Error('Assessment has unresolved failures or manual intervention');
  const dependencies = review.runtimeDependencies;
  if (dependencies?.reviewed !== true || !Array.isArray(dependencies.lwcModules) || !Array.isArray(dependencies.messageChannels)) {
    throw Error('Review the runtime dependency inventory');
  }
  const modules = new Set(dependencies.lwcModules);
  const channels = new Set(dependencies.messageChannels);
  for (const entry of assessment.lwcAssessmentInfos) {
    for (const change of entry.changeInfos || []) {
      const lines = typeof change.diff === 'string' ? JSON.parse(change.diff) : change.diff;
      if (!Array.isArray(lines)) throw Error('Unsupported LWC diff structure');
      for (const line of lines) {
        const source = String(line.new || '');
        for (const match of source.matchAll(/(?:from\s*|import\s*)['"]c\/([a-zA-Z0-9_]+)['"]/g)) modules.add(match[1]);
        for (const match of source.matchAll(/['"]@salesforce\/messageChannel\/([a-zA-Z0-9_]+)['"]/g)) channels.add(match[1]);
      }
    }
  }
  if ([...modules, ...channels].some(name => typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name))) throw Error('Use component developer names in the dependency inventory');
  const customizationRequired = dependencies.customizationBundleRequired === true || [...modules].some(name => /^omniscript|^pubsub$|^flexCardMixin$/.test(name));
  if (customizationRequired && (!/^\d+\.\d+\.\d+$/.test(dependencies.bundleVersion || '') || Number(dependencies.bundleVersion.split('.')[0]) < 254)) {
    throw Error('Record a Support-compatible customization bundle version 254 or higher');
  }
  return { review, reviewSha256: sha256(fs.readFileSync(reviewFile)), lwcModules: [...modules], messageChannels: [...channels] };
}

async function verifyRuntimeDependencies(connection, dependencies) {
  for (const [type, names] of [['LightningComponentBundle', dependencies.lwcModules], ['LightningMessageChannel', dependencies.messageChannels]]) {
    if (!names.length) continue;
    let response = await connection.tooling.query('SELECT DeveloperName,NamespacePrefix FROM ' + type);
    const rows = [...response.records];
    while (!response.done) {
      response = await connection.tooling.queryMore(response.nextRecordsUrl);
      rows.push(...response.records);
    }
    const available = new Set(rows.map(row => (row.NamespacePrefix ? row.NamespacePrefix + '__' : '') + row.DeveloperName));
    for (const name of names) {
      const developerName = type === 'LightningMessageChannel' ? name.replace(/__c$/, '') : name;
      if (!available.has(developerName)) throw Error('Missing ' + type + ': ' + name);
    }
  }
}

function labelRecovery(cfg) {
  const state = readJson(path.join(cfg.root, '.migration-state', cfg.expectedOrgId.slice(0, 15) + '.json'));
  const review = readJson(path.join(cfg.work, 'label-recovery-review.json'));
  if (state.orgId !== cfg.expectedOrgId || review.orgId !== cfg.expectedOrgId || !review.reviewedBy?.trim() || /REPLACE/.test(review.reviewedBy)) throw Error('Label recovery needs matching org evidence and a reviewer');
  const validSteps = ['clone-custom-labels', 'clone-custom-label-localizations'];
  if (!Array.isArray(review.failedSteps) || !review.failedSteps.length || review.failedSteps.some(step => !validSteps.includes(step))) throw Error('Select only confirmed failed label operations');
  const evidence = path.resolve(cfg.work, review.failureEvidenceFile || '');
  contained(cfg.work, fs.realpathSync(evidence));
  if (sha256(fs.readFileSync(evidence)) !== review.failureEvidenceSha256) throw Error('Label failure evidence hash mismatch');
  // Old completed markers are supported. Preparation-only and ambiguous failures need investigation.
  const legacyCompleted = state.assistantInvoked === undefined && /^Assistant returned;/.test(state.phase || '') && Number.isFinite(Date.parse(state.finishedAt));
  if (state.assistantInvoked !== true && !legacyCompleted) throw Error('No confirmed assistant invocation; inspect the original attempt before recovery');
  if (state.project && path.resolve(state.project) !== path.resolve(cfg.migration)) throw Error('Recovery workspace does not match the recorded migration project');
  return validSteps.filter(step => review.failedSteps.includes(step));
}

module.exports = { sha256, evidenceFiles, backupFiles, successfulRetrieval, verifyBackup, unresolvedAssessment, reviewedReadiness, verifyRuntimeDependencies, labelRecovery };
