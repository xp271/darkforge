const assert=require('assert'),fs=require('fs'),vm=require('vm');
// 仅用模拟的 DOM 和虚构库存测试筛选逻辑，不加载玩家数据。
process.chdir(require('path').join(__dirname,'../../../launcher/ui'))
class El{
 parentElement={};value='';selectedIndex=0;children=[];
 append(x){this.children.push(x)}
 replaceChildren(){this.children=[]}
 after(){}
 showModal(){this.open=true}
 close(){this.open=false}
}
let byId={};
for(let m of fs.readFileSync('vault.html','utf8').matchAll(/id="?([a-zA-Z]+)\b/g))byId[m[1]]=new El()
global.document={getElementById:id=>byId[id],createElement:()=>new El(),createTextNode:s=>s,addEventListener(){}}
global.localStorage={setItem(k,v){this[k]=v},getItem(k){return this[k]}}
for(let file of ['data','filter','sale'])vm.runInThisContext(fs.readFileSync('js/vault-'+file+'.js','utf8'))
vm.runInThisContext(`
receiveInventory({text:'## 背包\\n护符\\t9002\\n## 仓库\\n护符\\t9000\\n护符\\t20000\\t数量 1\\t\\t编号 20004E20',date:55555})
console.log($('summary').textContent,$('error').textContent)
importRecords([[{name:'items_0.txt',lastModified:99999},'a\\t0\\t1\\t123\\t7200000\\tsorcery_dmg\\t0']])
console.log(rows.map(x=>[x.v,x.bad,x.mods[0]?.roll]))
`)
function test(s){assert(vm.runInThisContext(s),s)}
test('rows.length===2 && rows.every(x=>!x.bad)')
test("$('q').value='9000';draw();$('pick').onclick();selected().length===1 && selected()[0].v===9000")
test("$('save').onclick();$('load').onclick();rows.length===2 && !fresh && !sel.size")
test("$('min').value='1';draw();visible.length===1")
test("receiveInventory({text:'## 仓库\\n护符\\t20000\\n护符\\t20000'});unsafe && rows[0].uid!==rows[1].uid")
test("receiveInventory({text:'## 背包'});rows.length===0 && !!$('error').textContent")
const dump=['## 背包','护符\t9000','## 仓库','武器\t240000000\t数量 1\t\traw 0xe4e1c00','武器\t240010000\t数量 1\t\traw 0xe4e4310','道具\t400000\t数量 1\t\traw 0x40061a80','道具\t100','战灰\t990','防具\t30000000\t数量 1\t\traw 0x11c9c380','## vault-v1\t1\t2\t示例','## items','name\t示例',
...['20','0'].map((atk,i)=>['w',i,2,1000000,0,-1,'0,0,0,0,0','0,0,0,0,0','0','0','0','0','0',atk].join('\t')),
'p\t0\t1\t40000\t7200000:sorcery_dmg:0','## ashes','name\t示例','## end-vault',''].join('\n')
const bases=Array.from({length:6},(_,i)=>['pbase','0',String(40000+i),'头','head','3.8',String(10-i)])
vm.runInThisContext('receiveInventory('+JSON.stringify({date:1234,text:dump,bases})+')')
console.log(byId.summary.textContent,byId.error.textContent)
test("!unsafe && identity==='联机 · 槽 2 · 示例' && otherCount===2 && rows.length===4 && rows.find(x=>x.k==='p').best")
test("$('assault').value='yes';draw();visible.length===1 && visible[0].x.v===240000000")
test("$('assault').value='no';draw();visible.length===1 && visible[0].x.v===240010000")
test("kind='unknown';reset();visible.length===1 && visible[0].x.k==='c'")
test("receiveInventory({text:'## 仓库\\n## vault-unavailable\\n'});rows.length===0 && !!$('error').textContent")
const single='## sale-v1\t1-2\nlocked\t240000000\n'+dump.replace('vault-v1\t1','vault-v1\t0')
global.location={protocol:'https:'}
global.parent={bridge:{live:true,post:(key,msg)=>{global.sent={key,msg}}}}
function loadSale(){
 vm.runInThisContext('receiveInventory('+JSON.stringify({date:1,text:single,bases})+')')
 test("saleToken==='1-2' && !unsafe")
 test("$('pick').onclick();reviewSale();$('saleReview').open")
}
loadSale()
test("$('saleAll').onclick();!$('saleWarning').hidden && !global.sent")
test("$('saleClose').onclick();!global.sent")
test("reviewSale();$('saleNormal').onclick();!sent.msg.ids.includes(240000000)&&sent.msg.locked.length===0")
test("saleResult({ok:true,message:'OK'});!saleToken")
loadSale()
test("$('saleAll').onclick();$('saleConfirm').onclick();sent.msg.locked[0]===240000000&&sent.msg.ids.length===3")
test("saleResult({ok:true,message:'OK'});$('sale').disabled")
