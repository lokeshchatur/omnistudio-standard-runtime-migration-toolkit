// Only assemble the Apex/LWC assessment proposals. Pages require separate manual review.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {config,readJson,save,contained}=require('./lib/config.cjs');
const {applyDiff}=require('./lib/diffs.cjs');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
try {
  const cfg=config(),a=readJson(path.join(cfg.work,'official-full-result.json'));
  if(fs.existsSync(cfg.validation))throw Error('Validation project already exists; refusing overwrite.');
  if(!Array.isArray(a.apexAssessmentInfos)||!Array.isArray(a.lwcAssessmentInfos))throw Error('Run full related assessment first.');
  const changes=[],apex=[],lwc=[];
  // Validate every status before writing the new project.
  for(const entry of [...a.apexAssessmentInfos,...a.lwcAssessmentInfos]) {
    // The pinned assistant emits no status field for LWC proposals.
    if((a.apexAssessmentInfos.includes(entry)&&entry.status!=='Ready for migration')||(entry.status&&entry.status!=='Ready for migration')||entry.errors?.length||entry.warnings?.length)throw Error('Manual review required: '+entry.name);
    if(!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(entry.name))throw Error('Invalid component name');
  }
  fs.mkdirSync(cfg.validation,{recursive:true});
  fs.copyFileSync(path.join(cfg.backup,'sfdx-project.json'),path.join(cfg.validation,'sfdx-project.json'));
  function update(file,diff) {const r=applyDiff(cfg.backup,cfg.validation,file,diff);changes.push({file:r.relative.replaceAll('\\','/'),beforeSha256:hash(r.before),afterSha256:hash(r.after)});}
  for(const entry of a.apexAssessmentInfos) {
    const file=path.join(cfg.backup,'force-app/main/default/classes',entry.name+'.cls');update(file,entry.diff);
    fs.copyFileSync(file+'-meta.xml',path.join(cfg.validation,'force-app/main/default/classes',entry.name+'.cls-meta.xml'));apex.push(entry.name);
  }
  for(const entry of a.lwcAssessmentInfos) {
    const dir=path.join(cfg.backup,'force-app/main/default/lwc',entry.name);
    contained(cfg.backup,fs.realpathSync(dir));
    fs.cpSync(dir,path.join(cfg.validation,'force-app/main/default/lwc',entry.name),{recursive:true});
    for(const c of entry.changeInfos||[])update(path.resolve(c.path),c.diff);lwc.push(entry.name);
  }
  const types=[['ApexClass',apex],['LightningComponentBundle',lwc]].filter(([,names])=>names.length);
  if(!types.length)throw Error('No Apex/LWC proposals; no deployment needed for this scope.');
  fs.writeFileSync(path.join(cfg.validation,'package.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<Package xmlns="http://soap.sforce.com/2006/04/metadata">\n'+types.map(([type,names])=>'  <types>\n'+names.map(n=>'    <members>'+xml(n)+'</members>\n').join('')+'    <name>'+type+'</name>\n  </types>\n').join('')+'  <version>'+cfg.apiVersion+'</version>\n</Package>\n');
  save(path.join(cfg.work,'proposed-file-changes.json'),{orgId:cfg.expectedOrgId,apex,lwc,files:changes,orgDeploymentPerformed:false});
  console.log('Prepared '+apex.length+' Apex classes and '+lwc.length+' LWC bundles; no deployment performed.');
} catch(e){console.error(e.message);process.exitCode=1;}
