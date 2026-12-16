// 只允许通过宿主读取的单机快照提交。手动文件与本地快照只读。
let saleToken='', saleLocks=new Set(), salePending=false
function rawId(x){return x.v+'wpa'.indexOf(x.k)*0x10000000}
function isLocked(x){
  const id=rawId(x)
  return saleLocks.has(x.k==='w'?id-id%100:id)
}
function clearSale(){
  saleToken=''
  saleLocks.clear()
  $('saleNote').textContent=''
  $('sale').disabled=true
  if($('saleReview').open)$('saleReview').close()
}
function bindSale(text){
  const token=text.match(/^## sale-v1\t([0-9]+-[0-9]+)\r?\n/)?.[1]
  if(!token||location.protocol==='file:'||!parent.bridge?.live||!/^## vault-v1\t0\t/m.test(text)||!fresh||unsafe){
    $('saleNote').textContent='仅预览。出售需要新版单机 F9 快照。'
    return
  }
  saleToken=token
  saleLocks=new Set([...text.matchAll(/^locked\t(\d+)\r?$/gm)].map(m=>+m[1]))
  render()
}
function saleGroups(){
  const items=selected()
  const eligible=items.filter(x=>'wpa'.includes(x.k)&&!x.bad&&x.rec&&x.id!=null&&x.id<2147483648&&!x.fixed)
  return {items,eligible,locked:eligible.filter(isLocked),normal:eligible.filter(x=>!isLocked(x))}
}
function reviewSale(){
  const {items,eligible,locked,normal}=saleGroups()
  const dialog=$('saleReview')
  const list=$('saleList')
  list.replaceChildren()
  const hidden=items.filter(x=>!visible.some(v=>v.x===x)).length
  $('saleSummary').textContent=identity+' · 已选 '+items.length+'（含当前筛选外 '+hidden+'） · 可提交 '+eligible.length+' · 排除 '+(items.length-eligible.length)
  for(const [label,group] of [['锁定装备',locked],['普通出售',normal],['不出售（骨灰、特殊编号、固定模板或未识别）',items.filter(x=>!eligible.includes(x))]]){
    if(!group.length)continue
    add(list,'b',label+' · '+group.length)
    for(const x of group)add(list,'div',title(x)+'　#'+x.v+'　'+x.mods.map(m=>m.name).join(' / '))
  }
  $('saleNormal').disabled=!normal.length
  $('saleNormal').textContent='仅提交未锁定的 '+normal.length+' 件'
  $('saleAll').hidden=!locked.length
  $('saleAll').textContent='包含 '+locked.length+' 件锁定装备…'
  $('saleButtons').hidden=false
  $('saleWarning').hidden=true
  $('saleAll').onclick=()=>{
    $('saleButtons').hidden=true
    $('saleWarning').hidden=false
    $('saleConfirm').textContent='确认包含锁定装备，共 '+eligible.length+' 件'
  }
  function send(include){
    if(!saleToken||salePending)return
    const chosen=include?eligible:normal
    if(!chosen.length)return
    const msg={token:saleToken,ids:chosen.map(rawId),locked:include?locked.map(rawId):[]}
    dialog.close()
    salePending=true
    $('sale').disabled=true
    $('saleNote').textContent='正在提交…'
    parent.bridge.post('vaultSale',msg)
  }
  $('saleNormal').onclick=()=>send(false)
  $('saleConfirm').onclick=()=>send(true)
  dialog.showModal()
}
function saleResult(msg){
  salePending=false
  if(msg.ok)saleToken=''
  $('saleNote').textContent=msg.message
  render()
}
$('sale').onclick=reviewSale
$('saleClose').onclick=()=>$('saleReview').close()
