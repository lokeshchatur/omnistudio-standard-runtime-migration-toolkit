const fs=require('node:fs'),path=require('node:path');
const {contained}=require('./config.cjs');
const normalize=s=>s.replaceAll('\r\n','\n').replace(/^\uFEFF/,'').trimEnd();
function applyDiff(backup,destination,source,diff) {
  const relative=contained(backup,fs.realpathSync(source));
  const target=path.resolve(destination,relative);contained(destination,target);
  const before=fs.readFileSync(source,'utf8'),lines=typeof diff==='string'?JSON.parse(diff):diff;
  if(!Array.isArray(lines)||lines.some(l=>!Object.hasOwn(l,'old')||!Object.hasOwn(l,'new')))throw Error('Unsupported diff structure: '+relative);
  if(normalize(before)!==normalize(lines.filter(l=>l.old!==null).map(l=>l.old).join('\n')))throw Error('Assessment/source mismatch: '+relative);
  const after=lines.filter(l=>l.new!==null).map(l=>l.new).join('\n');
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,after);
  return {relative,before,after};
}
module.exports={applyDiff};
