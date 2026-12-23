// Read-only preflight, pinned to the configured sandbox.
const fs=require('fs'),path=require('path');
const {Org}=require('@salesforce/core');
const {config,checkedOrg}=require('./lib/config.cjs');
const cfg=config(), OUT=cfg.work, TARGET=cfg.targetOrg, EXPECTED_ID=cfg.expectedOrgId;
const save=(name,data)=>fs.writeFileSync(path.join(OUT,name),JSON.stringify(data,null,2)+'\n');
(async()=>{
 const {org,c}=await checkedOrg(cfg);
 const organizations=(await c.query('SELECT Id,Name,IsSandbox,OrganizationType FROM Organization')).records;
 if(organizations.length!==1||organizations[0].Id!==EXPECTED_ID||!organizations[0].IsSandbox)throw new Error('Target sandbox identity validation failed.');
 const result={target:TARGET,orgId:organizations[0].Id,username:org.getUsername(),instanceUrl:c.instanceUrl,asOf:new Date().toISOString(),organization:organizations[0]};
 const reads=[
  ['settings',()=>c.metadata.read('OmniStudioSettings',['OmniStudio'])],
  ['experienceSettings',()=>c.metadata.read('ExperienceBundleSettings',['ExperienceBundle'])],
  ['packages',()=>c.query("SELECT Name,NamespacePrefix,MajorVersion,MinorVersion FROM Publisher WHERE NamespacePrefix IN ('omnistudio','vlocity_cmt','vlocity_ins','vlocity_ps')")],
  ['interactionConfig',()=>c.query('SELECT Id,DeveloperName,Value FROM OmniInteractionConfig')],
  ['processes',()=>c.query('SELECT Id,Name,Type,SubType,Language,VersionNumber,IsActive,IsIntegrationProcedure,UniqueName,IsManagedUsingStdDesigner FROM OmniProcess')],
  ['cards',()=>c.query('SELECT Id,Name,VersionNumber,IsActive,UniqueName,IsManagedUsingStdDesigner FROM OmniUiCard')],
  ['dataMappers',()=>c.query('SELECT Id,Name,VersionNumber,IsActive,Type,InputType,UniqueName,PreprocessorClassName,IsManagedUsingStdDesigner FROM OmniDataTransform')],
  ['baseLwcs',()=>c.tooling.query("SELECT Id,DeveloperName,NamespacePrefix FROM LightningComponentBundle WHERE NamespacePrefix=null AND DeveloperName IN ('omniscriptBaseMixin','omniscriptHeader','flexCardMixin','input','clmSelectableItems','clmOsDocxGenerateDocument')")],
  ['apexInterfaces',()=>c.tooling.query("SELECT Id,Name,Body FROM ApexClass WHERE NamespacePrefix=null")],
  ['userPermissions',()=>c.query(`SELECT PermissionSet.Name,PermissionSet.Label,PermissionSet.NamespacePrefix FROM PermissionSetAssignment WHERE AssigneeId='${c.getAuthInfoFields().userId}'`)],
  ['permissionLicenses',()=>c.query("SELECT DeveloperName,MasterLabel,TotalLicenses,UsedLicenses FROM PermissionSetLicense WHERE DeveloperName LIKE '%Omni%'")],
  ['savedSessionCount',()=>c.query('SELECT count() FROM OmniScriptSavedSession')],
 ];
 for(const [name,run]of reads){try{let r=await run();if(r?.records){let records=r.records;while(!r.done){r=name==='apexInterfaces'||name==='baseLwcs'?await c.tooling.queryMore(r.nextRecordsUrl):await c.queryMore(r.nextRecordsUrl);records.push(...r.records);}result[name]=name==='savedSessionCount'?r.totalSize:records;}else result[name]=r;if(name==='apexInterfaces'){save('all-apex-before.json',result[name]);result[name]=result[name].filter(r=>/omnistudio\.|VlocityOpenInterface/.test(r.Body)).map(({Id,Name,Body})=>({Id,Name,interfaces:[...new Set([...Body.matchAll(/omnistudio\.[A-Za-z0-9_]+/g)].map(m=>m[0]))],callable:/implements\s+(?:System\.)?Callable/i.test(Body)}));}}catch(e){result[name]={error:e.message};}}
 result.collection={complete:!Object.values(result).some(value=>value?.error),errors:Object.entries(result).filter(([,value])=>value?.error).map(([name,value])=>({name,error:value.error}))};
 save('preflight.json',result);
 if(!result.collection.complete)process.exitCode=1;
 const list=x=>Array.isArray(x)?x:[];
 console.log(JSON.stringify({target:TARGET,orgId:result.orgId,instanceUrl:result.instanceUrl,sandbox:true,settings:result.settings,packages:result.packages,processes:result.processes?.error?null:list(result.processes).length,activeScripts:result.processes?.error?null:list(result.processes).filter(r=>r.IsActive&&!r.IsIntegrationProcedure).length,cards:result.cards?.error?null:list(result.cards).length,activeCards:result.cards?.error?null:list(result.cards).filter(r=>r.IsActive).length,dataMappers:result.dataMappers?.error?null:list(result.dataMappers).length,baseLwcs:result.baseLwcs,apexInterfaces:result.apexInterfaces,enableParentCompile:list(result.interactionConfig).find(r=>r.DeveloperName==='EnableParentCompile')||'Absent',savedSessionCount:result.savedSessionCount,errors:Object.entries(result).filter(([k,v])=>v?.error).map(([name,v])=>({name,error:v.error}))},null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
