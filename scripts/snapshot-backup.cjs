// Hash and archive an already-retrieved baseline. No Salesforce calls.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const JSZip = require('jszip');
const { config, save } = require('./lib/config.cjs');
async function main() {
  const cfg = config(), zipFile = path.join(cfg.work, 'backup-before-migration.zip');
  const inventoryFile = path.join(cfg.work, 'backup-sha256.json');
  if (fs.existsSync(zipFile) || fs.existsSync(inventoryFile)) throw Error('Baseline already exists; refusing overwrite.');
  if (!fs.existsSync(path.join(cfg.backup, 'sfdx-project.json'))) throw Error('Retrieve backup-project first.');
  const names = require('./lib/safety.cjs').successfulRetrieval(cfg);
  const zip = new JSZip(), inventory = [];
  for (const name of names) {
    const file = path.join(cfg.backup, name);

    if (name.split('/').some(n=>['node_modules','.sf','.sfdx','.git'].includes(n)) || name === '.npmrc') continue;
    const data = fs.readFileSync(file);
    zip.file(name,data);inventory.push({ file:name, bytes:data.length, sha256:crypto.createHash('sha256').update(data).digest('hex') });
  }
  const bytes = await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
  fs.writeFileSync(zipFile,bytes,{flag:'wx'});
  save(inventoryFile,{orgId:cfg.expectedOrgId,createdAt:new Date().toISOString(),files:inventory,zipSha256:crypto.createHash('sha256').update(bytes).digest('hex')});
  console.log('Saved immutable baseline archive and hashes: '+inventory.length+' files.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
