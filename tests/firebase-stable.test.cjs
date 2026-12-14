const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const app=fs.readFileSync('app.js','utf8');
test('local scripts exist and parse',()=>{
 for(const [,url] of html.matchAll(/<script[^>]+src="([^"]+)"/g)){
  if(/^https?:/.test(url))continue;
  new vm.Script(fs.readFileSync(url.split('?')[0],'utf8'));
 }
});
test('academic average excludes missing values but preserves zero',()=>{
 const code=app.slice(app.indexOf('function validScore('),app.indexOf('function semesterRank('));
 const avg=vm.runInNewContext(code+';rowAvg');
 for(const [scores,expected] of [[{a:80,b:null,c:'',d:100},90],[{a:0,b:80},40],[{a:null},null],[{a:'75',b:'85'},80],[{a:false,b:90},90]])assert.equal(avg({scores}),expected);
});
test('manifest and local assets exist',()=>{
 const manifest=JSON.parse(fs.readFileSync('manifest.webmanifest','utf8'));
 for(const icon of manifest.icons)assert.ok(fs.existsSync(icon.src));
 for(const [,url] of html.matchAll(/<link[^>]+href="([^"]+)"/g)){
  if(/^https?:/.test(url))continue;
  assert.ok(fs.existsSync(url.split('?')[0]),url);
 }
});
