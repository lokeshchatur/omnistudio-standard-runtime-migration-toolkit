const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
function config() {
  const file = process.env.OMNI_MIGRATION_CONFIG
    ? path.resolve(process.env.OMNI_MIGRATION_CONFIG) : path.join(root, 'config.local.json');
  if (!fs.existsSync(file)) throw Error('Copy config.example.json to config.local.json and configure the sandbox.');
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!cfg.targetOrg || cfg.targetOrg === 'YOUR_SANDBOX_ALIAS' || !/^00D[a-zA-Z0-9]{15}$/.test(cfg.expectedOrgId || '')) {
    throw Error('Configure targetOrg and the full 18-character expectedOrgId.');
  }
  if (cfg.namespace !== 'omnistudio') throw Error('This toolkit targets the Foundation / standard-data-model path (omnistudio namespace).');
  if (!/^\d+\.0$/.test(cfg.apiVersion)) throw Error('Invalid apiVersion.');
  const work = path.resolve(path.dirname(file), cfg.workDir || './work');
  if (work === root || root.startsWith(work + path.sep)) throw Error('workDir must not contain the toolkit root.');
  fs.mkdirSync(work, { recursive: true });
  return { ...cfg, root, work, backup: path.join(work, 'backup-project'), validation: path.join(work, 'validation-project'), migration: path.join(work, 'migration-project') };
}
function readJson(file) {
  const b = fs.readFileSync(file);
  return JSON.parse(b.toString(b[0] === 255 && b[1] === 254 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, ''));
}
function save(file, value) { fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n'); }
function contained(base, candidate) {
  const relative = path.relative(base, candidate);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw Error('Path escapes expected directory: ' + candidate);
  return relative;
}
async function checkedOrg(cfg) {
  const { Org } = require('@salesforce/core');
  const org = await Org.create({ aliasOrUsername: cfg.targetOrg });
  const c = org.getConnection(cfg.apiVersion);
  const rows = (await c.query('SELECT Id,Name,IsSandbox,OrganizationType FROM Organization')).records;
  if (rows.length !== 1 || rows[0].Id !== cfg.expectedOrgId || rows[0].IsSandbox !== true) throw Error('Target must match expectedOrgId and be a sandbox.');
  return { org, c, organization: rows[0] };
}
function requireApply(cfg, args = process.argv.slice(2)) {
  if (!args.includes('--apply') || !args.includes('--confirm-org') || args[args.indexOf('--confirm-org') + 1] !== cfg.expectedOrgId) {
    throw Error('Org writes require --apply --confirm-org <expectedOrgId>. Review the runbook first.');
  }
}
function pluginRoot() {
  const dir = path.dirname(require.resolve('@salesforce/plugin-omnistudio-migration-tool/package.json'));
  if (readJson(path.join(dir, 'package.json')).version !== '2.0.0-rc.71') throw Error('Internal adapters require Migration Assistant 2.0.0-rc.71.');
  return dir;
}
module.exports = { root, config, readJson, save, contained, checkedOrg, requireApply, pluginRoot };
