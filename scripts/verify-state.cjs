const path=require('node:path');
const {config,checkedOrg,readJson,save}=require('./lib/config.cjs');
(async()=>{
  const cfg=config(),{c}=await checkedOrg(cfg),before=readJson(path.join(cfg.work,'preflight.json'));
  const after={orgId:cfg.expectedOrgId,asOf:new Date().toISOString(),settings:await c.metadata.read('OmniStudioSettings',['OmniStudio']),experienceSettings:await c.metadata.read('ExperienceBundleSettings',['ExperienceBundle'])};
  const normalize=x=>{const v=Array.isArray(x)?x[0]:x;return Object.fromEntries(Object.entries(v||{}).filter(([k])=>!['attributes','$'].includes(k)).sort(([a],[b])=>a.localeCompare(b)));};
  after.comparison={sameOrg:before.orgId===after.orgId,settingsUnchanged:JSON.stringify(normalize(before.settings))===JSON.stringify(normalize(after.settings)),experienceSettingsUnchanged:JSON.stringify(normalize(before.experienceSettings))===JSON.stringify(normalize(after.experienceSettings))};
  save(path.join(cfg.work,'verification.json'),after);console.log(JSON.stringify(after,null,2));
  if(process.argv.includes('--expect-unchanged')&&Object.values(after.comparison).some(v=>!v))process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
