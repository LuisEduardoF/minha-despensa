// Optional assistant via OpenRouter, called straight from the phone with the user's own key (see Meus dados).
import {norm,pretty,today} from './db.js'

export const DEFAULT_MODEL='google/gemini-3.1-flash-lite'
const reais=c=>'R$ '+(c/100).toFixed(2).replace('.',',')

export async function ask(key,model,messages,schema,wait=60000){
 const body={model,messages}
 if(schema)Object.assign(body,{response_format:{type:'json_schema',json_schema:{name:'resposta',strict:true,schema}},provider:{require_parameters:true}})
 const r=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(wait)})
  .catch(()=>{throw Error('Não consegui falar com o OpenRouter. Confira a internet e tente de novo.')})
 const data=await r.json().catch(()=>({}))
 const known={401:'Chave do OpenRouter inválida.',402:'Sem créditos no OpenRouter ou limite da chave atingido.',429:'Limite de uso do OpenRouter atingido. Tente de novo em instantes.'}
 if(!r.ok||data.error)throw Error(known[r.status]||known[data.error?.code]||'OpenRouter: '+String(data.error?.message||'erro '+r.status).slice(0,160))
 const text=data.choices?.[0]?.message?.content
 if(typeof text!=='string'||!text.trim())throw Error('O modelo não respondeu. Tente de novo ou troque o modelo.')
 return text
}

// Trust boundary: only names for lines we asked about, only the app's own categories, at most 3 options.
const text=v=>typeof v==='string'&&v.trim()&&v.trim().length<=160?v.trim():''
function doubt(a){
 const name=text(a?.name)
 if(!name)return null
 const options=[...new Set([name,...(Array.isArray(a.options)?a.options:[]).map(text).filter(Boolean)])].slice(0,3)
 const sure=a.sure!==false||options.length<2
 return {name,sure,options:sure?[]:options}
}
export function clean(answer,raws,categories,store=''){
 const asked=new Set(raws.map(norm)),items={}
 for(const a of Array.isArray(answer?.items)?answer.items:[]){
  const g=doubt(a)
  if(g&&typeof a.raw==='string'&&asked.has(norm(a.raw))&&categories.includes(a.cat))items[norm(a.raw)]={...g,cat:a.cat}
 }
 return {items,store:store?doubt(answer?.store):null}
}

const style=`Você normaliza descrições de itens de notas fiscais de supermercado brasileiras em nomes de lista de compras, em português.
- Ordem: tipo, marca, variante, tamanho. Ex.: "Refrigerante Coca-Cola Zero 2L", "Leite Integral Piracanjuba 1L".
- Expanda abreviações (REFR → Refrigerante, LTE → Leite, DET → Detergente, Z/AC → Zero). Use a grafia real das marcas (Coca-Cola, Ypê, Nestlé) e acentos.
- Tamanhos: 2L, 1,5L, 500ml, 500g, 1kg, pacotes 12x350ml. Sem tamanho para hortifruti vendido por peso ("Tomate", "Laranja Pera").
- Remova códigos da loja, ruído de leitura e palavras repetidas.
- Se o produto for o mesmo de um nome já conhecido, repita esse nome exatamente.
- Escolha a categoria só entre as permitidas. Devolva "raw" exatamente como recebido.
- sure=false quando a descrição for ambígua ou parecer ruído de leitura; então dê 3 nomes possíveis em "options", o mais provável primeiro (pode incluir um nome já conhecido). Com sure=true, "options" fica vazio.
- Loja (quando pedida): nome comercial curto, sem razão social, CNPJ, LTDA, S.A, "COM. DE ALIMENTOS" e afins (ex. "Supermercados BH"). Se for uma loja já conhecida, repita o nome exatamente. Mesma regra de sure/options.`

const guessSchema=(categories,store)=>{
 const named={name:{type:'string'},sure:{type:'boolean'},options:{type:'array',items:{type:'string'}}}
 const props={items:{type:'array',items:{type:'object',additionalProperties:false,required:['raw','name','cat','sure','options'],
  properties:{raw:{type:'string'},...named,cat:{type:'string',enum:categories}}}}}
 if(store)props.store={type:'object',additionalProperties:false,required:['name','sure','options'],properties:named}
 return {type:'object',additionalProperties:false,required:Object.keys(props),properties:props}
}

// One request for the whole receipt: product lines plus (optionally) the store name.
export async function guess(key,model,{lines,store=''},{categories,names=[],stores=[]}){
 const user='Categorias permitidas: '+categories.join(', ')+'\nNomes já conhecidos: '+(names.slice(0,300).join('; ')||'nenhum')+
  (store?'\nLojas já conhecidas: '+(stores.join('; ')||'nenhuma')+'\nLoja na nota: '+store:'')+
  '\nItens (descrição | unidade):\n'+(lines.map(l=>l.raw+' | '+l.unit).join('\n')||'nenhum')
 const reply=await ask(key,model,[{role:'system',content:style},{role:'user',content:user}],guessSchema(categories,store),20000)
 let answer
 try{answer=JSON.parse(reply)}catch{throw Error('O modelo devolveu uma resposta inválida. Tente outro modelo.')}
 return clean(answer,lines.map(l=>l.raw),categories,store)
}

// shortcut: sends the newest `max` purchase lines as plain text; summarize per product if history outgrows that.
export function context(receipts,list,max=1500){
 const stock=list.filter(p=>p.qty>0).map(p=>'- '+p.name+' ('+p.cat+'): '+pretty(p.qty)+' '+p.unit+', '+reais(p.value))
 const lines=receipts.flatMap(r=>r.items.map(i=>r.date+'; '+r.store+'; '+i.name+'; '+pretty(i.qty)+' '+i.unit+'; '+reais(i.cost))).slice(0,max)
 return 'Estoque atual (produto (categoria): quantidade, valor):\n'+(stock.join('\n')||'vazio')+'\n\nCompras, mais recentes primeiro (data; loja; produto; quantidade; total pago):\n'+(lines.join('\n')||'nenhuma')
}

export const chatPrompt=(receipts,list)=>`Você é o assistente da "Minha despensa", um app pessoal de compras e estoque. Hoje é ${today()}.
Responda em português, curto, em texto simples (sem markdown, sem asteriscos).
Para perguntas sobre estoque, preços e gastos, use só os dados abaixo e diga quando eles não bastarem. Para receitas, priorize o que há no estoque e diga o que faltaria comprar.

${context(receipts,list)}`
