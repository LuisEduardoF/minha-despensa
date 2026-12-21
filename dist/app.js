import {openDB,load,commit,photo,backup,decode,validate,key,base,factor,total,units,today,dateOK,duplicate,products,forecast,pretty,short,norm,unitPrice} from './db.js'
import {inspect,read,num,parse,parseXml} from './reader.js'
import {tidy} from './names.js'
import {DEFAULT_MODEL,ask,guess,chatPrompt} from './ai.js'
const $=s=>document.querySelector(s), screenEl=$('#screen'), modal=$('#modal')
const html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const cash=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}), money=c=>cash(c/100)
const format=c=>(c/100).toFixed(2).replace('.',',')
const paths={photo:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0',gallery:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M14 8h1',receipt:'M5 2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2-3 2zM8 9h8m-8 5h6',edit:'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',safe:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3M12 14v3',plus:'M12 4v16M4 12h16'}
const icon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>'
const btn=(action,label,cls='',idx='')=>'<button type="button" class="'+cls+'" data-action="'+action+'" data-id="'+idx+'">'+label+'</button>'
const field=(label,id,v='',attr='')=>'<label>'+label+'<input id="'+id+'" value="'+html(v)+'" '+attr+'></label>'
const opts=(arr,s)=>arr.map(x=>'<option '+(x===s?'selected':'')+'>'+html(x)+'</option>').join('')
const categories=['Hortifruti','Laticínios','Padaria','Bebidas','Carnes','Mercearia','Doces','Congelados','Higiene','Limpeza','Outros']
const emoji=c=>['🥒','🥛','🥖','🥤','🥩','🍚','🍬','🧊','🧴','🧽'][categories.indexOf(c)]||'📦'
let book,list=[],tab=0,selected=0,piece=0,query='',link='',draft=null,job=0,timer,working=false
const rs=()=>book.receipts
const labels=['Notas','Estoque','Preços']
function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,4200)}
// Optional laptop server (see server/): reads photos and keeps receipts; the app works the same without it.
const server=()=>localStorage.getItem('server')||''
let learned={},namesReady=Promise.resolve()
async function laptop(path,init={}){
 const r=await fetch(server()+path,{...init,signal:AbortSignal.timeout(init.body instanceof Blob?120000:8000)}).catch(()=>{throw Error('Não consegui falar com o notebook. Ele está ligado, com o servidor aberto e no Tailscale?')})
 if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'Notebook respondeu '+r.status)
 return r.json()
}
// Optional assistant (see ai.js): the OpenRouter key never leaves this device except to OpenRouter.
const aiKey=()=>localStorage.getItem('ai_key')||'', aiModel=()=>localStorage.getItem('ai_model')||DEFAULT_MODEL
let guessed={},chat=[] // guessed: norm(raw) -> {name,cat}, or null while asked/unanswered
const suggest=raw=>(learned[norm(raw||'')]||guessed[norm(raw||'')]?.name||tidy(raw)).slice(0,160)
const sendReceipt=r=>laptop('/receipts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(r)})
function warn(msg){
 const el=modal.open?modal.querySelector('.error'):(draft?$('#draftError'):null)
 if(el){el.textContent=msg;el.hidden=false;el.scrollIntoView({block:'nearest'})}else toast(msg)
}
async function safe(fn){try{await fn()}catch(e){warn(e.message||'Não foi possível completar a operação.')}}
function revoke(){if(link)URL.revokeObjectURL(link);link=''}
function dialog(title,content){
 modal.innerHTML='<div class="dhead row"><h2>'+html(title)+'</h2><button aria-label="Fechar" class="soft" data-action="close">×</button></div><div class="inside stack">'+content+'<div role="alert" hidden class="bad error"></div></div>'
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
modal.onclose=()=>{if(!draft)revoke()}
$('#data').innerHTML=icon('safe')+'Meus dados'
$('#data').onclick=()=>dialog('Meus dados','<div class="hint"><b>Banco pessoal neste navegador</b><small>'+rs().length+' nota(s) · '+list.length+' produto(s) · '+rs().filter(r=>r.hasPhoto).length+' foto(s)</small></div><p>Os dados ficam neste dispositivo. Não há sincronização automática. Limpar os dados do site ou usar uma janela privada pode apagar suas compras.</p>'+btn('export','Baixar backup completo','primary')+btn('import','Importar notas ou backup')+'<details'+(server()?' open':'')+'><summary>Notebook (Tailscale)</summary>'+field('Endereço do servidor','server',server(),'type="url" placeholder="https://notebook.seu-tailnet.ts.net" inputmode="url"')+'<small>Com o notebook ligado, as fotos são lidas nele e as notas salvas são enviadas ao banco dele. Sem ele, tudo continua neste aparelho.</small>'+btn('server','Salvar e testar')+btn('push','Enviar todas as notas ao notebook')+'</details>'+'<details'+(aiKey()?' open':'')+'><summary>Assistente (OpenRouter)</summary>'+field('Chave da API','aikey',aiKey(),'type="password" autocomplete="off" placeholder="sk-or-…"')+field('Modelo','aimodel',aiModel(),'placeholder="'+DEFAULT_MODEL+'" autocapitalize="off" spellcheck="false"')+'<small>Sugere nomes e categorias nas notas novas e responde perguntas sobre receitas, estoque, preços e gastos. A chave fica só neste aparelho e não entra no backup. Defina um limite de gastos para ela no OpenRouter.</small>'+btn('ai','Salvar e testar')+'</details>'+'<small>O arquivo inclui as fotos e os dados das compras, sem senha. Guarde-o em local seguro. A importação adiciona notas novas e mantém as já cadastradas.</small><details><summary>Como usar no celular</summary><p>Abra o site no navegador do celular com sua conta. No Safari, use Compartilhar e Adicionar à Tela de Início. No Chrome, procure Instalar aplicativo ou Adicionar à tela inicial. Abra pelo ícone antes de importar os dados.</p></details>')
function hero(t,big,sub){return '<div class="hero h'+tab+'"><div><span>'+html(t)+'</span><strong>'+html(big)+'</strong><small>'+html(sub)+'</small></div><img alt="" src="art'+tab+'.svg"></div>'}
const panel=x=>'<section class="panel stack">'+x+'</section>'
const empty=(title,help)=>'<div class="empty"><div class="mark">'+icon('receipt')+'</div><h3>'+title+'</h3><p class="muted">'+help+'</p></div>'
function render(){
 list=products(rs())
 document.querySelectorAll('nav button').forEach((b,n)=>b.setAttribute('aria-current',n===tab?'page':'false'))
 $('#assist').hidden=!aiKey()||!!draft // would cover the Save button on a draft
 if(draft){drawDraft();return}
 const month=rs().filter(r=>r.date.slice(0,7)===today().slice(0,7))
 let a,b
 if(!tab){
  a=hero('Compras do mês',money(month.reduce((n,r)=>n+total(r),0)),month.length===1?'1 nota neste mês':month.length+' notas neste mês')+
  panel('<h2>Nova nota fiscal</h2>'+btn('camera',icon('photo')+'Fotografar nota','primary')+'<div class="two">'+btn('gallery',icon('gallery')+'Galeria')+btn('manual',icon('plus')+'Manual')+'</div>'+btn('xml',icon('receipt')+'Importar XML da nota','soft')+'<small>A leitura acontece no seu aparelho. Confira os itens antes de salvar.</small>')
  b=panel('<div class="row"><h2>Notas salvas</h2><small>'+rs().length+' no total</small></div>'+(rs().length?'<div>'+rs().map((r,j)=>btn('receipt','<span class="mark">'+icon(r.hasPhoto?'photo':'receipt')+'</span><span class="grow"><b>'+html(r.store)+'</b><small>'+short(r.date)+' · '+r.items.length+' ite'+(r.items.length===1?'m':'ns')+'</small></span><b class="price">'+money(total(r))+'</b>','line',j)).join('')+'</div>':empty('Sua primeira compra','Fotografe uma nota ou importe um backup para começar a acompanhar preços e quantidades.')+btn('import','Importar backup','soft')))
 }else{
  const stock=tab===1
  let value=0,waste=0,spent=0
  for(const p of list){value+=p.value;for(const {i} of p.lines){spent+=i.cost;waste+=Math.min(i.cost-Math.round(i.left*i.cost),Math.round(i.waste*i.cost))}}
  const stores=new Set(rs().map(r=>norm(r.store))).size
  a=stock?hero('Em estoque',money(value),list.filter(p=>p.qty>0).length+' de '+list.length+' produtos com saldo')+panel('<div class="two"><div><small>Consumo estimado</small><h3>'+money(spent-value-waste)+'</h3></div><div><small>Descarte</small><h3>'+money(waste)+'</h3></div></div><small>Desde a primeira nota registrada</small>'):hero('Histórico de preços',list.length+' produto'+(list.length===1?'':'s'),stores+' supermercado'+(stores===1?'':'s'))+panel('<h3>Comparar na loja</h3><p class="muted">Selecione um produto e digite o preço da prateleira. A comparação usa o valor pago por kg, litro ou unidade.</p>')
  b=panel('<h2>'+(stock?'Meu estoque':'Preços por produto')+'</h2>'+(list.length?'<input type="search" id="query" placeholder="Buscar produto ou categoria" aria-label="Buscar produto ou categoria" value="'+html(query)+'"><div id="products"></div>':empty('Nenhuma compra registrada','Os produtos aparecem aqui assim que você salva uma nota.')+btn('notes','Cadastrar nota','primary')))
 }
 screenEl.innerHTML='<div class="grid"><div class="stack">'+a+'</div><div class="stack">'+b+'</div></div>'
 if(tab&&list.length)rows()
}
function rows(){
 $('#products').innerHTML=list.map((p,j)=>{
  if(!norm(p.name+' '+p.cat).includes(norm(query)))return ''
  const stock=tab===1,l=p.lines[0],pred=stock?forecast(p):null
  return btn(stock?'stock':'prices','<span class="mark">'+emoji(p.cat)+'</span><span class="grow"><b>'+html(p.name)+'</b><small>'+html(stock?p.cat:l.r.store)+'</small>'+(stock&&pred.text!=='Sem previsão'?'<small class="green">'+pred.text+'</small>':'')+'</span><span class="price"><b>'+(stock?pretty(p.qty)+' '+p.unit:cash(unitPrice(l.i)))+'</b><small>'+(stock?money(p.value):'por '+p.unit)+'</small></span>','line',j)
 }).join('')||'<p class="muted">Nenhum produto encontrado.</p>'
}
async function write(next,files,remove){
 next.receipts.sort((a,b)=>b.date.localeCompare(a.date))
 book=await commit(next,files,remove)
 if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{})
 list=products(rs())
}
const copy=()=>structuredClone(book)
function navigate(n){
 if(draft&&!confirm('Sair sem salvar esta nota?'))return
 draft=null;job++;tab=n;query='';revoke();render();window.scrollTo(0,0)
}
function stock(){
 const p=list[selected],l=p.lines[piece],{i,r}=l,f=forecast(p)
 dialog(p.name,'<div class="row"><span class="grow">'+html(p.cat)+'</span>'+btn('edit',icon('edit')+'Editar','plain')+'</div><div class="hint"><small>Saldo total · '+money(p.value)+'</small><h2>'+pretty(p.qty)+' '+p.unit+'</h2><b>'+f.text+'</b><small>'+f.detail+'</small></div>'+
 '<label>Compra<select id="piece">'+p.lines.map(({r,i},j)=>'<option value="'+j+'" '+(j===piece?'selected':'')+'>'+short(r.date)+' · '+html(r.store)+' · '+pretty(i.qty)+' '+i.unit+' · '+(j+1)+'</option>').join('')+'</select></label>'+
 '<div class="row"><h3>Quanto sobrou?</h3><small>De '+pretty(i.qty)+' '+i.unit+'</small></div><div class="seg">'+['Acabou','¼','½','¾','Tudo'].map((t,n)=>btn('fraction',t,Math.abs(i.left-n/4)<1e-8?'selected':'',n)).join('')+'</div>'+
 '<div class="two">'+field('Restante ('+i.unit+')','left',pretty(i.left*i.qty),'inputmode="decimal"')+field('Descarte ('+i.unit+')','waste',pretty(i.waste*i.qty),'inputmode="decimal"')+'</div>'+field(i.left?'Data da atualização':'Acabou em','date',i.updated||today(),'type="date" min="'+r.date+'" max="'+today()+'"')+
 '<small>Informe o descarte acumulado desta compra. A previsão usa o que foi consumido desde a compra.</small>'+btn('update','Salvar saldo','primary')+btn('prices','Ver preços por supermercado','soft',selected))
}
async function update(){
 const {r,i,j}=list[selected].lines[piece],left=num($('#left').value),waste=num($('#waste').value),d=$('#date').value
 if(!$('#left').value.trim()||!$('#waste').value.trim()||!(left>=0&&waste>=0&&left+waste<=i.qty+1e-8)||!dateOK(d)||d<r.date)throw Error('Confira a data e as quantidades. O saldo e o descarte juntos não podem superar a compra.')
 const next=copy()
 Object.assign(next.receipts.find(x=>x.id===r.id).items[j],{left:left/i.qty,waste:waste/i.qty,updated:left===i.qty?'':d})
 await write(next);modal.close();tab=1;render();toast('Saldo atualizado')
}
function edit(){
 const p=list[selected]
 dialog('Editar produto',field('Nome do produto','name',p.name,'maxlength="160"')+field('Categoria','cat',p.cat,'list="cats" maxlength="64"')+'<datalist id="cats">'+opts([...new Set([...categories,...list.map(x=>x.cat)])])+'</datalist><small>A mudança vale para todas as compras deste produto. As descrições originais ficam nas notas.</small>'+btn('rename','Salvar alterações','primary'))
}
async function rename(){
 const p=list[selected],name=$('#name').value.trim(),cat=$('#cat').value.trim()
 if(!name||!cat)throw Error('Informe o nome e a categoria.')
 const other=list.find(x=>x!==p&&key(x)===key({name,unit:p.unit}))
 if(other&&!confirm('Unir os históricos dos dois produtos com o mesmo nome e unidade?'))return
 const next=copy()
 for(const r of next.receipts)for(const i of r.items)if(key(i)===key(p)||other&&key(i)===key(other))Object.assign(i,{name,cat})
 await write(next);modal.close();query='';render();toast('Produto atualizado')
}
function prices(){
 const p=list[selected],last=p.lines[0],stores=new Map()
 for(const l of p.lines)if(!stores.has(norm(l.r.store)))stores.set(norm(l.r.store),l)
 const priceLine=({r,i})=>'<div class="line"><div class="grow"><b>'+html(r.store)+'</b><small>'+short(r.date)+(i.sale==='Sim'?' · Promoção':i.sale==='Não'?' · Normal':'')+'</small></div><div class="price"><b>'+cash(unitPrice(i))+'/'+p.unit+'</b><small>'+pretty(i.qty)+' '+i.unit+' · '+money(i.cost)+'</small></div></div>'
 dialog(p.name,'<div class="row"><div class="grow">'+html(p.cat)+' · '+pretty(p.qty)+' '+p.unit+' em casa</div>'+btn('edit',icon('edit')+'Editar','plain')+'</div><div class="hint"><small>Último preço · '+html(last.r.store)+'</small><h2>'+cash(unitPrice(last.i))+' / '+p.unit+'</h2></div>'+
 field('Preço na prateleira (R$/'+p.unit+')','shelf','','inputmode="decimal" placeholder="0,00"')+'<div role="status" id="diff" class="green" hidden></div><h3>Último preço por supermercado</h3><div>'+[...stores.values()].sort((a,b)=>unitPrice(a.i)-unitPrice(b.i)).map(priceLine).join('')+'</div><h3>Histórico de compras</h3><div>'+p.lines.map(priceLine).join('')+'</div>'+btn('stock','Atualizar estoque','soft',selected))
}
async function receipt(n){
 const r=rs()[n]
 if(r.hasPhoto){revoke();link=URL.createObjectURL(await photo(r.id))}
 dialog(r.store,'<div class="row"><span>'+short(r.date)+'</span><h2>'+money(total(r))+'</h2></div>'+(r.hasPhoto?'<details><summary>Foto da nota</summary><a href="'+link+'" target="_blank" rel="noopener"><img src="'+link+'" alt="Foto original da nota"></a></details>':'')+'<div>'+r.items.map(i=>btn('prices','<span class="grow"><b>'+html(i.name)+'</b><small>'+html(i.raw)+' · '+pretty(i.qty)+' '+i.unit+'</small></span><b>'+money(i.cost)+'</b>','line',list.findIndex(p=>key(p)===key(i)))).join('')+'</div>'+btn('forget','Excluir esta nota','plain bad',n))
}
function begin(file){
 draft={file,date:today(),store:'',total:0,text:'',items:[],fiscal:'',hash:'',loading:!!file}
 if(server())namesReady=laptop('/names').then(n=>{learned=n}).catch(()=>{})
 revoke()
 if(file)link=URL.createObjectURL(file)
 render();window.scrollTo(0,0)
}
async function take(file){
 const id=++job;begin(file)
 try{
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('')
  if(id!==job)return
  draft.hash=hash
  if(duplicate(rs(),draft)){draft=null;revoke();render();toast('Esta foto já está salva.');return}
  const {canvas,key:fiscal,page}=await inspect(file)
  if(id!==job)return
  draft.fiscal=fiscal;draft.page=page
  if(duplicate(rs(),draft)){draft=null;revoke();render();toast('Esta nota fiscal já está salva.');return}
  let text=null
  if(server())text=await laptop('/ocr',{method:'POST',headers:{'Content-Type':file.type},body:file}).then(x=>x.text).catch(()=>null) // laptop off or HEIC: read on the phone
  if(id!==job)return
  text??=await read(canvas,p=>{if(id===job&&$('#progress'))$('#progress').value=p})
  if(id!==job)return
  draft.text=text
  const parsed=parse(text)
  Object.assign(draft,parsed,{date:dateOK(parsed.date)?parsed.date:today()})
 }catch(e){if(id===job)draft.failed=true}
 if(id===job&&!draft.failed)await standardize(id)
 if(id===job){draft.loading=false;drawDraft()}
}
async function takeXml(file){
 const nota=parseXml(await file.text())
 if(!nota.items.length)throw Error('Nenhum item encontrado no XML.')
 if(duplicate(rs(),{fiscal:nota.fiscal})){toast('Esta nota fiscal já está salva.');return}
 const id=++job;begin(null)
 Object.assign(draft,nota,{date:dateOK(nota.date)?nota.date:today(),loading:true});drawDraft()
 await standardize(id)
 if(id===job){draft.loading=false;drawDraft()}
}
// Runs right after extraction, before the form opens, so what gets saved is already clean.
// Lines linked to history, texts already asked this session and stores already saved never go to the model.
async function normalize(id,items,store){
 await namesReady
 const lines=items.filter(x=>x.raw&&!(norm(x.raw) in guessed)&&!match(x)).map(x=>({raw:x.raw,unit:x.unit||'un'}))
 const sk='loja:'+norm(store||''),shop=store&&!rs().some(r=>norm(r.store)===norm(store))&&!(sk in guessed)?store:''
 if(!aiKey()||(!lines.length&&!shop))return guessed[sk]||null
 if($('#loadingNote'))$('#loadingNote').textContent='Padronizando nomes com o assistente…'
 const g=await guess(aiKey(),aiModel(),{lines,store:shop},{categories,names:[...new Set([...list.map(p=>p.name),...Object.values(learned)])],stores:[...new Set(rs().map(r=>r.store))]})
 if(id!==job)return null
 lines.forEach(l=>guessed[norm(l.raw)]??=null) // asked once: lines the model skipped are not sent again
 Object.assign(guessed,g.items)
 if(shop)guessed[sk]=g.store
 return guessed[sk]||null
}
async function standardize(id){
 try{const g=await normalize(id,draft.items,draft.store);if(g&&id===job)Object.assign(draft,{store:g.name,storeGuess:g})}
 catch(e){if(id===job)draft.aiError=e.message}
}
const chips=(g,action)=>g&&!g.sure?'<div class="pick"><small>Fiquei em dúvida, escolha um nome:</small><div class="chips">'+g.options.map(o=>btn(action,html(o),'chip')).join('')+'</div></div>':''
// A product already saved under this note text wins (learned name); else match the suggested name, so other abbreviations of it link too.
const match=x=>{const nice=suggest(x.raw);return list.find(p=>p.unit===base(x.unit||'un')&&p.lines.some(l=>norm(l.i.raw)===norm(x.raw||'')||norm(l.i.name)===norm(x.raw||'')||(nice&&norm(l.i.name)===norm(nice))))}
const choice=(label,cls,options,v)=>'<label>'+label+'<select class="'+cls+'">'+opts(options,v)+'</select></label>'
function addLine(x={}){
 const nice=suggest(x.raw),prev=match(x),k=norm(x.raw||'')
 const doubt=prev||learned[k]?'':chips(guessed[k],'pick')
 const row=document.createElement('div')
 row.className='receipt-line stack'+(doubt?' unsure':'')
 row.innerHTML='<div class="row"><h3>Produto</h3>'+btn('remove','Remover','plain bad')+'</div>'+
 '<label>Descrição na nota<input class="raw" maxlength="160" value="'+html(x.raw||'')+'" placeholder="Ex. Café 500 g"></label>'+doubt+
 '<label>Nome do produto<input class="name" maxlength="160" value="'+html(prev?.name||nice)+'" placeholder="Gerado a partir da descrição"></label>'+
 (list.length?'<label>Vincular ao histórico<select class="existing"><option value="">Usar o nome da nota</option>'+list.map((p,j)=>'<option value="'+j+'" '+(p===prev?'selected':'')+'>'+html(p.name)+' · '+p.unit+'</option>').join('')+'</select></label>':'')+
 '<div class="three"><label>Quantidade<input class="qty" inputmode="decimal" value="'+pretty(x.qty||1)+'"></label>'+choice('Unidade','unit',units,x.unit||'un')+
 '<label>Total (R$)<input class="cost" placeholder="0,00" inputmode="decimal" value="'+(x.cost!=null?format(x.cost):'')+'"></label></div>'+
 '<div class="two"><label>Categoria<input class="category" list="suggest" value="'+html(prev?.cat||guessed[k]?.cat||'Mercearia')+'" maxlength="64"></label>'+choice('Promoção','sale',['Não sei','Sim','Não'],x.sale||'Não sei')+'</div><small class="unitprice"></small>'
 row.dataset.rate=x.rate||''
 $('#lines').append(row)
 row.querySelector('.category').disabled=row.querySelector('.name').disabled=!!prev
 calc()
 return row
}
function draftRows(){return [...document.querySelectorAll('.receipt-line')]}
const cents=v=>Math.round(num(v)*100)
function calc(){
 let sum=0
 for(const row of draftRows()){
  const cost=cents(row.querySelector('.cost').value),qty=num(row.querySelector('.qty').value),u=row.querySelector('.unit').value
  if(Number.isFinite(cost))sum+=cost
  row.querySelector('.unitprice').textContent=qty>0&&cost>0?'Preço pago · '+money(cost*factor(u)/qty)+'/'+base(u):''
 }
 const actual=cents($('#expected').value)
 $('#sum').textContent=money(sum)
 $('#balance').textContent=!$('#expected').value?'Informe o valor pago para conferir.':actual===sum?'Total conferido':'Diferença de '+money(Math.abs(actual-sum))
}
function drawDraft(){
 const d=draft
 const header='<div class="row"><h2>'+(d.loading?'Lendo sua nota…':'Conferir nota')+'</h2>'+btn('cancel','Cancelar','plain')+'</div>'
 const picture=d.file?'<a target="_blank" rel="noopener" href="'+link+'"><img id="draftPhoto" alt="Abrir foto da nota" src="'+link+'"></a>':''
 if(d.loading){screenEl.innerHTML=panel(header+picture+'<progress id="progress" max="1"></progress><small id="loadingNote">Processando neste aparelho. Na primeira leitura, o celular baixa o leitor de texto em português.</small>'+btn('skip','Pular leitura e preencher à mão'));return}
 const review=d.file?'<div class="hint"><b>'+(d.items.length?'Confira os itens lidos':'Preencha os itens da nota')+'</b><small>'+(d.failed?'A leitura automática falhou. A foto continua anexada.':'O leitor pode errar ou pular linhas. Confira loja, data, quantidades e preços líquidos.')+'</small></div>':''
 const ai=d.aiError?'<small class="bad">Nomes sem padronização do assistente: '+html(d.aiError)+'</small>':''
 const sefaz=d.page?'<small><a href="'+html(d.page)+'" target="_blank" rel="noopener">Abrir nota na SEFAZ</a> para conferir os valores ou baixar o XML.</small>':''
 screenEl.innerHTML='<div class="grid"><div class="stack">'+panel(header+picture+review+ai+sefaz+field('Supermercado','store',d.store,'list="stores" maxlength="160" placeholder="Nome da loja"')+chips(d.storeGuess,'pickStore')+'<datalist id="stores">'+opts([...new Set(rs().map(r=>r.store))])+'</datalist><div class="two">'+field('Data da compra','bought',d.date,'type="date" max="'+today()+'"')+field('Valor pago (R$)','expected',d.total?format(d.total):'','placeholder="0,00" inputmode="decimal"')+'</div><details><summary>Texto da nota fiscal</summary><textarea id="rawText" rows="7" placeholder="Cole o texto de uma nota digital aqui">'+html(d.text)+'</textarea>'+btn('reparse','Ler texto novamente','plain')+'</details>')+'</div>'+
 panel('<h2>Itens da compra</h2><small>Use o total de cada linha após os descontos. Para pacotes de tamanhos diferentes, use o peso total em g ou kg.</small><datalist id="suggest">'+opts([...new Set([...categories,...list.map(p=>p.cat)])])+'</datalist><div id="lines" class="stack"></div>'+btn('add',icon('plus')+'Adicionar produto','soft')+'<div class="row"><b>Soma dos itens</b><b id="sum"></b></div><small id="balance"></small><div role="alert" hidden id="draftError" class="bad"></div>'+btn('save','Salvar nota e atualizar estoque','primary'))+'</div>'
 if(d.items.length)d.items.forEach(addLine);else addLine()
}
async function saveDraft(){
 const r={id:crypto.randomUUID(),date:$('#bought').value,store:$('#store').value.trim(),hash:draft.hash,fiscal:draft.fiscal,items:[],hasPhoto:!!draft.file}
 for(const [n,row] of draftRows().entries()){
  const val=cls=>row.querySelector('.'+cls)?.value.trim()||''
  const prev=val('existing')!==''?list[Number(val('existing'))]:null
  const qty=num(val('qty')),unit=val('unit'),cost=cents(val('cost')),raw=val('raw')||prev?.name
  if(!raw||!val('cost')||!(qty>0)||!Number.isFinite(cost)||cost<0)throw Error('Confira nome, quantidade e total do item '+(n+1)+'.')
  if(prev&&base(unit)!==prev.unit)throw Error('Item '+(n+1)+': use uma unidade compatível com '+prev.unit+' ou desvincule o histórico.')
  const name=prev?.name||val('name')||suggest(raw)||raw
  const same=prev||list.find(p=>key(p)===key({name,unit}))||r.items.find(i=>key(i)===key({name,unit}))
  const rate=Number(row.dataset.rate)
  r.items.push({raw,name:same?.name||name,cat:same?.cat||val('category'),qty,unit,cost,rate:rate>0&&Math.abs(rate*qty*100-cost)<=0.501?rate:cost/qty/100,sale:val('sale'),left:1,waste:0,updated:''})
 }
 validate(r)
 if(!$('#expected').value||cents($('#expected').value)!==total(r))throw Error('Confira o valor pago. A soma dos itens deve corresponder à nota.')
 if(duplicate(rs(),r))throw Error('Esta nota já está cadastrada.')
 if(rs().some(x=>x.date===r.date&&norm(x.store)===norm(r.store)&&total(x)===total(r))&&!confirm('Já existe uma compra de mesmo valor nesta loja e data. Salvar outra compra?'))return
 const next=copy();next.receipts.unshift(r)
 await write(next,draft.file?[[r.id,draft.file]]:[])
 draft=null;navigate(0);toast('Nota salva no dispositivo')
 if(server())sendReceipt(r).catch(()=>toast('Nota salva aqui, mas o notebook não respondeu. Use “Enviar todas as notas ao notebook” depois.'))
}
async function restore(file){
 const {batch,files}=await decode(file,book)
 if(!batch.length){alert('Não há notas novas neste arquivo.');return}
 if(!confirm('Adicionar '+batch.length+' nota(s) ao banco neste dispositivo?'))return
 const next=copy();next.receipts.push(...batch)
 await write(next,files);modal.close();tab=0;render();toast('Importação concluída')
}
async function act(b){
 const action=b.dataset.action,n=Number(b.dataset.id)
 if(b.hasAttribute('data-tab')){navigate(+b.dataset.tab);return}
 switch(action){
 case 'notes':navigate(0);break
 case 'camera':case 'gallery':case 'xml':$('#'+action).click();break
 case 'manual':begin(null);break
 case 'skip':job++;draft.loading=false;drawDraft();break
 case 'cancel':navigate(0);break
 case 'add':addLine().querySelector('input').focus();break
 case 'remove':b.closest('.receipt-line').remove();calc();break
 case 'save':await saveDraft();break
 case 'reparse':{
  const text=$('#rawText').value,p=parse(text)
  if(!p.items.length){alert('Não consegui identificar as linhas. Preencha os produtos à mão.');return}
  if(!confirm('Substituir os itens atuais pelos itens lidos?'))return
  if(aiKey())toast('Padronizando nomes com o assistente…')
  const id=job,g=await normalize(id,p.items,p.store).catch(e=>{warn(e.message);return null})
  if(id!==job)return
  $('#lines').innerHTML='';p.items.forEach(addLine)
  if(p.store)$('#store').value=g?.name||p.store
  if(dateOK(p.date))$('#bought').value=p.date
  if(p.total)$('#expected').value=format(p.total)
  calc();break}
 case 'stock':selected=n;piece=Math.max(0,list[n].lines.findIndex(l=>l.i.left>0));stock();break
 case 'prices':selected=n;prices();break
 case 'edit':edit();break
 case 'rename':await rename();break
 case 'fraction':{
  const i=list[selected].lines[piece].i
  $('#left').value=pretty(i.qty*n/4)
  if(num($('#waste').value)>i.qty*(1-n/4))$('#waste').value=pretty(i.qty*(1-n/4))
  $('#date').value=today();$('#date').parentElement.firstChild.textContent=n?'Data da atualização':'Acabou em'
  document.querySelectorAll('.seg button').forEach(x=>x.classList.toggle('selected',x===b));break}
 case 'update':await update();break
 case 'receipt':await receipt(n);break
 case 'forget':{
  if(!confirm('Excluir permanentemente esta nota, sua foto e as respectivas entradas de estoque e preços?'))return
  const next=copy(),[r]=next.receipts.splice(n,1)
  await write(next,[],[r.id]);modal.close();render();break}
 case 'close':modal.close();break
 case 'export':{
  const a=document.createElement('a');a.href=URL.createObjectURL(await backup(book));a.download='minha-despensa-'+today()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);break}
 case 'server':{
  const v=$('#server').value.trim().replace(/\/+$/,'')
  if(v&&!/^https:\/\/[^/\s]+$/.test(v)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(v))throw Error('Use o endereço https do notebook, sem caminho. Ex. https://notebook.seu-tailnet.ts.net')
  v?localStorage.setItem('server',v):localStorage.removeItem('server')
  if(v){await laptop('/health');toast('Notebook conectado')}else toast('Servidor removido')
  break}
 case 'push':{
  if(!server())throw Error('Salve o endereço do notebook primeiro.')
  for(const r of rs())await sendReceipt(r)
  toast(rs().length+' nota(s) enviadas ao notebook');break}
 case 'import':if(draft){warn('Conclua ou cancele a nota antes de importar.');return}$('#restore').click();break
 case 'ai':{
  const k=$('#aikey').value.trim(),m=$('#aimodel').value.trim()
  if(k&&!/^[\x21-\x7e]{10,300}$/.test(k))throw Error('Cole a chave do OpenRouter (começa com sk-or-).')
  if(m&&!/^[\w.:/~-]{3,120}$/.test(m))throw Error('Use o identificador do modelo no OpenRouter. Ex. '+DEFAULT_MODEL)
  k?localStorage.setItem('ai_key',k):localStorage.removeItem('ai_key')
  m&&m!==DEFAULT_MODEL?localStorage.setItem('ai_model',m):localStorage.removeItem('ai_model')
  $('#assist').hidden=!k||!!draft
  if(k){await ask(k,aiModel(),[{role:'user',content:'Responda apenas: ok'}]);toast('Assistente conectado')}else toast('Assistente desligado')
  break}
 case 'pick':case 'pickStore':
  (action==='pick'?b.closest('.receipt-line').querySelector('.name'):$('#store')).value=b.textContent
  b.parentElement.querySelectorAll('.chip').forEach(x=>x.classList.toggle('selected',x===b));break
 case 'chat':
  chat=[]
  dialog('Assistente','<div id="talk" class="stack" aria-live="polite"><p class="msg">Pergunte sobre receitas, estoque, preços ou gastos.</p></div><div class="row"><input id="ask" aria-label="Sua pergunta" placeholder="Ex. o que dá pra cozinhar hoje?" maxlength="1000" enterkeyhint="send">'+btn('ask','Enviar','primary')+'</div>')
  $('#ask').focus();break
 case 'ask':{
  const q=$('#ask').value.trim()
  if(!q)return
  const say=(text,cls)=>{const p=document.createElement('p');p.className='msg '+cls;p.textContent=text;$('#talk').append(p);p.scrollIntoView({block:'nearest'});return p}
  say(q,'me');$('#ask').value='';chat.push({role:'user',content:q})
  const wait=say('Pensando…','bot')
  try{const a=await ask(aiKey(),aiModel(),[{role:'system',content:chatPrompt(rs(),list)},...chat]);chat.push({role:'assistant',content:a});wait.textContent=a}
  catch(e){chat.pop();wait.remove();throw e}
  break}
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action],button[data-tab]')
 if(!book||!b||working)return
 working=true;safe(()=>act(b)).finally(()=>{working=false})
})
document.addEventListener('input',e=>{
 const el=e.target
 if(el.id==='query'){query=el.value;rows()}
 if(el.id==='shelf'){
  const price=num(el.value),last=unitPrice(list[selected].lines[0].i),diff=price-last
  $('#diff').hidden=!el.value
  $('#diff').textContent=price<=0||!Number.isFinite(price)?'Informe um preço válido.':Math.abs(diff)<.00001?'Mesmo preço da última compra':cash(Math.abs(diff))+(last?' ('+pretty(Math.round(Math.abs(diff)/last*1000)/10)+'%)':'')+(diff<0?' mais barato':' mais caro')+' que na última compra.'
 }
 if(el.id==='left'||el.id==='waste'){
  $('#date').value=today();document.querySelectorAll('.seg button').forEach(x=>x.classList.remove('selected'))
  $('#date').parentElement.firstChild.textContent=num($('#left').value)?'Data da atualização':'Acabou em'
 }
 if(el.id==='expected'||el.closest('.receipt-line'))calc()
})
document.addEventListener('keydown',e=>{if(e.target.id==='ask'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();$('[data-action=ask]').click()}})
document.addEventListener('change',e=>safe(async()=>{
 const el=e.target
 if(el.id==='piece'){piece=Number(el.value);stock()}
 if(el.matches('.existing')){
  const row=el.closest('.receipt-line'),p=el.value===''?null:list[Number(el.value)]
  row.querySelector('.category').disabled=row.querySelector('.name').disabled=!!p
  row.querySelector('.pick')?.toggleAttribute('hidden',!!p)
  row.querySelector('.name').value=p?p.name:suggest(row.querySelector('.raw').value)
  if(p){row.querySelector('.category').value=p.cat;if(!row.querySelector('.raw').value)row.querySelector('.raw').value=p.name;if(base(row.querySelector('.unit').value)!==p.unit)row.querySelector('.unit').value=p.unit}
  calc()
 }
 // A line typed by hand gets the same treatment once its description is filled, if its name is still empty.
 if(el.matches('.receipt-line .raw')&&aiKey()&&el.value.trim()){
  const row=el.closest('.receipt-line'),name=row.querySelector('.name'),x={raw:el.value.trim(),unit:row.querySelector('.unit').value}
  if(row.querySelector('.existing')?.value||name.value.trim())return
  await normalize(job,[x],'')
  const g=guessed[norm(x.raw)]
  if(!g||name.value.trim()||!row.isConnected)return
  name.value=g.name
  if(row.querySelector('.category').value==='Mercearia')row.querySelector('.category').value=g.cat
  row.querySelector('.pick')?.remove();name.closest('label').insertAdjacentHTML('beforebegin',chips(g,'pick'))
 }
 if(el.type==='file'&&el.files[0]){
  const file=el.files[0];el.value=''
  if(el.id==='restore')await restore(file)
  else if(el.id==='xml')await takeXml(file)
  else if(!/^image\/(jpeg|png|webp|heic|heif|gif|avif|jpg)$/.test(file.type))toast('Escolha uma imagem JPG, PNG, WebP ou HEIC.')
  else await take(file)
 }
}))
openDB().then(b=>{book=b;render()}).catch(()=>{screenEl.textContent='O navegador bloqueou o banco de dados. Abra o site no Safari ou Chrome com armazenamento local habilitado.'})
