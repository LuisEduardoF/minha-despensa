const request=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
let db
export async function openDB(){
 const op=indexedDB.open('minha-despensa',1)
 op.onupgradeneeded=()=>{op.result.createObjectStore('ledger');op.result.createObjectStore('photos')}
 db=await request(op)
 db.onversionchange=()=>db.close()
 return load()
}
export async function load(){return await request(db.transaction('ledger').objectStore('ledger').get('book'))||{revision:0,receipts:[]}}
export function photo(id){return request(db.transaction('photos').objectStore('photos').get(id))}
export async function commit(book,files=[],remove=[]){
 const t=db.transaction(['ledger','photos'],'readwrite')
 const ledger=t.objectStore('ledger'),pics=t.objectStore('photos')
 return new Promise((ok,no)=>{
  let conflict=false
  t.onabort=()=>no(new Error(conflict?'Os dados mudaram em outra aba. Recarregue antes de continuar.':'Falha ao gravar. Confira o espaço livre e faça um backup.'))
  t.oncomplete=()=>{book.revision++;ok(book)}
  const r=ledger.get('book')
  r.onsuccess=()=>{
   if((r.result?.revision||0)!==book.revision){conflict=true;t.abort();return}
   files.forEach(([id,blob])=>pics.put(blob,id))
   remove.forEach(id=>pics.delete(id))
   ledger.put({...book,revision:book.revision+1},'book')
  }
 })
}
const dataURL=blob=>new Promise((ok,no)=>{const f=new FileReader();f.onerror=()=>no(f.error);f.onload=()=>ok(f.result);f.readAsDataURL(blob)})
export async function backup(book){
 const receipts=[]
 for(const r of book.receipts){
  const pic=r.hasPhoto&&await photo(r.id)
  if(r.hasPhoto&&!pic)throw Error('Não foi possível ler uma foto.')
  receipts.push({...r,image:pic?await dataURL(pic):null})
 }
 return new Blob([JSON.stringify({format:'despensa-1',receipts})],{type:'application/json'})
}
export const units=['un','kg','g','L','ml']
export const norm=v=>v.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ')
export const base=u=>({g:'kg',ml:'L'})[u]||u
export const factor=u=>u==='g'||u==='ml'?1000:1
export const key=i=>norm(i.name)+'|'+base(i.unit)
export const unitPrice=i=>i.rate*factor(i.unit)
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
export const dateOK=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&d>='2000-01-01'&&d<=today()&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d)
export const total=r=>r.items.reduce((a,i)=>a+i.cost,0)
export function duplicate(rs,r){return rs.some(x=>x.id===r.id||(r.fiscal&&r.fiscal===x.fiscal)||(r.hash&&r.hash===x.hash))}
export function validate(r){
 const str=(x,max=160)=>typeof x==='string'&&x.trim().length>0&&x.length<=max
 if(!str(r.id,90)||!str(r.store)||!dateOK(r.date)||!Array.isArray(r.items)||!r.items.length||r.items.length>3000||typeof r.hasPhoto!=='boolean')throw Error('Confira supermercado, data e produtos.')
 if((r.hash&&!/^[0-9a-f]{64}$/.test(r.hash))||(r.fiscal&&!/^\d{44}$/.test(r.fiscal)))throw Error('Identificador inválido.')
 for(const [n,i] of r.items.entries()){
  if(!str(i.name)||!str(i.raw)||!str(i.cat,64)||!units.includes(i.unit)||!['Sim','Não','Não sei'].includes(i.sale)||
   !Number.isFinite(i.qty)||i.qty<=0||i.qty>1e6||!Number.isInteger(i.cost)||i.cost<0||i.cost>1e10||!Number.isFinite(i.rate)||i.rate<0||Math.abs(i.rate*i.qty*100-i.cost)>1.01||
   !Number.isFinite(i.left)||!Number.isFinite(i.waste)||i.left<0||i.waste<0||i.left+i.waste>1.0000001||
   (i.left<1&&(!dateOK(i.updated)||i.updated<r.date)))throw Error('Revise a quantidade, o nome e o valor do item '+(n+1)+'.')
 }
}
export async function decode(file,book){
 const data=JSON.parse(await file.text())
 if(data.format!=='despensa-1'||!Array.isArray(data.receipts))throw Error('Use um arquivo de backup da Minha despensa.')
 const batch=[],files=[]
 for(const rec of data.receipts){
  const {image,...r}=rec
  validate(r)
  if(duplicate(book.receipts,r)||duplicate(batch,r))continue
  if(r.hasPhoto){
   if(typeof image!=='string'||!/^data:image\/(jpeg|png|webp|heic|heif|gif|avif|jpg);base64,/.test(image))throw Error('Foto incompatível no arquivo.')
   files.push([r.id,await (await fetch(image)).blob()])
  }
  batch.push(r)
 }
 return {batch,files}
}
export function products(receipts){
 const map=new Map()
 for(const r of receipts)r.items.forEach((i,j)=>{
  const k=key(i)
  if(!map.has(k))map.set(k,{name:i.name,cat:i.cat,unit:base(i.unit),lines:[],qty:0,value:0})
  const p=map.get(k)
  p.lines.push({r,i,j});p.qty+=i.qty*i.left/factor(i.unit);p.value+=Math.round(i.cost*i.left)
 })
 for(const p of map.values())p.lines.sort((a,b)=>b.r.date.localeCompare(a.r.date))
 return Array.from(map.values()).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
}
// Compute observed days as the union of intervals to avoid double-counting overlapping lots.
export function forecast(p){
 let used=0,days=0,end=0
 const day=86400000
 const intervals=[]
 for(const {i,r} of p.lines){
  const taken=i.qty*(1-i.left-i.waste)/factor(i.unit)
  if(taken<=1e-9||!i.updated)continue
  used+=taken
  intervals.push([Date.parse(r.date),Date.parse(i.updated)])
 }
 for(const [a,b] of intervals.sort((a,b)=>a[0]-b[0])){
  days+=Math.max(0,b-Math.max(a,end))/day;end=Math.max(b,end)
 }
 if(!p.qty)return {text:'Sem estoque',detail:days?'Consumo médio de '+pretty(used/days)+' '+p.unit+' por dia.':'Nenhum saldo disponível.'}
 if(!days||!used)return {text:'Sem previsão',detail:'Registre uma baixa após o dia da compra para estimar a duração.'}
 const start=Math.max(end,...p.lines.filter(l=>l.i.left>0).map(l=>Date.parse(l.r.date)))
 const n=Math.ceil(p.qty*days/used-1e-9)
 if(n>3650)return {text:'Sem previsão',detail:'Ainda há poucos dados de consumo.'}
 const date=new Date(start+n*day).toISOString().slice(0,10)
 return {text:(date<today()?'Rever saldo · ':'Previsão · ')+short(date),detail:'Estimativa com base em '+pretty(used)+' '+p.unit+' consumidos em '+days+(days===1?' dia.':' dias.')+' Descartes ficam de fora.'}
}
export const pretty=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:4})
export const short=d=>d.split('-').reverse().join('/')
