const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {root,contained}=require('./lib/config.cjs');
function bundleFiles() {
  const files=fs.readFileSync(path.join(root,'bundle-files.txt'),'utf8').trim().split(/\r?\n/);
  if(new Set(files).size!==files.length)throw Error('Duplicate allowlist entries.');
  for(const name of files) {
    const file=path.resolve(root,name);contained(root,file);contained(root,fs.realpathSync(file));
    if(!fs.statSync(file).isFile()||/^(?:work|node_modules|\.migration-state|force-app|\.sf|\.sfdx)\//.test(name)||/config\.local|\.npmrc|sfdx-project|\.cls$|-meta\.xml$|\.zip$|\.html$/.test(name))throw Error('Prohibited payload: '+name);
  }
  return files;
}
function check() {
  const files=bundleFiles();
  for(const name of files) {
    const text=fs.readFileSync(path.join(root,name),'utf8');
    if(/\b00D(?!0{12}AAA)[A-Za-z0-9]{15}\b|https:\/\/[A-Za-z0-9.-]+\.my\.salesforce\.com/.test(text))throw Error('Org-specific content: '+name);
    if(name.endsWith('.cjs'))cp.execFileSync(process.execPath,['--check',path.join(root,name)],{stdio:'pipe'});
    if(name.endsWith('.json'))JSON.parse(text);
    if(name.endsWith('.md'))for(const m of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const link=m[1].split('#')[0];if(!link||/^[a-z]+:/.test(link))continue;
      const file=path.resolve(path.dirname(path.join(root,name)),link);contained(root,file);
      if(!fs.existsSync(file))throw Error('Broken Markdown link in '+name+': '+link);
    }
  }
  console.log('Checked '+files.length+' allowlisted tooling/documentation files.');
  return files;
}
function checkManifest(files) {
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'BUNDLE-MANIFEST.json'),'utf8'));
  if(JSON.stringify(Object.keys(manifest.files).sort())!==JSON.stringify([...files].sort()))throw Error('Bundle manifest file list does not match allowlist');
  for(const name of files){const bytes=fs.readFileSync(path.join(root,name));if(manifest.files[name].bytes!==bytes.length||manifest.files[name].sha256!==crypto.createHash('sha256').update(bytes).digest('hex'))throw Error('Stale bundle manifest: '+name);}
  console.log('Verified bundle manifest sizes and SHA-256 hashes.');
}
if(require.main===module){try{const files=check();if(process.argv.includes('--manifest'))checkManifest(files);}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={bundleFiles,check};
