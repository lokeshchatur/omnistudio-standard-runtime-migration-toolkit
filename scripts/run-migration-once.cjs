// Invokes Salesforce's installed assistant. Native consent prompts remain interactive.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {config,checkedOrg,requireApply,readJson,save,pluginRoot,contained}=require('./lib/config.cjs');
async function main() {
  const cfg=config();requireApply(cfg);
  const {org,c}=await checkedOrg(cfg),plugin=pluginRoot();
  const before=readJson(path.join(cfg.work,'preflight.json'));
  if(before.orgId!==cfg.expectedOrgId)throw Error('Preflight belongs to a different org.');
  const s=await c.metadata.read('OmniStudioSettings',['OmniStudio']);
  const value=x=>(Array.isArray(x)?x[0]:x);
  for(const key of ['enableOmniStudioMetadata','enableStandardOmniStudioRuntime']) {
    if(String(value(s)[key])!==String(value(before.settings)[key]))throw Error('Baseline setting changed: '+key+'; review and refresh the assessment.');
  }
  if(![true,'true'].includes(value(s).enableOmniStudioMetadata))throw Error('This runbook expects standard data model with Metadata API already enabled. Follow Salesforce preparation guidance for other starting states.');
  const hashes=readJson(path.join(cfg.work,'backup-sha256.json'));
  if(hashes.orgId!==cfg.expectedOrgId)throw Error('Backup belongs to a different org.');
  for(const entry of hashes.files){const file=path.resolve(cfg.backup,entry.file);contained(cfg.backup,file);if(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==entry.sha256)throw Error('Backup changed: '+entry.file);}
  if(fs.existsSync(cfg.migration))throw Error('Migration working copy already exists.');
  const stateDir=path.join(cfg.root,'.migration-state');fs.mkdirSync(stateDir,{recursive:true});
  const marker=path.join(stateDir,cfg.expectedOrgId.slice(0,15)+'.json');
  const state={orgId:cfg.expectedOrgId,target:cfg.targetOrg,startedAt:new Date().toISOString(),phase:'Starting assistant; do not rerun',toolVersion:'2.0.0-rc.71',project:cfg.migration};
  fs.writeFileSync(marker,JSON.stringify(state,null,2)+'\n',{flag:'wx'});
  try {
    fs.mkdirSync(cfg.migration,{recursive:true});
    fs.cpSync(path.join(cfg.backup,'force-app'),path.join(cfg.migration,'force-app'),{recursive:true});
    fs.copyFileSync(path.join(cfg.backup,'sfdx-project.json'),path.join(cfg.migration,'sfdx-project.json'));
    const execution=path.join(cfg.work,'execution');fs.mkdirSync(execution,{recursive:true});process.chdir(execution);
    console.log('Select existing project: '+cfg.migration+'\nAnswer n to automatic deployment. Review every consent prompt.');
    const result=await require(path.join(plugin,'lib/commands/omnistudio/migration/migrate')).default.run(['-u',cfg.targetOrg,'-a','--relatedobjects','apex,lwc,flexipage,expsites'],plugin);
    save(path.join(cfg.work,'migration-command-result.json'),result??null);
    save(marker,{...state,phase:'Assistant returned; inspect native report, deployment and functional outcomes separately',finishedAt:new Date().toISOString()});
  } catch(e) {save(marker,{...state,phase:'Failed or interrupted; do not rerun automatically',error:e.message,finishedAt:new Date().toISOString()});throw e;}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
