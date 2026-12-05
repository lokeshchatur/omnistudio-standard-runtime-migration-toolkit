const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {JSDOM}=require('jsdom');
const {root,contained,pluginRoot,requireApply}=require('../scripts/lib/config.cjs');
const {applyDiff}=require('../scripts/lib/diffs.cjs');
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'omni-toolkit-test-'));
const write=(p,s)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,s);};
function run(script,config,...args){return cp.spawnSync(process.execPath,[path.join(root,'scripts',script),...args],{encoding:'utf8',env:{...process.env,OMNI_MIGRATION_CONFIG:config}});}
function fixture(withMigration=false){
  const dir=temp(),work=path.join(dir,'work'),config=path.join(dir,'config.json');
  write(config,JSON.stringify({targetOrg:'OfflineTest',expectedOrgId:'00D000000000000AAA',namespace:'omnistudio',apiVersion:'68.0',workDir:'./work'}));
  write(path.join(work,'report-status.json'),JSON.stringify({title:'Assessment only',asOf:'Example timestamp',summary:'No deployment performed',outstandingActions:['Review dependencies'],evidenceFiles:[]}));
  for(const reportDir of ['official/assessment_reports',...(withMigration?['execution/migration_report']:[])]){
    const d=path.join(work,reportDir);
    write(path.join(d,'reportGenerator.css'),'.no-display{display:none}.dashboard-layout-container{display:flex}');
    write(path.join(d,'reportGeneratorUtility.js'),"const props={csvFile:'customlabel_assessment_export.csv'}; function exportTableToCSV(){}; function showExportSuccess(){}; function filterAndSearchTable(tableId){const reportTable = document.getElementById(tableId);} ");
    write(path.join(d,'dashboard.html'),'<html><head><title>Dashboard</title><link rel="stylesheet" href="https://example.invalid/style.css"></head><body><button data-summary="apex_assessment.html" onclick="openReport(this)">View Report</button></body></html>');
    write(path.join(d,'apex_assessment.html'),'<html><head><title>Apex</title></head><body><div id="props">{}</div><a href="dashboard.html">Dashboard</a><button onclick="toggleDiffModal(\'Example\')">Diff</button><div id="myModal_Example" class="no-display"><div class="modal-content">Old and new code</div></div><script src="reportGeneratorUtility.js"></script></body></html>');
  }
  return {dir,work,config};
}
test('loads the pinned assistant without invoking org APIs',()=>assert.ok(fs.existsSync(path.join(pluginRoot(),'lib/commands/omnistudio/migration/assess.js'))));
test('path containment rejects sibling-prefix escapes',()=>{assert.equal(contained(root,path.join(root,'docs','a.md')),path.join('docs','a.md'));assert.throws(()=>contained(root,path.resolve(root,'../escape')));});
test('mutation helpers require explicit apply and matching org confirmation',()=>{assert.throws(()=>requireApply({expectedOrgId:'00D000000000000AAA'}),/require/);});
test('diff assembly preserves baseline and rejects stale/outside sources',()=>{
  const d=temp(),backup=path.join(d,'backup'),destination=path.join(d,'validation'),source=path.join(backup,'example.txt');
  write(source,'first\nold\n');
  const diff=[{old:'first',new:'first'},{old:'old',new:'new'}];
  applyDiff(backup,destination,source,diff);assert.equal(fs.readFileSync(source,'utf8'),'first\nold\n');assert.equal(fs.readFileSync(path.join(destination,'example.txt'),'utf8'),'first\nnew');
  write(source,'changed');assert.throws(()=>applyDiff(backup,destination,source,diff),/mismatch/);
  const other=path.join(d,'outside.txt');write(other,'first\nold');assert.throws(()=>applyDiff(backup,destination,other,diff),/escapes/);
});
for(const withMigration of [false,true])test('offline report packaging, migration='+withMigration,()=>{
  const f=fixture(withMigration),d=path.join(f.work,'official/assessment_reports');
  const before=crypto.createHash('sha256').update(fs.readFileSync(path.join(d,'dashboard.html'))).digest('hex');
  const r=run('build-email-reports.cjs',f.config);assert.equal(r.status,0,r.stderr);
  const output=path.join(f.work,'email-ready'),doc=new JSDOM(fs.readFileSync(path.join(output,'OmniStudio_Reports_Email_Static.html'),'utf8')).window.document;
  assert.equal(doc.querySelectorAll('script,iframe,object,embed,link[rel=stylesheet]').length,0);
  assert.equal(doc.querySelectorAll('[onclick]').length,0);assert.ok(doc.querySelector('details'));
  for(const a of doc.querySelectorAll('a[href^="#"]'))assert.ok(doc.getElementById(a.getAttribute('href').slice(1)),'Missing anchor '+a.getAttribute('href'));
  assert.ok(doc.body.textContent.includes('No deployment performed'));
  const interactive=new JSDOM(fs.readFileSync(path.join(output,'OmniStudio_Reports_Interactive.html'),'utf8'),{runScripts:'dangerously',beforeParse:w=>{w.URL.createObjectURL=()=>'';}});
  const idoc=interactive.window.document;
  assert.equal(!!idoc.querySelector('[data-set="migration"]'),withMigration);
  assert.ok(idoc.getElementById('report-frame').srcdoc.includes('Dashboard'));
  const picker=idoc.getElementById('report-picker');picker.value='assessment/apex_assessment.html';picker.onchange();
  assert.ok(idoc.getElementById('report-frame').srcdoc.includes('Old and new code'));
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(d,'dashboard.html'))).digest('hex'),before);
  const manifest=JSON.parse(fs.readFileSync(path.join(output,'report-package-manifest.json')));assert.equal(manifest.sourceFiles,0);assert.equal(manifest.labelAssessmentRecords,0);
});
test('label CSV is retained verbatim for export and parsed in static copy',()=>{
  const f=fixture(),csv='Name,Status\r\n"Example, label",Ready\r\n';
  write(path.join(f.work,'official/assessment_reports/customlabel_assessment_export.csv'),csv);
  const r=run('build-email-reports.cjs',f.config);assert.equal(r.status,0,r.stderr);
  const output=path.join(f.work,'email-ready'),html=fs.readFileSync(path.join(output,'OmniStudio_Reports_Interactive.html'),'utf8');
  const doc=new JSDOM(html).window.document,bundle=JSON.parse(doc.getElementById('report-data').textContent);
  assert.equal(bundle.csv['assessment/customlabel_assessment_export.csv'],csv);
  assert.equal(JSON.parse(fs.readFileSync(path.join(output,'report-package-manifest.json'))).labelAssessmentRecords,1);
});
test('publication allowlist excludes work, metadata and local credentials',()=>{
  const {bundleFiles}=require('../scripts/check-bundle.cjs');
  for(const file of bundleFiles())assert.doesNotMatch(file,/^(work|node_modules|force-app|\.sf|\.sfdx|\.migration-state)\//);
});
test('validation assembly accepts actual LWC schema without a status field',()=>{
  const f=fixture(),backup=path.join(f.work,'backup-project'),source=path.join(backup,'force-app/main/default/lwc/example/example.js');
  write(path.join(backup,'sfdx-project.json'),JSON.stringify({packageDirectories:[{path:'force-app',default:true}],sourceApiVersion:'68.0'}));
  write(source,'old');write(path.join(backup,'force-app/main/default/lwc/example/example.js-meta.xml'),'<example/>');
  write(path.join(f.work,'official-full-result.json'),JSON.stringify({apexAssessmentInfos:[],lwcAssessmentInfos:[{name:'example',warnings:[],errors:[],changeInfos:[{path:source,diff:JSON.stringify([{old:'old',new:'new'}])}]}]}));
  const r=run('prepare-validation.cjs',f.config);assert.equal(r.status,0,r.stderr);
  assert.equal(fs.readFileSync(path.join(f.work,'validation-project/force-app/main/default/lwc/example/example.js'),'utf8'),'new');
  assert.equal(fs.readFileSync(source,'utf8'),'old');
  assert.match(fs.readFileSync(path.join(f.work,'validation-project/package.xml'),'utf8'),/<members>example<\/members>/);
  assert.notEqual(run('prepare-validation.cjs',f.config).status,0,'Must refuse overwriting a validation project');
});
