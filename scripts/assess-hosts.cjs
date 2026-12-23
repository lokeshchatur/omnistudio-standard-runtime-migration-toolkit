const fs=require('fs'),path=require('path');const {config}=require('./lib/config.cjs');const cfg=config(),base=path.join(cfg.backup,'force-app/main/default');
const files=p=>fs.existsSync(p)?fs.readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(p,e.name)):[path.join(p,e.name)]):[];
const generated=new Set;
for(const d of (fs.existsSync(path.join(base,'lwc'))?fs.readdirSync(path.join(base,'lwc'),{withFileTypes:true}):[]).filter(x=>x.isDirectory())){
 const p=path.join(base,'lwc',d.name,d.name+'.js-meta.xml');const s=fs.existsSync(p)?fs.readFileSync(p,'utf8'):'';
 if(/^cf[A-Z]/.test(d.name)||/Omniscript Auto-generated/i.test(s)||(fs.existsSync(path.join(base,'lwc',d.name,d.name+'.js'))&&fs.readFileSync(path.join(base,'lwc',d.name,d.name+'.js'),'utf8').includes('OmniscriptHeader')))generated.add(d.name);
}
const hosts=[];const add=(file,name,context)=>hosts.push({file:path.relative(cfg.backup,file).replaceAll('\\','/'),component:name,context,assessment:'Direct generated LWC embedding: manual standard-wrapper/activation compatibility review'});
for(const f of files(path.join(base,'flexipages'))){const s=fs.readFileSync(f,'utf8');for(const m of s.matchAll(/<componentName>([^<]+)<\/componentName>/g)){const n=m[1].replace(/^c:/,'');if(generated.has(n))add(f,n,'FlexiPage');}}
function walk(x,fn){if(Array.isArray(x))x.forEach(v=>walk(v,fn));else if(x&&typeof x==='object'){fn(x);Object.values(x).forEach(v=>walk(v,fn));}}
for(const f of files(path.join(base,'experiences')).filter(f=>f.endsWith('.json'))){const x=JSON.parse(fs.readFileSync(f,'utf8'));walk(x,o=>{if(typeof o.componentName==='string'){const n=o.componentName.replace(/^c:/,'');if(generated.has(n))add(f,n,'Experience Cloud');}});}
const tags=new Map([...generated].map(n=>['c-'+n.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),n]));
for(const f of files(path.join(base,'lwc')).filter(f=>/\.(html|js)$/.test(f))){if(generated.has(path.basename(path.dirname(f))))continue;const s=fs.readFileSync(f,'utf8');for(const m of s.matchAll(/<(c-[a-z0-9_-]+)/g))if(tags.has(m[1]))add(f,tags.get(m[1]),'Custom LWC host');}
const unique=[...new Map(hosts.map(r=>[r.file+'|'+r.component,r])).values()];
fs.writeFileSync(path.join(cfg.work,'org-direct-generated-hosts.json'),JSON.stringify(unique,null,2));
console.log(JSON.stringify({generatedBundleCount:generated.size,directEmbeddings:unique.length,hostFiles:new Set(unique.map(r=>r.file)).size,byContext:unique.reduce((a,r)=>(a[r.context]=(a[r.context]||0)+1,a),{}),hosts:unique},null,2));
