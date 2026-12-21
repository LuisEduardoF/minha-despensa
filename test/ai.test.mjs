import test from 'node:test'
import assert from 'node:assert/strict'
import {ask,clean,context} from '../dist/ai.js'

const cats=['Bebidas','Mercearia']

test('clean keeps valid answers keyed like the phone', ()=>{
 const out=clean({items:[{raw:'REFR C COLA Z/AC 2L',name:' Refrigerante Coca-Cola Zero 2L ',cat:'Bebidas',sure:true,options:[]}]},['refr c cola z/ac 2l'],cats)
 assert.deepEqual(out.items,{'refr c cola z/ac 2l':{name:'Refrigerante Coca-Cola Zero 2L',cat:'Bebidas',sure:true,options:[]}})
 assert.equal(out.store,null)
})

test('clean turns doubt into up to 3 distinct options, best first', ()=>{
 const out=clean({items:[{raw:'QUO VENEZA RAL 506',name:'Queijo Ralado Veneza 50g',cat:'Mercearia',sure:false,options:['Queijo Ralado Veneza 50g',' Queijo Veneza 506g ','','Quiabo Veneza 500g','Outro']}],
  store:{name:'Supermercados BH',sure:false,options:['Supermercados BH','BH Supermercados']}},['QUO VENEZA RAL 506'],cats,'SUPERMERCADOS BH COM. DE ALIMENTOS S.A')
 assert.deepEqual(out.items['quo veneza ral 506'].options,['Queijo Ralado Veneza 50g','Queijo Veneza 506g','Quiabo Veneza 500g'])
 assert.equal(out.items['quo veneza ral 506'].sure,false)
 assert.deepEqual(out.store,{name:'Supermercados BH',sure:false,options:['Supermercados BH','BH Supermercados']})
 const lone=clean({items:[{raw:'A',name:'Arroz',cat:'Mercearia',sure:false,options:[]}]},['A'],cats)
 assert.deepEqual(lone.items.a,{name:'Arroz',cat:'Mercearia',sure:true,options:[]})
 assert.equal(clean({items:[],store:{name:'X'}},[],cats,'').store,null)
})

test('clean drops anything it did not ask for or cannot trust', ()=>{
 const out=clean({items:[
  {raw:'ARROZ',name:'Arroz',cat:'Grãos'},
  {raw:'OUTRO',name:'Outro',cat:'Mercearia'},
  {raw:'FEIJ',name:'  ',cat:'Mercearia'},
  {raw:'CAFE',name:'x'.repeat(161),cat:'Mercearia'},
  null,
 ]},['ARROZ','FEIJ','CAFE'],cats)
 assert.deepEqual(out.items,{})
 assert.deepEqual(clean('nope',['A'],cats).items,{})
 assert.deepEqual(clean({items:'x'},['A'],cats).items,{})
})

test('context lists stock and caps purchase lines', ()=>{
 const items=n=>Array.from({length:n},(_,k)=>({name:'Item '+k,qty:1,unit:'un',cost:100}))
 const receipts=[{date:'2026-12-01',store:'Loja A',items:items(3)},{date:'2026-11-01',store:'Loja B',items:items(3)}]
 const list=[{name:'Arroz',cat:'Mercearia',qty:2,unit:'kg',value:1500},{name:'Vazio',cat:'Mercearia',qty:0,unit:'un',value:0}]
 const text=context(receipts,list,4)
 assert.match(text,/Arroz \(Mercearia\): 2 kg/)
 assert.doesNotMatch(text,/Vazio/)
 assert.equal(text.split('\n').filter(l=>/^\d{4}-/.test(l)).length,4)
 assert.match(text,/2026-12-01; Loja A; Item 0; 1 un; R\$ 1,00/)
})

test('ask returns the reply and explains OpenRouter errors', async()=>{
 const real=globalThis.fetch
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({choices:[{message:{content:'ok'}}]}),{status:200})
  assert.equal(await ask('k','m',[{role:'user',content:'oi'}]),'ok')
  globalThis.fetch=async()=>new Response('{}',{status:402})
  await assert.rejects(ask('k','m',[]),/Sem créditos/)
  globalThis.fetch=async()=>{throw new TypeError('offline')}
  await assert.rejects(ask('k','m',[]),/Não consegui falar com o OpenRouter/)
 }finally{globalThis.fetch=real}
})
