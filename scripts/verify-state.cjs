const path=require('node:path');
const {config,checkedOrg,readJson,save}=require('./lib/config.cjs');
(async()=>{
  const cfg=config(),{c}=await checkedOrg(cfg),before=readJson(path.join(cfg.work,'preflight.json'));
  let interaction=await c.query('SELECT DeveloperName,Value FROM OmniInteractionConfig');
  const records=[...interaction.records];
  while(!interaction.done){interaction=await c.queryMore(interaction.nextRecordsUrl);records.push(...interaction.records);}
  const after={orgId:cfg.expectedOrgId,asOf:new Date().toISOString(),settings:await c.metadata.read('OmniStudioSettings',['OmniStudio']),experienceSettings:await c.metadata.read('ExperienceBundleSettings',['ExperienceBundle']),interactionConfig:records};
  const normalize=x=>{const v=Array.isArray(x)?x[0]:x;return Object.fromEntries(Object.entries(v||{}).filter(([k])=>!['attributes','$'].includes(k)).sort(([a],[b])=>a.localeCompare(b)));};
  const configs=rows=>Array.isArray(rows)?rows.map(({DeveloperName,Value})=>({DeveloperName,Value})).sort((a,b)=>a.DeveloperName.localeCompare(b.DeveloperName)):null;
  after.comparison={sameOrg:before.orgId===after.orgId,settingsUnchanged:JSON.stringify(normalize(before.settings))===JSON.stringify(normalize(after.settings)),experienceSettingsUnchanged:JSON.stringify(normalize(before.experienceSettings))===JSON.stringify(normalize(after.experienceSettings)),interactionConfigUnchanged:Array.isArray(before.interactionConfig)&&JSON.stringify(configs(before.interactionConfig))===JSON.stringify(configs(after.interactionConfig))};
  save(path.join(cfg.work,'verification.json'),after);console.log(JSON.stringify(after,null,2));
  if(process.argv.includes('--expect-unchanged')&&Object.values(after.comparison).some(v=>!v))process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
