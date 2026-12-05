// Invoke only Salesforce Migration Assistant's assessment command.
// Does not install/link a plugin or change the project's existing dependencies.
const fs=require('fs'),path=require('path');
const {config,checkedOrg,pluginRoot}=require('./lib/config.cjs');
const cfg=config(),ROOT=cfg.work,plugin=pluginRoot();
const load=p=>require(path.join(plugin,'lib',p));
const {Org}=require('@salesforce/core');
// Refuse all metadata write methods, including temporary setting changes.
const originalConnection=Org.prototype.getConnection;
Org.prototype.getConnection=function(...args){const c=originalConnection.apply(this,args);if(String(c.getAuthInfoFields().orgId).slice(0,15)!==cfg.expectedOrgId.slice(0,15))throw new Error('Unexpected target org');for(const method of ['create','update','upsert','delete','deploy','rename'])if(c.metadata[method])c.metadata[method]=()=>{throw new Error('Read-only assessment blocked metadata write: '+method);};return c;};
const runDir=path.join(ROOT,'official');fs.mkdirSync(runDir,{recursive:true});process.chdir(runDir);
(async()=>{
 await checkedOrg(cfg);
 const result=await load('commands/omnistudio/migration/assess').default.run(['-u',cfg.targetOrg,'-a'],plugin);
 if(!result)throw new Error('Assistant returned no assessment result.');
 fs.writeFileSync(path.join(ROOT,'official-core-result.json'),JSON.stringify(result,null,2));
 console.log('Official core assessment saved.');
 if(process.argv.includes('--related')){
  const project=path.join(ROOT,'backup-project');const org=await Org.create({aliasOrUsername:cfg.targetOrg});
  const {Messages}=require('@salesforce/core');Messages.importMessagesDirectory(path.join(plugin,'lib'));
  const messages=Messages.loadMessages('@salesforce/plugin-omnistudio-migration-tool','assess');
  const migrateMessages=Messages.loadMessages('@salesforce/plugin-omnistudio-migration-tool','migrate');
  // Assess already retrieved metadata directly: avoids the tool's site-settings prerequisite,
  // which can temporarily update ExperienceBundleSettings even in assessment mode.
  result.apexAssessmentInfos=new (load('migration/related/ApexMigration').ApexMigration)(project,'omnistudio',org).assess();
  result.lwcAssessmentInfos=new (load('migration/related/LwcMigration').LwcMigration)(project,'omnistudio',org).assessment();
  result.flexipageAssessmentInfos=new (load('migration/related/FlexipageMigration').FlexipageMigration)(project,'omnistudio',org,messages).assess();
  result.experienceSiteAssessmentInfos=new (load('migration/related/ExperienceSiteMigration').ExperienceSiteMigration)(project,'omnistudio',org,migrateMessages).assess();
  fs.writeFileSync(path.join(ROOT,'official-full-result.json'),JSON.stringify(result,null,2));
  const {OrgUtils}=load('utils/orgUtils');const details=await OrgUtils.getOrgDetails(org.getConnection());
  const {AssessmentReporter}=load('utils/resultsbuilder/assessmentReporter');
  await AssessmentReporter.generate(result,org.getConnection().instanceUrl,details,'',['apex','lwc','flexipage','expsites'],messages,[]);
  console.log('Official related-object assessment and combined reports saved.');
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
