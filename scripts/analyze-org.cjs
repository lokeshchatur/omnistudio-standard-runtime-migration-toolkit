const fs=require('fs'),path=require('path');
const {config}=require('./lib/config.cjs');
const cfg=config(),out=cfg.work,read=n=>{const x=JSON.parse(fs.readFileSync(path.join(out,n),'utf8'));if(!Array.isArray(x))throw Error(n+' is unavailable; resolve collection errors before analysis.');return x;};
const write=(n,x)=>fs.writeFileSync(path.join(out,n),JSON.stringify(x,null,2)+'\n');
const parseErrors=[];
const parse=s=>{if(!s)return null;try{return JSON.parse(s);}catch(error){parseErrors.push(error.message);return null;}};
function walk(x,p,fn){if(Array.isArray(x))x.forEach((v,i)=>walk(v,`${p}[${i}]`,fn));else if(x&&typeof x==='object')for(const[k,v]of Object.entries(x)){fn(k,v,p+'.'+k);walk(v,p+'.'+k,fn);}}
const ps=read('org-OmniProcess.json'),es=read('org-OmniProcessElement.json'),ds=read('org-OmniDataTransform.json'),cs=read('org-OmniUiCard.json'),items=read('org-OmniDataTransformItem.json');
const elements=new Map;for(const e of es){if(!elements.has(e.OmniProcessId))elements.set(e.OmniProcessId,[]);elements.get(e.OmniProcessId).push(e);}
const referenceKeys=/^(bundle|bundleName|dataRaptorBundleName|dataRaptorName|integrationProcedureKey|integrationProcedure|remoteClass|remoteMethod|lwcName|componentName|customLightningWebComponent|cardName|childCardName|flexCardName|sOmniScriptType|sOmniScriptSubType|sOmniScriptLanguage)$/i;
const signals=[],rows=[];
function signal(row,code,detail,element=''){const s={kind:row.kind,name:row.name,version:row.version,active:row.active,code,element,detail,id:row.id};signals.push(s);row.signalCodes.push(code);}
function props(row,obj,element=''){walk(obj,element,(k,v,p)=>{
 if(referenceKeys.test(k)&&typeof v==='string'&&v)row.references.push({key:k,value:v,element});
 if(typeof v==='string'&&v&&/omnistudio__|omnistudio\.|vlocity_(?:cmt|ps|ins)[._/:]/.test(v))signal(row,'PACKAGE_REFERENCE',p+' = '+v.slice(0,250),element);
 if(/^(track.*|timeTracking|enableTracking)$/i.test(k)&&v===true)signal(row,'TRACKING_REVIEW',p+' = true',element);
 if(/^(lwcComponentOverride|saveForLaterLwcComponent|saveForLaterLwc|customLwcComponent|customJavaScript)$/i.test(k)&&v&&v!=='{}')signal(row,'CUSTOMIZATION',p+' = '+JSON.stringify(v).slice(0,200),element);
 if(/^(lightning|lightningRtl)$/.test(k)&&p.includes('stylesheet')&&v)signal(row,'CUSTOM_STYLES',String(v),element);
 if(k==='allowSaveForLater'&&v===true)row.saveForLater=true;
 if(k==='type'&&/^(Vlocity|Vlocity Action|VlocityAction|SDK)$/i.test(v))signal(row,'UNSUPPORTED_FEATURE_REVIEW',p+' = '+v,element);
 });}
for(const r of ps){const row={kind:r.IsIntegrationProcedure?'Integration Procedure':'OmniScript',id:r.Id,name:r.Name,type:r.Type,subtype:r.SubType,language:r.Language,version:r.VersionNumber,active:r.IsActive,standardDesigner:r.IsManagedUsingStdDesigner,elementCount:0,elementTypes:{},references:[],signalCodes:[],saveForLater:false};
 props(row,parse(r.PropertySetConfig),'ScriptConfig');
 if(r.CustomJavaScript&&!['{}',''].includes(r.CustomJavaScript))signal(row,'CUSTOM_JAVASCRIPT',r.CustomJavaScript.slice(0,250));
 for(const e of elements.get(r.Id)||[]){row.elementCount++;row.elementTypes[e.Type]=(row.elementTypes[e.Type]||0)+1;props(row,parse(e.PropertySetConfig),e.Name);
  if(e.Type==='Custom Lightning Web Component')signal(row,'CUSTOM_LWC',JSON.stringify(parse(e.PropertySetConfig)?.lwcName||''),e.Name);
  if(e.Type==='Remote Action')signal(row,'REMOTE_ACTION',JSON.stringify({class:parse(e.PropertySetConfig)?.remoteClass,method:parse(e.PropertySetConfig)?.remoteMethod}),e.Name);
  if(e.Type==='OmniScript')signal(row,'EMBEDDED_OMNISCRIPT',e.EmbeddedOmniScriptKey||JSON.stringify(parse(e.PropertySetConfig)).slice(0,200),e.Name);
  if(/Integration Procedure Batch|Intelligence|OmniForm|Calculation|Matrix/.test(e.Type))signal(row,'UNSUPPORTED_FEATURE_REVIEW',e.Type,e.Name);
  if(row.kind==='Integration Procedure'&&/^(Request|Response)$/i.test(e.Name))signal(row,'RESERVED_IP_ELEMENT',e.Name,e.Name);
 }
 if(r.IsWebCompEnabled===false&&!r.IsIntegrationProcedure)signal(row,'NON_LWC_REVIEW','IsWebCompEnabled=false; verify unused/test script or convert to LWC before a future migration.');
 if(!Object.hasOwn(r,'IsWebCompEnabled')&&!r.IsIntegrationProcedure)signal(row,'LWC_STATUS_UNKNOWN','IsWebCompEnabled was unavailable; review field access and compatibility.');
 rows.push(row);
}
for(const r of ds){const row={kind:'Data Mapper',id:r.Id,name:r.Name,version:r.VersionNumber,active:r.IsActive,type:r.Type,inputType:r.InputType,outputType:r.OutputType,standardDesigner:r.IsManagedUsingStdDesigner,references:[],signalCodes:[]};
 for(const i of items.filter(i=>i.OmniDataTransformationId===r.Id))if(i.FormulaExpression)signal(row,'FORMULA_REVIEW',i.FormulaExpression);
 rows.push(row);}
for(const r of cs){const row={kind:'FlexCard',id:r.Id,name:r.Name,version:r.VersionNumber,active:r.IsActive,author:r.AuthorName,standardDesigner:r.IsManagedUsingStdDesigner,references:[],signalCodes:[],datasourceTypes:[],actions:[]};
 for(const key of ['PropertySetConfig','DataSourceConfig']){const p=parse(r[key]);props(row,p,key);walk(p,key,(k,v,p)=>{if(k==='dataSource'&&v?.type)row.datasourceTypes.push(v.type);if(/^(actionType|type)$/.test(k)&&typeof v==='string'&&/^(OmniScript|Omniscript|Event|Navigate|Custom|Update|DataRaptor|IntegrationProcedure|Flyout|Vlocity|VlocityAction)$/i.test(v))row.actions.push(v);});}
 row.datasourceTypes=[...new Set(row.datasourceTypes)];row.actions=[...new Set(row.actions)];rows.push(row);
}
const dmFeatures=read('org-dm-feature-details.json');for(const r of dmFeatures){const row=rows.find(x=>x.id===r.Id);if(r.PreprocessorClassName||r.InputType==='SObject'||r.IsProcessSuperBulk)signal(row,'UNSUPPORTED_DM_FEATURE',JSON.stringify(r));}
for(const row of rows){row.references=[...new Map(row.references.map(r=>[JSON.stringify(r),r])).values()];row.signalCodes=[...new Set(row.signalCodes)];
 row.assessment=row.signalCodes.some(c=>['PACKAGE_REFERENCE','UNSUPPORTED_DM_FEATURE','UNSUPPORTED_FEATURE_REVIEW','NON_LWC_REVIEW','LWC_STATUS_UNKNOWN'].includes(c))?'Needs technical review':row.signalCodes.some(c=>['REMOTE_ACTION','CUSTOM_LWC','CUSTOMIZATION','EMBEDDED_OMNISCRIPT'].includes(c))?'Candidate with dependency changes/review':'Candidate; functional validation required';
 if(!row.active)row.assessment='Inactive/history: '+row.assessment;
}
const remoteRefs=rows.filter(x=>x.kind==='OmniScript'||x.kind==='Integration Procedure').flatMap(r=>r.references.filter(x=>x.key==='remoteClass').map(x=>({component:r.name,version:r.version,active:r.active,...x})));
const missingDm=rows.flatMap(r=>r.references.filter(x=>['bundle','bundleName','dataRaptorBundleName','dataRaptorName'].includes(x.key)&&!ds.some(d=>d.Name===x.value)).map(x=>({kind:r.kind,name:r.name,version:r.version,active:r.active,reference:x.value,element:x.element})));
for(const miss of missingDm){const row=rows.find(r=>r.name===miss.name&&r.version===miss.version&&r.kind===miss.kind);if(!row.signalCodes.includes('UNRESOLVED_DM_REFERENCE'))signal(row,'UNRESOLVED_DM_REFERENCE',miss.reference,miss.element);row.assessment=(row.active?'':'Inactive/history: ')+'Needs dependency verification';}
const group=(rs,key)=>rs.reduce((a,r)=>{const k=typeof key==='function'?key(r):r[key];a[k]=(a[k]||0)+1;return a;},{});
const families=[...new Map(rows.map(r=>[[r.kind,r.type,r.subtype,r.language,r.kind==='OmniScript'||r.kind==='Integration Procedure'?'':r.name,r.author].join('|'),r])).values()];
const summary={org:cfg.targetOrg,parseErrors,asOf:new Date().toISOString(),counts:group(rows,'kind'),activeCounts:group(rows.filter(r=>r.active),'kind'),familyCounts:group(families,'kind'),signalCounts:group(signals,'code'),activeSignalCounts:group(signals.filter(r=>r.active),'code'),activeScripts:rows.filter(r=>r.active&&r.kind==='OmniScript').map(r=>({name:r.name,type:r.type,subtype:r.subtype,version:r.version,elements:r.elementCount,assessment:r.assessment,signals:r.signalCodes})),remoteClasses:[...new Set(remoteRefs.map(r=>r.value))],missingDm,saveForLaterScripts:rows.filter(r=>r.kind==='OmniScript'&&r.active&&r.saveForLater).map(r=>r.name),dmTypes:group(ds,'Type'),dmInputTypes:group(ds,'InputType'),activeCardDatasourceTypes:group(rows.filter(r=>r.kind==='FlexCard'&&r.active),r=>r.datasourceTypes.join(',')),activeCardActions:group(rows.filter(r=>r.kind==='FlexCard'&&r.active),r=>r.actions.join(',')),coreAssistantCoverage:'Supplemental static assessment, not a runtime test. Check the official report for coverage; the assistant can skip core definitions when standard data model and Metadata API are already enabled.'};
write('org-component-inventory.json',rows);write('org-review-signals.json',signals);write('org-summary.json',summary);write('org-remote-action-references.json',remoteRefs);
function csv(name,rs){if(!rs.length)return;const keys=[...new Set(rs.flatMap(r=>Object.keys(r)))];const q=v=>'"'+String(v&&typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';fs.writeFileSync(path.join(out,name),'\uFEFF'+[keys.map(q).join(','),...rs.map(r=>keys.map(k=>q(r[k])).join(','))].join('\r\n'));}
csv('org-component-inventory.csv',rows);csv('org-review-signals.csv',signals);
console.log(JSON.stringify({counts:summary.counts,activeCounts:summary.activeCounts,familyCounts:summary.familyCounts,activeUnresolvedDM:[...new Set(missingDm.filter(x=>x.active).map(x=>x.name+' -> '+x.reference))]},null,2));

if(parseErrors.length)process.exitCode=1;
