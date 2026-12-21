const url=p=>new URL(p,import.meta.url).href
function script(path,key){
 if(window[key])return Promise.resolve()
 return new Promise((ok,no)=>{const s=document.createElement('script');s.src=url(path);s.onload=ok;s.onerror=no;document.head.append(s)})
}
export async function inspect(file){
 const img=new Image(),link=URL.createObjectURL(file)
 try{img.src=link;await img.decode()}finally{URL.revokeObjectURL(link)}
 const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true})
 const scale=Math.min(1,2400/Math.max(img.width,img.height))
 c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale)
 ctx.drawImage(img,0,0,c.width,c.height)
 let key='',page=''
 try{
  await script('qr.js','jsQR')
  const a=ctx.getImageData(0,0,c.width,c.height)
  const qr=jsQR(a.data,c.width,c.height,{inversionAttempts:'dontInvert'})||jsQR(a.data,c.width,c.height)
  key=qr?.data.match(/(?:^|\D)(\d{44})(?:\D|$)/)?.[1]||''
  if(key&&/^https?:$/.test(new URL(qr.data).protocol)&&new URL(qr.data).hostname.endsWith('.gov.br'))page=qr.data
 }catch{}
 return {canvas:c,key,page}
}
function clearPaper(src){
 // Locate the broad light region, keeping margins for product codes and totals.
 const W=src.width,H=src.height,px=src.getContext('2d').getImageData(0,0,W,H).data
 const xs=new Uint32Array(W),ys=new Uint32Array(H)
 for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i+=4){
  if(px[i+1]>165&&Math.abs(px[i]-px[i+2])<55){xs[x]++;ys[y]++}
 }
 function limits(a,k){
  const m=Math.round(a.length*.022)
  let l=a.findIndex(n=>n>k*.24),r=a.length-1
  while(r>l&&a[r]<k*.24)r--
  if(l<0||r-l<a.length*.32)return [0,a.length]
  return [Math.max(0,l-m),Math.min(a.length,r+m)]
 }
 const [l,r]=limits(xs,H),[t,b]=limits(ys,W)
 const c=document.createElement('canvas'),K=Math.min(2.5,2600/(b-t),1700/(r-l))
 const w=c.width=Math.round((r-l)*K),h=c.height=Math.round((b-t)*K)
 const ctx=c.getContext('2d',{willReadFrequently:true})
 ctx.drawImage(src,l,t,r-l,b-t,0,0,w,h)
 const raw=ctx.getImageData(0,0,w,h),a=raw.data
 const sat=new Float64Array((w+1)*(h+1)),stride=w+1
 for(let y=0;y<h;y++){
  let sum=0
  for(let x=0;x<w;x++){sum+=a[(y*w+x)*4+1];sat[(y+1)*stride+x+1]=sat[y*stride+x+1]+sum}
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const x1=Math.max(0,x-18),x2=Math.min(w,x+19),y1=Math.max(0,y-18),y2=Math.min(h,y+19)
  const mean=(sat[y2*stride+x2]+sat[y1*stride+x1]-sat[y2*stride+x1]-sat[y1*stride+x2])/((x2-x1)*(y2-y1))
  const n=(y*w+x)*4,delta=a[n+1]-mean
  a[n]=a[n+1]=a[n+2]=mean<85?255:Math.max(0,Math.min(255,255+(delta+7)*5))
 }
 ctx.putImageData(raw,0,0)
 return c
}
export async function read(canvas,progress){
 await script('tesseract.min.js','Tesseract')
 let worker,timer,abandoned=false
 const run=async()=>{
  worker=await Tesseract.createWorker('por',1,{workerPath:url('worker.min.js'),workerBlobURL:false,corePath:url('core.js'),langPath:url('.').slice(0,-1),cacheMethod:'none',logger:m=>{if(m.status==='recognizing text')progress(m.progress)}})
  if(abandoned){worker.terminate();return}
  await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'})
  return (await worker.recognize(clearPaper(canvas))).data.text
 }
 try{return await Promise.race([run(),new Promise((_,fail)=>{timer=setTimeout(()=>fail(new Error('Tempo de leitura esgotado')),90000)})])}
 finally{abandoned=true;clearTimeout(timer);worker?.terminate()}
}
export function num(v){return Number(String(v).replace(/\s/g,'').replace(/R\$/i,'').replace(/\.(?=\d{3},)/g,'').replace(',','.'))}
export function parse(text){
 const lines=text.split(/\n/).map(l=>l.trim().replace(/\s+/g,' ')).filter(Boolean)
 const dt=text.match(/\b([0-3]\d)[/.-]([01]\d)[/.-](20\d\d)\b/)
 const store=lines.slice(0,12).find(l=>/(supermerc|mercad|atacad|hortifr|padaria|com[eé]rcio|aliment|carone|extrabom|carrefour)/i.test(l))||''
 const out={store,date:dt?dt[3]+'-'+dt[2]+'-'+dt[1]:'',items:[],total:0}
 let end=false
 for(let j=0;j<lines.length;j++){
  let line=lines[j].replace(/(\d)[.,]\s+(\d)/g,'$1,$2')
  if(/(descr|qtd|qtde|c[oó]d\b|unid)/i.test(line)&&!/total de itens/i.test(line)&&!/[0-9][,.]\d{2}\s*$/.test(line))continue
  if(/(?:^|\s)(?:valor\s*(?:total|a pagar)|total\s*(?:da nota|r\$)|(?:qtd\.?\s*)?total de itens|forma de pag)/i.test(line)){ // OCR often puts junk before these
   end=true
   const value=line.match(/(\d[\d.]*[,.]\d{2})\s*$/)
   if(value&&!/itens/i.test(line))out.total=Math.round(num(value[1])*100)
  }
  if(end)continue
  if(/desconto/i.test(line)&&out.items.length){
   const discount=line.match(/(\d+[,.]\d\d)\s*$/)
   if(discount){const item=out.items.at(-1);item.sale='Sim';item.cost-=Math.round(num(discount[1])*100)}
   continue
  }
  if(!/[,.]\d\d$/.test(line)&&/^\d/.test(line)&&/^\d+(?:[.,]\d+)?\s*(?:kg|un|pc|pt|fr|lt|cx)/i.test(lines[j+1]||''))line+=' '+lines[++j]
  // Tolerates OCR noise: any unit (TP, BJ, PO…), '|' read for 1, junk after the x and a garbled line total.
  const m=line.match(/^(.*?)\s+(\d+(?:[.,]\d{1,4})?|[|Il](?=\s))\s*(?:([a-zç]{1,3})\s*[xX×*][a-z]?|([a-zç]{1,3})\b(?=\s*\d+[,.]\d)|[xX×*][a-z]?)\s*(?:R\$\s*)?(\d+[,.]\d{1,4}|\d{3,4})\b\s*(?:[=—-]|R\$)?\s*(\d+[.,]\d{2}\b)?.*$/i)
  if(!m)continue
  const raw=m[1].replace(/^(?:[^\sA-Za-zÀ-ú]+\s*|\S*\d\S*\s+|\S{1,2}\s+(?=\S*\d))+/,'').trim()
  if(!raw)continue
  const qty=/^\d/.test(m[2])?num(m[2]):1,rate=num(m[5].replace(/^(\d+)(\d\d)$/,'$1,$2'))
  out.items.push({raw,qty,unit:unitOf(m[3]||m[4]),cost:Math.round((m[6]?num(m[6]):qty*rate)*100),rate,sale:'Não sei'})
 }
 return out
}
const unitOf=u=>({KG:'kg',KA:'kg',KQ:'kg',G:'g',L:'L',LT:'L',ML:'ml'})[(u||'').toUpperCase()]||'un'
// NFC-e XML (downloaded from the SEFAZ portal): exact values, no OCR.
export function parseXml(xml){
 const get=(s,t)=>(s.match(new RegExp('<'+t+'\\b[^>]*>([^<]*)</'+t+'>'))?.[1]||'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").trim()
 if(!/<infNFe\b/.test(xml))throw Error('Arquivo não é um XML de NFC-e')
 const items=[...xml.matchAll(/<det\b[\s\S]*?<\/det>/g)].map(([d])=>{
  const qty=Number(get(d,'qCom')),cost=Math.round((Number(get(d,'vProd'))-Number(get(d,'vDesc')||0))*100)
  return {raw:get(d,'xProd'),qty,unit:unitOf(get(d,'uCom')),cost,rate:Number(get(d,'vUnCom')),sale:Number(get(d,'vDesc'))>0?'Sim':'Não sei'}
 }).filter(i=>i.raw&&i.qty>0&&i.cost>=0)
 const emit=xml.match(/<emit\b[\s\S]*?<\/emit>/)?.[0]||''
 return {store:get(emit,'xFant')||get(emit,'xNome'),date:(get(xml,'dhEmi')||get(xml,'dEmi')).slice(0,10),items,total:Math.round(Number(get(xml,'vNF'))*100),fiscal:xml.match(/<infNFe\b[^>]*Id="NFe(\d{44})"/)?.[1]||''}
}
