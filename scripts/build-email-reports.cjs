// Package existing reports for offline sharing. No Salesforce calls or source changes.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { JSDOM } = require('jsdom');

const {config,readJson:readConfiguredJson}=require('./lib/config.cjs');
const cfg=config(),root=cfg.work;
const output = path.join(root, 'email-ready');
const sets = {
  assessment: path.join(root, 'official/assessment_reports'),
  ...(fs.existsSync(path.join(root,'execution/migration_report/dashboard.html')) ? {migration:path.join(root,'execution/migration_report')} : {}),
};
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const json = x => JSON.stringify(x).replaceAll('<', '\\u003c');
function readJson(name) {
  const b = fs.readFileSync(path.join(root, name));
  return JSON.parse(b.toString(b[0] === 255 && b[1] === 254 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, ''));
}
// Status is entered by the operator from saved evidence, never inferred from readiness.
const statusFile=path.join(root,'report-status.json');
if(!fs.existsSync(statusFile))throw Error('Create work/report-status.json using templates/report-status.example.json.');
const status=readConfiguredJson(statusFile);
if(!status.title||!status.asOf||!status.summary)throw Error('Report status requires title, asOf and summary.');
if([status.title,status.asOf,status.summary,...(status.outstandingActions||[])].some(x=>/REPLACE:/.test(x)))throw Error('Replace example status placeholders with reviewed evidence before generating attachments.');
const evidenceNames=status.evidenceFiles||[];
const {contained}=require('./lib/config.cjs');
const evidence=Object.fromEntries(evidenceNames.map(name=>{const file=path.resolve(root,name);contained(root,fs.realpathSync(file));return [name,readConfiguredJson(file)];}));
const statusBody=`<div class="share-status"><h1>${esc(status.title)}</h1><p>Snapshot: ${esc(status.asOf)}</p><p>${esc(status.summary)}</p><ul>${(status.outstandingActions||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p>Historical reports retain their original findings. Readiness does not establish deployment success.</p></div>`;
const shareCss = `
.share-note{font:14px/1.5 Arial,sans-serif;padding:12px 16px;background:#fff5df;border:1px solid #e1bf72;border-radius:6px;margin:16px;color:#49350b}
.share-status{font:15px/1.65 Arial,sans-serif;padding:24px;max-width:1440px;margin:auto;color:#182b43}.share-status h1{font-size:26px;line-height:1.3}.share-status h2{font-size:19px;margin-top:0}.share-status-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin:24px 0}.share-status-grid section{border:1px solid #d8e0e9;border-radius:8px;padding:20px;background:#fff}
@media(max-width:850px){.share-status-grid{grid-template-columns:1fr}}
`;

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const slds = 'body{font:14px/1.5 Arial,sans-serif;color:#182b43}.slds-box{border:1px solid #d8e0e9;border-radius:5px;padding:16px}.slds-text-heading_large{font-size:26px}.slds-text-heading_medium{font-size:18px}.slds-m-around_medium{margin:16px}.slds-button{border:1px solid #b9c9da;border-radius:5px;background:white;padding:8px;color:#0968b5;cursor:pointer}table{border-collapse:collapse;width:100%}td,th{border:1px solid #d8e0e9;padding:8px;text-align:left}th{background:#edf3f9}a{color:#0968b5}';
  const icons = '.fa-up-right-and-down-left-from-center:before{content:"\\2197"}';
  const bundle = { version: 1, styles: {}, utilities: {}, pages: {}, csv: {}, sources: {}, evidence, statusBody };
  const staticDocuments = [];
  const originals = {};

  for (const [set, dir] of Object.entries(sets)) {
    let custom = fs.readFileSync(path.join(dir, 'reportGenerator.css'), 'utf8');
    custom = custom.replace(/@import\s+url\([^)]+\);?/g, '');
    if (/url\((?!['"]?(?:data:|#))/.test(custom)) throw Error('Unbundled custom CSS asset');
    bundle.styles[set] = slds + '\n' + icons + '\n' + custom + '\n' + shareCss;
    bundle.utilities[set] = fs.readFileSync(path.join(dir, 'reportGeneratorUtility.js'), 'utf8')
      // Some native empty/core reports have no search controls. The original
      // utility still tries to filter them on load; guard only that empty case.
      .replace(/(function filterAndSearchTable\(tableId\)\s*\{\s*const reportTable = document.getElementById\(tableId\);)/,
        "$1\n  if (!reportTable?.querySelector('#filterable-table-body') || !reportTable.querySelector('#name-search-input')) return;");
    for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.csv'))) {
      bundle.csv[set + '/' + name] = fs.readFileSync(path.join(dir, name), 'utf8');
    }
    const names = fs.readdirSync(dir).filter(n => n.endsWith('.html')).sort((a,b) => a === 'dashboard.html' ? -1 : b === 'dashboard.html' ? 1 : a.localeCompare(b));
    for (const name of names) {
      const input = path.join(dir, name);
      const original = fs.readFileSync(input, 'utf8');
      originals[path.relative(root, input).replaceAll('\\', '/')] = crypto.createHash('sha256').update(original).digest('hex');
      const doc = new JSDOM(original).window.document;
      doc.querySelectorAll('link[rel="stylesheet"],script').forEach(el => el.remove());
      for (const a of doc.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href');
        if (/^[A-Z]:[\\/]/i.test(href)) {
          if(!process.argv.includes('--include-source')){a.removeAttribute('href');a.textContent+=' (source omitted from share copy)';continue;}
          const sourcePath = path.normalize(href.replace(/\\+/g, '\\'));
          const relative = path.relative(root, sourcePath);
          if (relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(sourcePath)) throw Error('Invalid report source link: ' + href);
          const key = relative.replaceAll('\\', '/');
          contained(root,fs.realpathSync(sourcePath));
          bundle.sources[key] = fs.readFileSync(sourcePath, 'utf8');
          a.setAttribute('href', '#embedded-source');
          a.setAttribute('data-embedded-source', key);
        } else if (/^https?:/.test(href)) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        }
      }
      const id = set + '/' + name;
      bundle.pages[id] = { set, name, title: doc.title, body: doc.body.innerHTML };
      staticDocuments.push({ id, set, name, title: doc.title, doc });
    }
  }

  // Runtime is kept readable; assets and data are ordinary embedded JSON.
  const runtime = `
const bundle=JSON.parse(document.getElementById('report-data').textContent);
const frame=document.getElementById('report-frame'), picker=document.getElementById('report-picker');
let currentSet='assessment', currentId='assessment/dashboard.html';
function download(text,name,type='text/plain;charset=utf-8'){const u=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)}
function safeScript(s){return s.replace(/<\\/script/gi,'<\\\\/script')}
function reportDocument(id){
 const p=bundle.pages[id]; if(!p) throw Error('Unknown report '+id);
 const bridge=\`\n window.openReport=function(el){parent.postMessage({kind:'omni-report',action:'open',id:\${JSON.stringify(p.set)}+'/'+el.dataset.summary},'*')};
 const originalExport=exportTableToCSV;
 function bundledExport(id){if(typeof props!=='undefined'&&props.csvFile){parent.postMessage({kind:'omni-report',action:'csv',id:\${JSON.stringify(p.set)}+'/'+props.csvFile},'*');showExportSuccess(document.querySelector('.export-csv-button'))}else originalExport(id)}
 window.exportTableToCSV=bundledExport;
 document.addEventListener('click',e=>{const a=e.target.closest('a[data-embedded-source]');if(a){e.preventDefault();parent.postMessage({kind:'omni-report',action:'source',id:a.dataset.embeddedSource},'*')}});
 \`;
 return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+p.title+'</title><style>'+bundle.styles[p.set]+'</style></head><body>'+p.body+'<script>'+safeScript(bundle.utilities[p.set]+'\\n'+bridge)+'<'+ '/script></body></html>';
}
window.reportDocument=reportDocument;
function showReport(id){
 const p=bundle.pages[id];if(!p)return;
 currentId=id;currentSet=p.set;
 document.querySelectorAll('[data-set]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.set===currentSet)));
 picker.replaceChildren();
 for(const [k,v]of Object.entries(bundle.pages))if(v.set===currentSet){const o=document.createElement('option');o.value=k;o.textContent=v.name==='dashboard.html'?'Dashboard':v.title;picker.append(o)}
 picker.value=id;frame.title=p.title;frame.srcdoc=reportDocument(id);document.getElementById('status-panel').hidden=true;frame.hidden=false;picker.hidden=false;
}
function showStatus(){document.querySelectorAll('[data-set]').forEach(b=>b.setAttribute('aria-pressed','false'));frame.hidden=true;picker.hidden=true;const panel=document.getElementById('status-panel');panel.hidden=false;}
document.querySelectorAll('[data-set]').forEach(b=>b.onclick=()=>showReport(b.dataset.set+'/dashboard.html'));
document.getElementById('status-button').onclick=showStatus;picker.onchange=()=>showReport(picker.value);
document.getElementById('dashboard-button').onclick=()=>showReport(currentSet+'/dashboard.html');
document.getElementById('status-panel').innerHTML=bundle.statusBody;
const evidenceBar=document.createElement('div');evidenceBar.className='evidence-downloads';
for(const [n,v]of Object.entries(bundle.evidence)){const b=document.createElement('button');b.textContent='Save '+n;b.onclick=()=>download(JSON.stringify(v,null,2),n,'application/json;charset=utf-8');evidenceBar.append(b)}
document.getElementById('status-panel').append(evidenceBar);
const dialog=document.getElementById('source-dialog');document.getElementById('close-source').onclick=()=>dialog.close();
window.addEventListener('message',e=>{if(e.source!==frame.contentWindow||e.data?.kind!=='omni-report')return;const m=e.data;if(m.action==='open')showReport(m.id);else if(m.action==='csv'&&Object.hasOwn(bundle.csv,m.id))download(bundle.csv[m.id],m.id.split('/').pop(),'text/csv;charset=utf-8');else if(m.action==='source'&&Object.hasOwn(bundle.sources,m.id)){document.getElementById('source-name').textContent=m.id;document.getElementById('source-text').textContent=bundle.sources[m.id];dialog.showModal()}});
showReport(currentId);
`;
  const outerCss = `body{margin:0;background:#f5f7fa;color:#182b43;font:14px/1.45 Arial,sans-serif}*{box-sizing:border-box}.share-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:#fff;padding:12px 18px;border-bottom:1px solid #d6dfe8}.share-toolbar strong{font-size:18px;margin-right:auto}button,select{font:inherit;border:1px solid #b9c9da;border-radius:5px;background:white;padding:8px 12px;color:#153e68;cursor:pointer}button[aria-pressed="true"]{background:#0968b5;color:white;border-color:#0968b5}.share-toolbar select{max-width:390px}.share-banner{padding:8px 18px;background:#fff5df;color:#49350b;font-size:13px}.share-banner button{padding:0;border:0;background:none;text-decoration:underline;margin-left:6px;color:inherit}#report-frame{display:block;width:100%;height:calc(100vh - 116px);border:0;background:white}#report-frame[hidden]{display:none}.evidence-downloads{padding:0 24px 24px;display:flex;gap:10px;flex-wrap:wrap}dialog{width:92vw;max-width:1500px;height:86vh;border:1px solid #ccd6e0;border-radius:8px;padding:20px}dialog::backdrop{background:#10203099}dialog header{display:flex;align-items:center;gap:15px;justify-content:space-between}dialog pre{white-space:pre-wrap;font:13px/1.5 Consolas,monospace}noscript{display:block;padding:25px}@media(max-width:850px){.share-toolbar strong{width:100%}#report-frame{height:75vh}}`;
  const interactive = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; frame-src 'self' about:; connect-src 'none'; base-uri 'none'; object-src 'none'"><title>OmniStudio | Assessment and Migration Reports</title><style>${outerCss}${shareCss}</style></head><body>
<header class="share-toolbar"><strong>OmniStudio · OmniStudio reports</strong><button type="button" data-set="assessment">Assessment</button>${sets.migration ? '<button type="button" data-set="migration">Migration</button>' : ''}<button type="button" id="status-button">Latest status</button><button type="button" id="dashboard-button">Dashboard</button><select id="report-picker" aria-label="Choose a report"></select></header>
<div class="share-banner">${esc(status.asOf)} snapshot. ${esc(status.summary)}</div>
<iframe id="report-frame" title="OmniStudio report" sandbox="allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox"></iframe><main id="status-panel" hidden></main>
<dialog id="source-dialog"><header><strong id="source-name"></strong><button type="button" id="close-source">Close</button></header><pre id="source-text"></pre></dialog>
<noscript>This interactive copy requires JavaScript. Use OmniStudio_Reports_Email_Static.html for the script-free version.</noscript>
<script type="application/json" id="report-data">${json(bundle)}</script><script>${runtime}</script></body></html>`;
  // Create a genuinely script-free alternative: native anchors and <details>
  // preserve navigation and comparisons without executable attachment content.
  const staticId = id => 'report-' + id.replace(/[^a-zA-Z0-9_-]/g, '-');
  const staticSections = [];
  for (const p of staticDocuments) {
    const { doc } = p;
    const prefix = staticId(p.id) + '-';
    // Convert the original hidden modal comparisons into native disclosures.
    for (const modal of [...doc.querySelectorAll('[id^="myModal_"]')]) {
      const details = doc.createElement('details');
      const originalId = modal.id;
      details.id = originalId;
      details.className = 'share-code-comparison';
      const summary = doc.createElement('summary');
      summary.textContent = 'Code comparison: ' + originalId.slice('myModal_'.length);
      details.append(summary);
      while (modal.firstChild) details.append(modal.firstChild);
      details.querySelectorAll('.close,.closeButton').forEach(el => el.remove());
      modal.replaceWith(details);
    }
    for (const el of [...doc.querySelectorAll('[onclick]')]) {
      const handler = el.getAttribute('onclick') || '';
      const linked = el.getAttribute('data-summary');
      const diff = handler.match(/toggleDiffModal\('([^']+)'\)/);
      if (linked || diff) {
        const a = doc.createElement('a');a.className = diff ? 'share-diff-link' : el.className;a.textContent = el.textContent || 'View code comparison';
        a.href = linked ? '#' + staticId(p.set + '/' + linked) : '#' + prefix + 'myModal_' + diff[1];
        if (diff) a.setAttribute('data-native-diff-link', 'true');
        el.replaceWith(a);
      }
    }
    for (const a of doc.querySelectorAll('a[data-embedded-source]')) {
      const key = a.getAttribute('data-embedded-source');
      a.setAttribute('href', '#source-' + crypto.createHash('sha256').update(key).digest('hex').slice(0,16));
      a.removeAttribute('data-embedded-source');
    }
    // Keep the original guidance; replace its script-controlled side panels
    // with native disclosures instead of dropping their contents.
    for (const panel of [...doc.querySelectorAll('#cta-summary-panel,#ctaPanel')]) {
      const details = doc.createElement('details');details.className = 'share-guidance';
      const summary = doc.createElement('summary');summary.textContent = 'Report guidance and required actions';details.append(summary);
      panel.querySelectorAll('.close-icon,.closeButton').forEach(el => el.remove());
      while (panel.firstChild) details.append(panel.firstChild);
      panel.remove();doc.body.append(details);
    }
    const right = doc.querySelector('.dashboard-right-pane');
    if (right && !right.textContent.trim()) doc.querySelector('.dashboard-layout-container')?.classList.add('single-pane');
    const common = doc.querySelector('.dashboard-common-pane');
    if (right && common && right.textContent.trim()) common.innerHTML = right.innerHTML;
    for (const el of doc.querySelectorAll('*')) {
      for (const attr of [...el.attributes]) if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
    }
    doc.querySelectorAll('script,iframe,object,embed,#props,.filter-dropdown,.filter-toggle-button,.search-container,.export-csv-button,#overlay').forEach(el => el.remove());
    for(const a of doc.querySelectorAll('a[href]')){const h=a.getAttribute('href');if(h.startsWith('#')&&!h.startsWith('#report-')&&!h.startsWith('#source-')&&h!=='#all-label-data'&&!h.startsWith('#'+prefix))a.setAttribute('href','#'+prefix+h.slice(1));else if(bundle.pages[p.set+'/'+h])a.setAttribute('href','#'+staticId(p.set+'/'+h));}
    // Remove buttons whose actions only existed in the original script.
    doc.querySelectorAll('button').forEach(el => el.remove());
    for (const el of doc.querySelectorAll('[id]')) el.id = prefix + el.id;
    for (const el of doc.querySelectorAll('[for]')) el.setAttribute('for', prefix + el.getAttribute('for'));
    const csvName = [...Object.keys(bundle.csv)].find(k => k.startsWith(p.set + '/'));
    const labelLink = /custom.?label/i.test(p.name) && csvName ? `<p class="share-note"><a href="#all-label-data">View all label assessment records</a>. See the evidence-based status above for any later updates.</p>` : '';
    staticSections.push(`<section id="${staticId(p.id)}" class="share-report-section"><nav class="share-section-nav"><a href="#${staticId(p.set + '/dashboard.html')}">← ${p.set === 'assessment' ? 'Assessment' : 'Migration'} dashboard</a> · <a href="#latest-status">Latest status</a> · <a href="#top">Top</a></nav>${labelLink}${doc.body.innerHTML}</section>`);
  }
  const sourcesHtml = Object.entries(bundle.sources).map(([key,text]) => `<details id="source-${crypto.createHash('sha256').update(key).digest('hex').slice(0,16)}" class="share-source"><summary>${esc(key)}</summary><pre>${esc(text)}</pre></details>`).join('\n');
  const csv = bundle.csv['assessment/customlabel_assessment_export.csv'];
  const rows = csv ? parseCsv(csv.replace(/^\uFEFF/, '')) : [['No label assessment CSV was generated']];
  const labelTable = `<section id="all-label-data" class="share-report-section"><h2>Complete custom-label assessment data</h2><p>${Math.max(0,rows.length - 1)} records, embedded from the original CSV. Use the browser's Find command to locate a label.</p><div class="share-data-table"><table><thead><tr>${rows[0].map(v => `<th>${esc(v)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => '<tr>' + r.map(v => `<td>${esc(v)}</td>`).join('') + '</tr>').join('')}</tbody></table></div></section>`;
  const evidenceHtml = Object.entries(evidence).map(([n,v]) => `<details class="share-evidence"><summary>${esc(n)} — saved evidence</summary><pre>${esc(JSON.stringify(v,null,2))}</pre></details>`).join('\n');
  const staticCss = `html{scroll-behavior:smooth}body{font-family:Arial,sans-serif;margin:0;color:#182b43;background:#f7f9fb}.share-top{padding:20px;background:white;border-bottom:1px solid #d6dfe8}.share-top h1{font-size:26px;margin:0 0 12px}.share-top nav{display:flex;gap:12px;flex-wrap:wrap}.share-top a,.share-section-nav a{color:#0968b5}.share-report-section{background:white;border-top:3px solid #d6e2ee;margin:28px 12px;padding:16px 8px;scroll-margin-top:10px}.details-body .slds-box{min-width:max(22.8vw,20rem)}.share-section-nav{font:14px/1.5 Arial,sans-serif;margin:0 12px 20px}.share-code-comparison,.share-source,.share-evidence,.share-guidance{margin:18px 12px;border:1px solid #ccd9e7;border-radius:6px;background:white;padding:12px}.share-diff-link{display:block;color:#0968b5;margin:6px 0}.share-code-comparison summary,.share-source summary,.share-evidence summary,.share-guidance summary{cursor:pointer;color:#0968b5;font-weight:600}.share-code-comparison .modal-content,.share-code-comparison .diffModalContent{position:static!important;width:100%!important;max-width:none!important;height:auto!important;max-height:none!important;margin:12px 0!important;padding:12px!important;overflow:auto!important;transform:none!important}.share-code-comparison .diff-container{max-height:70vh;overflow:auto}.share-source pre,.share-evidence pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 Consolas,monospace;max-height:70vh;overflow:auto}.share-data-table{overflow:auto}.share-data-table table{border-collapse:collapse;font:12px/1.45 Arial,sans-serif;width:100%}.share-data-table td,.share-data-table th{padding:8px;border:1px solid #d5dfe9;text-align:left;overflow-wrap:anywhere}.share-data-table th{background:#edf3f9}.slds-button{display:inline-block;text-align:center;text-decoration:none}.collapsible-content{display:block!important}.table-summary-wrapper{max-width:100%!important}.scrollable-wrapper{max-width:100%!important}.no-display{display:none!important}.share-code-comparison .no-display{display:initial!important}.share-code-comparison:target,.share-source:target{outline:3px solid #97c9f4}a:focus-visible,summary:focus-visible{outline:3px solid #0968b5}@media print{.share-code-comparison,.share-source,.share-evidence{break-inside:auto}.share-data-table{overflow:visible}}`;
  const staticHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; object-src 'none'"><title>OmniStudio | Email Report — Assessment and Migration</title><style>${bundle.styles.assessment}\n${staticCss}</style></head><body><header id="top" class="share-top"><h1>OmniStudio · Assessment and migration reports</h1><nav><a href="#${staticId('assessment/dashboard.html')}">Assessment dashboard</a>${sets.migration ? `<a href="#${staticId('migration/dashboard.html')}">Migration dashboard</a>` : ''}<a href="#latest-status">Latest status</a><a href="#all-label-data">Label assessment data</a><a href="#saved-evidence">Saved evidence</a></nav></header><div class="share-note">Self-contained, script-free email copy. Report tables and code comparisons are retained; portable styles use system fonts. “View Report” links jump to sections in this file. Code comparisons expand using native disclosure arrows. Search with Ctrl+F; interactive filters and CSV export are available in the separate interactive copy. These are historical snapshots, not live Salesforce data.</div><section id="latest-status">${statusBody}</section>${staticSections.join('\n')}${labelTable}<section class="share-report-section"><h2>Embedded source files referenced by the reports</h2>${sourcesHtml}</section><section id="saved-evidence" class="share-report-section"><h2>Saved deployment, test and label-retry evidence</h2>${evidenceHtml}</section></body></html>`;
  const files = {
    'OmniStudio_Reports_Interactive.html': interactive,
    'OmniStudio_Reports_Email_Static.html': staticHtml,
  };
  const manifest = { createdAt: new Date().toISOString(), reportPages: Object.keys(bundle.pages).length, labelAssessmentRecords: Math.max(0,rows.length - 1), sourceFiles: Object.keys(bundle.sources).length, sourceReportHashes: originals, outputs: {} };
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(output, name), content, 'utf8');
    manifest.outputs[name] = { bytes: Buffer.byteLength(content), sha256: crypto.createHash('sha256').update(content).digest('hex') };
  }
  fs.writeFileSync(path.join(output, 'report-package-manifest.json'), JSON.stringify(manifest,null,2) + '\n');
  console.log(JSON.stringify(manifest,null,2));
}
function parseCsv(text) {
  const rows=[]; let row=[], value='', quoted=false;
  for(let i=0;i<text.length;i++) { const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
    else if(c===','&&!quoted){row.push(value);value='';}
    else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(value);if(row.some(v=>v!==''))rows.push(row);row=[];value='';}
    else value+=c;
  }
  if(value||row.length){row.push(value);rows.push(row);}return rows;
}
main().catch(e => {console.error(e);process.exitCode=1;});
