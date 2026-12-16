let identity='',otherCount=0
const ratings=new Map()
function matchesKind(x,k){
 return k==='unknown'?x.bad:k?x.k===k:!x.bad
}
function mod(s){
 const [id,key,raw='0']=s.split(':'),f=Object.hasOwn(db,key)?db[key]:null,z=f?.[2][id]
 if(!z||!Number.isFinite(+raw)||Math.abs(+raw)>1000)return {name:key||s,desc:'无法核对',bad:true,key}
 let [tier,range,desc]=z,roll=null,value=''
 if(range){
 let [lo,c,hi,p]=range,u=+raw/1000,round=n=>Math.round(n/p+1e-7),v=round(c+u*(u>=0?hi-c:c-lo)),width=round(hi)-round(lo)
 if(width>0)roll=100*(v-round(lo))/width
 const fmt=n=>String(+(n*p).toFixed(3))+(units[key]||'')
 value=fmt(v)+'（'+fmt(round(lo))+'–'+fmt(round(hi))+'）'
 }
 return {key,name:f[0],desc:f[1],group:f[3],tier,roll,value,raw}
}

let rows=[],kind='',sel=new Set(),names={},visible=[],limit=60,files={},fresh=false,unsafe=false,invDate=0
function add(p,t,s,c=''){let e=document.createElement(t);e.textContent=s;e.className=c;p.append(e);return e}
function readInv(s){
 let other=0,active=false,found=0,out=[],seen=new Set(),bad=false
 for(let line of s.split(/\r?\n/)){
 if(line.startsWith('##')){active=/^##\s*(仓库|木箱)\s*$/.test(line);if(active)found++;continue}
 if(!active)continue
 let [t,i,n,eq,raw]=line.split('\t'),v=+i,k=({防具:'p',武器:'w',护符:'a',道具:'c'})[t]
 if(!k||!dec.test(i)){if(i&&dec.test(i))other++;continue}
 let id=null,lv=0,base=v
 if(k==='p'&&v>=30000000&&v<30600000&&v%100===0)id=(v-30000000)/100
 if(k==='a'&&v>=20000&&v<20600)id=v-20000
 // gear.rs 的 START_BIT 是无符号高位。JS 的位运算会变成负数，使用加法。
 if(k==='p'&&v>=29000000&&v<30000000&&v%100===0)id=2147483648+(v-29000000)/100
 if(k==='w'){
 if(v>=50000000&&v<60000000){other++;continue}
 lv=v%100;base=v-v%10000
 if(base>=230000000&&base<240000000)id=2147483648+(base-230000000)/10000
 if(base>=240000000&&base<=268420000)id=(base-240000000)/10000
 if(base>=200000000&&base<201570000)id=2843+(base-200000000)/10000
 }
 if(k==='c'){
 if(v<400000||v>=457400||v%100>10){other++;continue}
 lv=v%100;id=Math.floor((v-400000)/100)
 }
 let uid=id==null?'other'+out.length:k+id
 if(id!=null&&(seen.has(uid)||eq||n!=='数量 1'||parseInt(raw?.split(' ')[1],16)!==v+({p:0x10000000,a:0x20000000,w:0,c:0x40000000})[k]))bad=true
 if(seen.has(uid))uid="duplicate"+out.length;seen.add(uid);out.push({uid,k,id,v,base,lv,line,idx:out.length+1})
 }
 if(found!==1)throw Error('未找到唯一的 ## 仓库 段，请重新选择 F9 文件。')
 return {out,bad,other}
}
function plain(name,desc='',g='其他'){return {name,desc,group:g,roll:null}}
function decorate(x){
 x.mods=[];x.r=-1;x.bad=true;x.slot='';x.en='';x.key='';x.weight=null;x.best=null
 x.dlc=false;x.fixed=false;x.strong=null;x.rating=''
 if(x.k==='a'&&x.id==null&&templates[x.v]){
 let [name,tier,group,desc,key]=templates[x.v]
 x.fixed=true;x.en=name+'护符';x.r=tier;x.bad=false
 x.mods=[{name,tier,group,desc,key,roll:null}];return
 }
 if(!x.rec)return
 let a=x.rec.split('\t'),k=x.k,r=+(k==='c'?a[3]:a[2]),base=k==='c'?a[2]:a[3]
 // 幽影之地传说的配方档位为 4，词条和品质筛选仍按传说处理。
 if(r===4&&k!=='c'){x.dlc=true;r=3}
 if(!rar[r]||!dec.test(base)||a[0]!==k||+a[1]!==x.id)return
 x.r=r;x.key=k+base;x.bad=false
 if(k==='p'||k==='a'){
 let info=armor[base]
 if(k==='p'){if(!info){x.bad=true;return}x.en=info[0];x.slot='头身手腿'[info[1]];x.weight=info[2];const rank=ratings.get(base)
 if(rank){x.best=rank.best;x.rating=rank.label}
 else if(!ratings.size){x.best=!!info[3];x.rating=x.best?'内置底材推荐 · 非实时排名':''}}
 x.mods=(k==='p'?(a[4]||'').split(','):[a.slice(4).join(':')]).filter(Boolean).map(mod)
 if(k==='a')x.en=(x.mods[0]?.name||'未知')+'护符'
 if(!x.mods.length||x.mods.some(m=>m.bad))x.bad=true
 }else if(k==='c'){
 x.en=G[base]||'骨灰 '+base
 for(let tag of [a[6],...a[4].split(','),a[5]==='1'?'rally':'-']){
 if(!tag||tag==='-')continue
 let v=spirits[tag];if(!v)x.bad=true
 x.mods.push(plain(v?.[0]||tag,v?.[1][r]||'未知词条','骨灰效果'))
 }
 }else{
 x.en=W[base]||'武器 '+base
 if(!W[base]||a.length<14||a[6].split(',').length!==5)x.bad=true
 let element=['原属性','物理','物魔','物火','物雷','物圣','纯魔力','纯火焰','纯雷电','纯圣'][+a[15]||0]
 if(types[base])x.mods.push(plain(types[base],'','武器种类'))
 x.mods.push(plain(element||'未知属性',+a[15]>=2&&+a[15]<=5?'元素占比 '+a[16]+'%':'','伤害类型'))
 if(/^\d+$/.test(a[13]))x.strong=+a[13]>0
 if(x.strong)x.mods.push(plain('强攻','基础攻击力 +'+a[13]+'%','武器效果'))
 if(+a[5]>=0)x.mods.push(plain(arts[a[5]]||'战技 '+a[5],'','战技'))
 for(let id of [...a[9].split(','),...a[10].split(','),a[12]])if(+id>0){let t=eff[id]||'效果 '+id;x.mods.push(plain(t.split(/[： \n]/)[0],t,'武器效果'))}
 a[6].split(',').forEach((v,i)=>{if(+v>0)x.mods.push(plain(['力量','灵巧','智力','信仰','感应'][i],'补正 '+v+' · 需求 '+a[7].split(',')[i],'武器补正'))})
 }
}
function attach(list,s,k){
 let map=new Map(),dups=new Set()
 for(let l of s.split(/\r?\n/)){let a=l.split('\t');if(!k.includes(a[0])||a[0].length!==1||!dec.test(a[1]))continue
 let uid=a[0]+a[1];if(map.has(uid))dups.add(uid);map.set(uid,l)}
 for(let x of list)if(k.includes(x.k)){x.duplicate=dups.has(x.uid);x.rec=dups.has(x.uid)?null:map.get(x.uid);try{decorate(x)}catch{x.bad=true;x.mods=[]}}
}
function title(x){return names[x.key]||builtinNames[x.key]||x.en||(x.id==null?'非标准装备':'待匹配')+' #'+x.v}
function reset(){
 for(let id of ['tier','q','min','max','slot','affCount','assault'])$(id).value=''
 $('mode').selectedIndex=$('sort').selectedIndex=0;$('only').checked=false;$('best').value='';chips();draw()
}
function invalidate(){clearSale();sel.clear();$('error').textContent='';kind='';reset()}
function chips(){
 let tab=$('tabs');tab.replaceChildren()
 for(let k of ['',...Object.keys(cats),'unknown']){
 let n=rows.filter(x=>matchesKind(x,k)).length
 add(tab,'button',(k==='unknown'?'未识别':cats[k]||'已识别')+' '+n,kind===k?'on':'').onclick=()=>{kind=k;reset()}
 }
}
const exact=new Set(Object.values(db).map(f=>f[0]))
function affCount(x){
 if(x.bad)return null
 return x.k==='w'?x.mods.filter(m=>m.group==='武器效果').length:x.mods.length
}
function issue(x){
 if(x.id==null)return '编号未收录'
 if(x.duplicate)return '配方重复'
 if(!x.rec)return '缺少配方'
 if(x.mods.some(m=>m.bad))return '词条无法核对'
 return '底材或格式未收录'
}
function draw(){
 const pending=rows.filter(x=>x.bad)
 const reasons=new Map()
 for(const x of pending)reasons.set(issue(x),(reasons.get(issue(x))||0)+1)
 $('issues').textContent=[...reasons].map(([reason,n])=>reason+' '+n).join(' · ')
 const split=Object.keys(cats).map(k=>cats[k]+' '+pending.filter(x=>x.k===k).length)
 const stamp=files.inv?new Date(files.inv.date).toLocaleString():''
 $('summary').textContent=[identity,stamp,'已识别 '+(rows.length-pending.length),'未识别 '+pending.length+'（'+split.join(' / ')+'）','其他物品 '+otherCount+' 格',unsafe?'编号重复或格式异常':'',fresh?'':'本地预览'].filter(Boolean).join('　')
 let terms=$('q').value.trim().toLowerCase().split(/\s+/).filter(Boolean),all=$('mode').selectedIndex===1,lo=$('min').value,hi=$('max').value
 visible=[]
 for(let x of rows){
 if(!matchesKind(x,kind)||$('tier').value&&rar[x.r]!==$('tier').value||$('slot').value&&x.slot!==$('slot').value||$('best').value&&(x.k!=='p'||x.best!==($('best').value==='yes'))||$('only').checked&&!sel.has(x.uid))continue
 const f=$('affCount').value,n=affCount(x)
 if(f&&n!==Number(f))continue
 const assault=$('assault').value
 if(assault && (x.k!=='w'||x.strong!==(assault==='yes')))continue
 let common=[x.v,x.uid,x.en,title(x)].join(' ').toLowerCase()
 let hit=x.mods.slice()
 let check=(t,m)=>exact.has(t)?m.name===t:common.includes(t)||[m.name,m.desc,m.key].join(' ').toLowerCase().includes(t)
 if(terms.length){
 if(!(all?terms.every(t=>common.includes(t)||hit.some(m=>check(t,m))):terms.some(t=>common.includes(t)||hit.some(m=>check(t,m)))))continue
 hit=hit.filter(m=>terms.some(t=>check(t,m)))
 }

 let score=Math.max(-1,...hit.map(m=>m.roll??-1))
 if((lo!==''||hi!=='')&&(score<0||lo!==''&&score<+lo||hi!==''&&score>+hi))continue
 visible.push({x,score,hit})
 }
 visible.sort((a,b)=>[b.score-a.score,(a.score<0?101:a.score)-(b.score<0?101:b.score),b.x.r-a.x.r,(a.x.weight??999)-(b.x.weight??999),a.x.idx-b.x.idx][$('sort').selectedIndex]||a.x.idx-b.x.idx)
 limit=60;render()
}
function render(){
 $('sale').disabled=!saleToken||salePending||!sel.size
 $('count').textContent='匹配 '+visible.length+'　已选 '+sel.size+'（含隐藏）'
 let el=$('list');el.replaceChildren()
 for(let {x,hit} of visible.slice(0,limit)){
 let c=add(el,'article',''),b=add(c,'button',sel.has(x.uid)?'移出':'勾选')
 b.onclick=()=>{if(sel.has(x.uid))sel.delete(x.uid);else sel.add(x.uid);render()}
 add(c,'span',(x.dlc?'传说（幽影之地）':rar[x.r]||'待核对')+' · '+(x.slot||cats[x.k])+'　','r'+x.r)
 add(c,x.best?'em':'b',title(x)+(x.lv?' +'+x.lv:''))
 add(c,'p',(x.bad?issue(x):affCount(x)+' 条词条')+'　编号 '+x.v+'　'+(x.weight?'重量 '+x.weight:'')+(x.best?'　优质护甲':'')+(x.fixed?'　固定模板 · 无随机 Roll':x.bad?'　':''))
 if(isLocked(x))add(c,'strong','　已锁定　')
 if(x.rating)add(c,'small',x.rating)
 for(let m of x.mods){
 let line=add(c,'div','',hit.includes(m)&&($('q').value)?'hit':'')
 add(line,'span',(rar[m.tier]||'')+' '+m.name+'　','r'+m.tier)
 if(m.roll!=null)add(line,m.roll>80?'strong':'span',m.value)
 if(m.desc){add(line,'br','');add(line,'small',m.desc)}
 }
 add(add(c,'details',''),'summary','原始编号与配方').after(document.createTextNode(x.line+'　'+(x.rec||'')))
 }
 $('more').hidden=limit>=visible.length
}
function selected(){return rows.filter(x=>sel.has(x.uid))}
function download(name,body){
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('csv').onclick=()=>{if(sel.size)download('木箱清单.txt','\ufeff'+selected().map(x=>[x.v,cats[x.k],x.dlc?'传说（幽影之地）':rar[x.r]||'未知',title(x),x.mods.map(m=>m.name+' '+(m.value||m.desc||'')).join(' / ')].join('\t')).join('\r\n'))}
$('pick').onclick=()=>{for(let z of visible)sel.add(z.x.uid);draw()}
$('clear').onclick=()=>{sel.clear();$('only').checked=false;draw()}
$('reset').onclick=()=>{kind='';reset()}
$('more').onclick=()=>{limit+=60;render()}
for(let id of ['q','mode','slot','tier','min','max','sort','best','only','affCount','assault'])$(id).oninput=draw
function inventory(s,file){
 fresh=false;files={};rows=[];otherCount=0;identity='';unsafe=false;invalidate()
 let info=readInv(s);rows=info.out;otherCount=info.other;unsafe=info.bad;invDate=file.lastModified;files.inv={name:file.name,date:invDate,other:otherCount};fresh=true
 for(let x of rows)decorate(x)
 invalidate()
}
function importRecords(data){
 if(!fresh)throw Error('先导入当前 F9 库存。')
 let tmp={...files},inputs=new Set()
 for(let [f,s] of data){
 let m=f.name.match(/^(items|ashes)_(\d+)(?:\(\d+\))?\.txt$/i)
 if(!m)throw Error('请选择 items_数字.txt 或 ashes_数字.txt。')
 let key=m[1].toLowerCase()
 if(inputs.has(key))throw Error('一次只能选一个角色的配方。');inputs.add(key)
 tmp[key]={name:f.name,date:f.lastModified,slot:m[2],who:s.match(/^name\t([^\r\n]+)/m)?.[1]||''}
 }
 if(tmp.items&&tmp.ashes&&(tmp.items.slot!==tmp.ashes.slot||tmp.items.who!==tmp.ashes.who))throw Error('两个文件的角色不一致。请重新导入 F9 再选配方。')
 files=tmp;identity=identity||tmp.items?.who||tmp.ashes?.who||identity
 for(let [f,s] of data)attach(rows,s,/^items/i.test(f.name)?'wpa':'c')
 invalidate()
}
for(let id of ['inv','recipes','defs'])$(id).onchange=async e=>{
 let fs=Array.from(e.target.files);e.target.value='';if(!fs.length)return
 $('error').textContent='';
 try{
 let data=await Promise.all(fs.map(async f=>[f,await f.text()]))
 if(id==='inv'){rateArmor([]);loadDump(data[0][1],fs[0])}
 if(id==='recipes')importRecords(data)
 if(id==='defs'){
 clearSale()
 rateArmor(data.flatMap(([,s])=>s.split('\n').map(l=>l.trim().split('\t'))));for(const x of rows)decorate(x)
 for(let [,s] of data)for(let line of s.split(/\r?\n/)){
 let v=line.split('\t'),k=({pbase:'p',wbase:'w',kind:'c'})[v[0]]
 if(!k)continue
 let name=v[k==='p'?3:5],n=v[k==='c'?1:2]
 if(name&&dec.test(n))names[k+n]=name.replace(/<[^>]*>/g,'')
 }
 draw()
 }
 }catch(err){$('error').textContent=err.message;if(id==='recipes'){fresh=false;invalidate();$('error').textContent=err.message+' 请重新导入库存。'}}
}
const key='Darkforge_chest_only_022'
$('save').onclick=()=>{try{if(!rows.length)return;localStorage.setItem(key,JSON.stringify({rows:rows.map(x=>({...x,mods:[]})),names,files}));$('error').textContent='仅木箱快照已保存。'}catch{$('error').textContent='本地存储不可用或已满。'}}
$('load').onclick=()=>{try{let obj=JSON.parse(localStorage.getItem(key));if(!obj)throw Error();fresh=false;rows=obj.rows;names=obj.names||{};files=obj.files;otherCount=files.inv?.other||0;identity='本地快照';unsafe=false;rateArmor([]);for(let x of rows)decorate(x);invalidate()}catch{$('error').textContent='未能读取快照。'}}
$('wipe').onclick=()=>{localStorage.removeItem(key);$('error').textContent='已清除另存的快照，不影响游戏。'}

function rateArmor(bases) {
  ratings.clear()
  const pool = bases.filter(b => b.length===7 && b[0]==='pbase' && dec.test(b[2]) &&
    Number.isFinite(+b[5]) && Number.isFinite(+b[6]))
  for (const b of pool) {
    const peers=pool.filter(p=>p[1]===b[1] && Math.abs(+p[5]-b[5])<=1.000001)
    const rank=1+peers.filter(p=>+p[6]>+b[6]).length
    const best=peers.length<5 ? null : rank<=Math.ceil(peers.length/5)
    const label='基础平均减伤 '+b[6]+'% · '+(peers.length<5?'样本不足':('同组第 '+rank+' / '+peers.length))
    ratings.set(b[2],{best,label})
  }
  $('best').disabled=false
  $('best').parentElement.title=ratings.size?'按八项平均减伤排名':'使用内置的 0.10.22 底材推荐名单'
  $('ratingMode').textContent=ratings.size?'优质护甲（减伤排名）':'优质护甲（内置推荐）'
}
function loadDump(text,file,records=[],profile='') {
  const s=text.replace(/\r/g,'')
  inventory(s,file)
  if(s.includes('## vault-')) {
    const m=s.match(/^## vault-v1\t([01])\t(\d+)\t([^\t\n]+)\n## items\n([\s\S]*?)^## ashes\n([\s\S]*?)^## end-vault\n?(?![\s\S])/m)
    if(!m)throw Error('角色还没就绪或快照不完整。请进入游戏世界，稍等后重新按 F9。')
    profile=(m[1]==='1'?'联机':'单机')+' · 槽 '+m[2]+' · '+m[3]
    records=['items','ashes'].map((key,i)=>{
      const data=m[4+i]
      if(data.match(/^name\t(.+)$/m)?.[1]!==m[3])throw Error('角色信息不一致，请重新按 F9。')
      return [{name:key+'_'+m[2]+'.txt',lastModified:file.lastModified},data]
    })
  }
  identity=profile
  if(records.length)importRecords(records)
}
function receiveInventory(msg) {
  clearSale()
  const select=$('profile')
  select.replaceChildren()
  select.hidden=true
  try {
    if(msg.error)throw Error(msg.error)
    rateArmor(msg.bases||[])
    if(msg.profiles?.length>1){
      select.hidden=false
      add(select,'option','选择角色').value=''
      for(const label of msg.profiles)add(select,'option',label).value=label
      select.value=msg.profile||''
    }
    loadDump(msg.text,{name:'inventory.txt',lastModified:msg.date},msg.records,msg.profile)
    bindSale(msg.text)
    if(msg.profiles)$('error').textContent=msg.profile?'旧版库存，请核对角色和配方时间。':
      (select.hidden?'未找到角色记录，请手动导入。':'旧版库存没有角色信息，请在上方选择角色。')
  } catch(err) {
    rows=[];files={};fresh=false;unsafe=false;identity='';otherCount=0;invalidate()
    $('summary').textContent='未加载库存'
    $('error').textContent=err.message
  }
}
function refresh(){
  if(location.protocol!=='file:' && parent.bridge?.live)
    parent.bridge.post('vaultInventory',{profile:$('profile').value})
  else $('inv').click()
}
$('profile').onchange=refresh
$('read').onclick=refresh
rateArmor([])
document.addEventListener('keydown',e=>{
  if(!$('saleReview').open && e.key==='Escape' && parent!==window && location.protocol!=='file:')parent.document.getElementById('vaultPanel').close()
})
