// Read-only source assessment. Writes reports only within this directory.
const fs = require('fs');
const path = require('path');
const { DOMParser } = require('@xmldom/xmldom');
const {config}=require('./lib/config.cjs');
const cfg=config(),root=cfg.backup;
const base = path.join(root, 'force-app/main/default');
const out = cfg.work;
const rel = p => path.relative(root, p).replaceAll('\\', '/');
const files = p => fs.existsSync(p) ? fs.readdirSync(p, {withFileTypes:true}).flatMap(e => e.isDirectory() ? files(path.join(p,e.name)) : [path.join(p,e.name)]) : [];
const doc = p => new DOMParser().parseFromString(fs.readFileSync(p,'utf8'), 'text/xml').documentElement;
const children = (e, n) => Array.from(e.childNodes).filter(x=>x.nodeType===1 && (!n || x.localName===n));
const val = (e,n) => children(e,n)[0]?.textContent || '';
const parse = (s, location) => {if(!s)return null;try{return JSON.parse(s);}catch(error){parseErrors.push({location,error:error.message});return null;}};
const signals = [], parseErrors=[];
function walk(x,p,fn) { if(Array.isArray(x)) x.forEach((v,i)=>walk(v,`${p}[${i}]`,fn)); else if(x && typeof x==='object') for(const [k,v] of Object.entries(x)){fn(k,v,p+'.'+k);walk(v,p+'.'+k,fn);} }
const referenceKeys = /^(bundle|bundleName|dataRaptorBundleName|dataRaptorName|integrationProcedureKey|integrationProcedure|remoteClass|remoteMethod|lwcName|componentName|lightningWebComponent|customLightningWebComponent|sOmniScriptType|sOmniScriptSubType|sOmniScriptLanguage|omniscriptType|omniscriptSubType|cardName|childCardName|flexCardName|scriptType|scriptSubType|scriptLanguage)$/i;
const inventory=[];
for(const folder of ['omniScripts','omniIntegrationProcedures','omniDataTransforms','omniUiCard']) for(const file of files(path.join(base,folder))) {
  const e=doc(file), isProcess=['omniScripts','omniIntegrationProcedures'].includes(folder);
  const row={kind:isProcess?(folder==='omniIntegrationProcedures'||val(e,'isIntegrationProcedure')==='true'?'Integration Procedure':'OmniScript'):folder==='omniUiCard'?'FlexCard':'Data Mapper',name:val(e,'name'),type:val(e,'type'),subtype:val(e,'subType'),language:val(e,'language'),version:val(e,'versionNumber'),active:val(e,'isActive')||val(e,'active'),standardDesigner:val(e,'isManagedUsingStdDesigner'),file:rel(file),elements:0,elementTypes:{},references:[],signals:[]};
  const add=(code,detail)=>{row.signals.push(code);signals.push({component:row.name,kind:row.kind,version:row.version,active:row.active,code,detail,file:row.file});};
  function props(obj, loc){walk(obj,loc,(k,v,p)=>{
    if(referenceKeys.test(k) && typeof v==='string' && v) row.references.push({key:k,value:v,path:p});
    if(typeof v==='string' && v && /^(HTMLTemplateId|lwcComponentOverride|customJavaScript|customCSS|stylesheet|stylesheetId|saveForLaterComponent|saveForLaterAcknowledgeComponent|saveForLaterResumeComponent|customSaveForLaterComponent)$/i.test(k)) add('CUSTOMIZATION',p+' = '+v);
    if(typeof v==='string' && /omnistudio\.|omnistudio__|vlocity_(?:cmt|ins|ps)[./_:]/i.test(v)) add('PACKAGE_REFERENCE',p+' = '+v.slice(0,240));
    if(k==='enableLwc' && v===false) add('NON_LWC',p+' = false');
  });}
  function element(el){row.elements++; const t=val(el,'type');row.elementTypes[t]=(row.elementTypes[t]||0)+1; const n=val(el,'name'); const p=parse(val(el,'propertySetConfig'),rel(file)+':'+n+'.propertySetConfig');if(p)props(p,n);
    if(/Custom Lightning Web Component|Remote Action|HTTP Action|DocuSign|PDF|Calculation|Matrix|Type Ahead|File|Edit Block/i.test(t))add('FEATURE_REVIEW',n+' ('+t+')');
    if(row.kind==='Integration Procedure' && /^(Request|Response)$/i.test(n))add('RESERVED_IP_ELEMENT',n);
    for(const child of children(el,'childElements'))element(child);
  }
  for(const el of children(e,'omniProcessElements'))element(el);
  for(const key of ['propertySetConfig','dataSourceConfig','elementTypeComponentMapping']){const p=parse(val(e,key),rel(file)+':'+key);if(p)props(p,key);}
  if(row.kind==='Data Mapper'){
    row.interfaceType=val(e,'type');row.inputType=val(e,'inputType');row.outputType=val(e,'outputType');
    for(const item of children(e,'omniDataTransformItem'))for(const node of children(item))if(/formula/i.test(node.localName)&&node.textContent) signals.push({component:row.name,kind:row.kind,version:row.version,active:row.active,code:'FORMULA_REVIEW',detail:node.textContent,file:row.file});
  }
  row.references=[...new Map(row.references.map(r=>[JSON.stringify(r),r])).values()];row.signals=[...new Set(row.signals)];
  inventory.push(row);
}
const lwcs=[];
for(const entry of (fs.existsSync(path.join(base,'lwc'))?fs.readdirSync(path.join(base,'lwc'),{withFileTypes:true}):[]).filter(x=>x.isDirectory())){
  const dir=path.join(base,'lwc',entry.name);const source=files(dir).filter(p=>/\.(js|html|xml)$/.test(p));
  const contents=source.map(p=>({file:rel(p),text:fs.readFileSync(p,'utf8')}));const text=contents.map(x=>x.text).join('\n');
  const generated=/Omniscript Auto-generated/i.test(text)||/^cf[A-Z]/.test(entry.name)||/import OmniscriptHeader from/.test(text);
  const imports=[...new Set([...text.matchAll(/(?:from\s*|import\s*)['"](omnistudio\/[^'"]+)['"]/g)].map(x=>x[1]))];
  const runtimeNamespace=/<runtimeNamespace>([^<]+)<\/runtimeNamespace>/.exec(text)?.[1]||'';
  const embedded=[...new Set([...text.matchAll(/<(c-[a-z0-9_-]+|omnistudio-[a-z0-9_-]+)/g)].map(x=>x[1]))];
  if(imports.length||runtimeNamespace||embedded.length)lwcs.push({name:entry.name,generated,runtimeNamespace,imports,embedded,file:rel(dir),classification:generated?'Generated: assess source definition and hosting references':imports.length||runtimeNamespace?'Custom: namespace/base component review':embedded.length?'Custom host: wrapper review':'No direct OmniStudio dependency detected'});
}
const apex=[];
for(const file of files(path.join(base,'classes')).filter(p=>p.endsWith('.cls'))){const t=fs.readFileSync(file,'utf8');if(/omnistudio\.|VlocityOpenInterface|implements (?:System\.)?Callable/i.test(t))apex.push({name:path.basename(file,'.cls'),file:rel(file),packageInterface:/omnistudio\.VlocityOpenInterface2?/.test(t),callable:/implements (?:System\.)?Callable/.test(t),references:[...new Set([...t.matchAll(/omnistudio\.[A-Za-z0-9_]+/g)].map(m=>m[0]))]});}
const hosts=[];
for(const folder of ['flexipages','experiences','aura','flows'])for(const file of files(path.join(base,folder))){const t=fs.readFileSync(file,'utf8');const refs=[...new Set([...t.matchAll(/(?:omnistudio:|omnistudio__|runtime_omnistudio:|c:)(?:vlocityLWCOmniWrapper|[A-Za-z0-9_]*[Oo]mni[A-Za-z0-9_]*)|omnistudio\/[A-Za-z0-9_]+/g)].map(m=>m[0]))];if(refs.length)hosts.push({file:rel(file),references:refs});}
function countBy(rows,key){return rows.reduce((a,r)=>{const k=typeof key==='function'?key(r):r[key];a[k]=(a[k]||0)+1;return a;},{});}
const summary={scope:'Retrieved metadata snapshot only',asOf:new Date().toISOString(),counts:countBy(inventory,'kind'),activeCounts:countBy(inventory.filter(r=>r.active==='true'),'kind'),uniqueDefinitions:countBy([...new Map(inventory.map(r=>[[r.kind,r.name,r.type,r.subtype,r.language].join('|'),r])).values()],'kind'),lwcCounts:countBy(lwcs,'classification'),customDependentLwcs:lwcs.filter(r=>!r.generated&&(r.imports.length||r.runtimeNamespace)),apex,hostFileCount:hosts.length,signalCounts:countBy(signals,'code'),elementTypes:inventory.reduce((a,r)=>{for(const[k,v]of Object.entries(r.elementTypes))a[k]=(a[k]||0)+v;return a;},{}),parseErrors};
const save=(name,data)=>fs.writeFileSync(path.join(out,name),JSON.stringify(data,null,2)+'\n');
save('local-inventory.json',inventory);save('local-signals.json',signals);save('local-lwc.json',lwcs);save('local-hosts.json',hosts);save('local-summary.json',summary);
function csv(name,rows){if(!rows.length)return;const keys=Object.keys(rows[0]);const quote=v=>'"'+String(v&&typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';fs.writeFileSync(path.join(out,name),'\uFEFF'+[keys.map(quote).join(','),...rows.map(r=>keys.map(k=>quote(r[k])).join(','))].join('\r\n'));}
csv('local-component-inventory.csv',inventory);csv('local-review-signals.csv',signals);csv('local-lwc-dependencies.csv',lwcs);
console.log(JSON.stringify(summary,null,2));
if(parseErrors.length)process.exitCode=1;
