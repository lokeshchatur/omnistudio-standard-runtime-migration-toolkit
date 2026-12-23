// Salesforce reads only; no records, settings, or metadata are changed.
const fs = require('fs');
const path = require('path');
const {Org} = require('@salesforce/core');
const {config,checkedOrg}=require('./lib/config.cjs');
const cfg=config(),out=cfg.work,errors=[];
const write=(n,x)=>fs.writeFileSync(path.join(out,n),JSON.stringify(x,null,2)+'\n');
(async()=>{
 const {org,c}=await checkedOrg(cfg);
 async function query(q){let r=await c.query(q);let records=r.records;while(!r.done){r=await c.queryMore(r.nextRecordsUrl);records.push(...r.records);}return records;}
 const info={alias:cfg.targetOrg,orgId:org.getOrgId(),username:org.getUsername(),instanceUrl:c.instanceUrl,asOf:new Date().toISOString()};
 const reads=[
  ['settings',()=>c.metadata.read('OmniStudioSettings',['OmniStudio'])],
  ['experienceSettings',()=>c.metadata.read('ExperienceBundleSettings',['ExperienceBundle'])],
  ['organization',()=>query('SELECT Id,Name,IsSandbox,OrganizationType,NamespacePrefix FROM Organization')],
  ['publishers',()=>query('SELECT Name,NamespacePrefix,MajorVersion,MinorVersion FROM Publisher')],
  ['interactionConfig',()=>query('SELECT DeveloperName,Value FROM OmniInteractionConfig')],
  ['permissionLicenses',()=>query("SELECT Id,DeveloperName,MasterLabel,TotalLicenses,UsedLicenses FROM PermissionSetLicense WHERE DeveloperName LIKE '%Omni%'")],
 ];
 for(const [key,fn]of reads){try{info[key]=await fn();}catch(e){info[key]={error:(errors.push(e.message),e.message)};}}
 write('org-context-before.json',info);
 console.log(JSON.stringify(info,null,2));
 for(const name of ['OmniProcess','OmniProcessElement','OmniDataTransform','OmniDataTransformItem','OmniUiCard','OmniGlobalAutoNumber','OmniScriptSavedSession']){
  try{const d=await c.sobject(name).describe();write('describe-'+name+'.json',d.fields.map(f=>({name:f.name,type:f.type,referenceTo:f.referenceTo})));
   const allowed={OmniProcess:['Id','Name','Type','SubType','Language','VersionNumber','IsActive','IsIntegrationProcedure','OmniProcessType','PropertySetConfig','CustomJavaScript','ElementTypeComponentMapping','IsWebCompEnabled','IsOmniScriptEmbeddable','UniqueName','IsManagedUsingStdDesigner','Namespace'],OmniProcessElement:['Id','Name','OmniProcessId','Type','IsActive','ParentElementId','PropertySetConfig','SequenceNumber','EmbeddedOmniScriptKey'],OmniDataTransform:['Id','Name','VersionNumber','IsActive','Type','InputType','OutputType','PreprocessorClassName','IsProcessSuperBulk','IsManagedUsingStdDesigner','UniqueName','Namespace'],OmniDataTransformItem:['Id','Name','OmniDataTransformationId','FormulaExpression','InputObjectName','OutputObjectName','InputFieldName','OutputFieldName'],OmniUiCard:['Id','Name','VersionNumber','IsActive','AuthorName','PropertySetConfig','DataSourceConfig','StylingConfiguration','IsManagedUsingStdDesigner','UniqueName','Namespace'],OmniGlobalAutoNumber:['Id','Name'],OmniScriptSavedSession:['Id']};
   const cols=allowed[name].filter(n=>d.fields.some(f=>f.name===n));
   const records=await query(`SELECT ${cols.join(',')} FROM ${name}`);write('org-'+name+'.json',records);console.log(`${name}: ${records.length} records`);
  }catch(e){write('org-'+name+'.json',{error:(errors.push(e.message),e.message)});console.log(name+': '+e.message);}
 }
 const dataMappers=JSON.parse(fs.readFileSync(path.join(out,'org-OmniDataTransform.json'),'utf8'));
 write('org-dm-feature-details.json',dataMappers);
 const userId=c.getAuthInfoFields().userId;
 if(userId){try{write('org-user-permissions.json',await query(`SELECT PermissionSet.Name,PermissionSet.Label,PermissionSet.NamespacePrefix FROM PermissionSetAssignment WHERE AssigneeId='${userId}'`));}catch(e){write('org-user-permissions.json',{error:(errors.push(e.message),e.message)});}}
 if(!userId)errors.push('Authenticated user ID unavailable; permission collection incomplete.');
 write('collection-status.json',{orgId:cfg.expectedOrgId,asOf:new Date().toISOString(),complete:errors.length===0,errors});
 if(errors.length)process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
