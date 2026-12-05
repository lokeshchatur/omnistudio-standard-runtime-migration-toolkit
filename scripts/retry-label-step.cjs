// Recover just the failed Connect API label steps, never the whole migration.
const fs=require('node:fs'),path=require('node:path');
const {config,checkedOrg,requireApply,save}=require('./lib/config.cjs');
(async()=>{
  const cfg=config();requireApply(cfg);const {c}=await checkedOrg(cfg);
  const settings=await c.metadata.read('LanguageSettings',['Language']);
  if(![true,'true'].includes((Array.isArray(settings)?settings[0]:settings).enableTranslationWorkbench))throw Error('Enable Translation Workbench first.');
  if(!fs.existsSync(path.join(cfg.root,'.migration-state',cfg.expectedOrgId.slice(0,15)+'.json')))throw Error('No recorded migration attempt; label recovery is not the initial migration.');
  const result={orgId:cfg.expectedOrgId,attemptedAt:new Date().toISOString()};
  const file=path.join(cfg.work,'label-step-retry-result.json');
  fs.writeFileSync(file,JSON.stringify(result,null,2),{flag:'wx'});
  for(const step of ['clone-custom-labels','clone-custom-label-localizations']) {
    result.inProgress=step;save(file,result);
    result[step]=await c.request({method:'POST',url:'/services/data/v'+cfg.apiVersion+'/connect/omni-runtime/omniscript/'+step,headers:{'Content-Type':'application/json'},body:JSON.stringify({namespace:cfg.namespace})});
    delete result.inProgress;save(file,result);
    const values=result[step].results;
    const list=Array.isArray(values)?values:Object.values(values||{});
    if(!values||list.some(x=>/fail|error/i.test(String(x.status))||x.errors?.length))throw Error('Inspect '+step+' saved results; request may have partially succeeded.');
    console.log(step+': '+list.length+' response entries (not a count of translations created).');
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
