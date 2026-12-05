const fs=require('node:fs'),path=require('node:path');
const {config,checkedOrg,requireApply,save}=require('./lib/config.cjs');
(async()=>{
  const cfg=config();requireApply(cfg);const {c}=await checkedOrg(cfg);
  const file=path.join(cfg.work,'language-settings-before.json');
  if(fs.existsSync(file))throw Error('Language settings baseline already exists; inspect the previous attempt before continuing manually.');
  const before=await c.metadata.read('LanguageSettings',['Language']);save(file,before);
  const settings=Array.isArray(before)?before[0]:before;
  let result=null;
  if(![true,'true'].includes(settings.enableTranslationWorkbench)) {
    result=await c.metadata.update('LanguageSettings',[{fullName:'Language',enableTranslationWorkbench:true}]);
    if([result].flat().some(r=>!r.success))throw Error('Language settings update failed: '+JSON.stringify(result));
  }
  const after=await c.metadata.read('LanguageSettings',['Language']);
  const tooling=await c.tooling.describeGlobal();
  save(path.join(cfg.work,'language-prerequisite-result.json'),{result,after,externalStringLocalizationAvailable:tooling.sobjects.some(x=>x.name==='ExternalStringLocalization')});
  console.log('Translation Workbench checked. Configure languages and translators in Setup.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
