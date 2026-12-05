const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const JSZip=require('jszip');
const {root,save}=require('./lib/config.cjs');
const {check}=require('./check-bundle.cjs');
(async()=>{
  const files=check(),zip=new JSZip();
  const manifest={name:'omnistudio-standard-runtime-toolkit',version:'1.0.0',createdAt:new Date().toISOString(),files:{}};
  for(const name of files){const bytes=fs.readFileSync(path.join(root,name));zip.file(name,bytes);manifest.files[name]={bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};}
  save(path.join(root,'BUNDLE-MANIFEST.json'),manifest);
  zip.file('BUNDLE-MANIFEST.json',JSON.stringify(manifest,null,2)+'\n');
  const file=path.join(path.dirname(root),'omnistudio-standard-runtime-toolkit.zip');
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});fs.writeFileSync(file,bytes);
  console.log('Created '+file+' ('+bytes.length+' bytes); '+files.length+' allowlisted files plus manifest.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
