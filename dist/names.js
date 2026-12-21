// Turns NFC-e item descriptions ("REFR C COLA Z/AC 2L REFRES") into readable names ("Refrigerante Coca-Cola Zero 2L").
// shortcut: hand-made abbreviation list, misses store-specific abbreviations; learned names (receipt history) cover those once the user fixes them.
const plain=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
// Multi-token brands, matched on the accent-free uppercase text before splitting into words.
const phrases=[
 [/\b(?:C|CC|COC|COCA)\.?\s?-?COLA\b/g,'COCA-COLA'],[/\bGUAR\.?\s?ANT(?:ARCTICA)?\b/g,'GUARANA ANTARCTICA'],[/\bLEITE\s?COND\b/g,'LEITE CONDENSADO'],
 [/\bCR\.?\s?LEITE\b/g,'CREME DE LEITE'],[/\bP\.?\s?HIG\b/g,'PAPEL HIGIENICO'],[/\bPAP\.?\s?HIG\b/g,'PAPEL HIGIENICO'],[/\bAG\.?\s?SANIT\b/g,'AGUA SANITARIA'],
 [/\bH2[O0]H\b(?!!)/g,'H2OH!'],[/\bS\/GAS\b/g,'SEM GAS'],[/\bC\/GAS\b/g,'COM GAS'],[/\bS\/LACT\b/g,'SEM LACTOSE'],[/\bZ\/AC\b|\bZ\.AC\b|\bS\/AC\b/g,'ZERO'],
]
const words={
 // product types
 REFR:'Refrigerante',REFRIG:'Refrigerante',REFRI:'Refrigerante',REFRES:'Refrigerante',REFRIGER:'Refrigerante',BEB:'Bebida',BEBLAC:'Bebida Láctea',
 SUCO:'Suco',SUC:'Suco',NECT:'Néctar',AG:'Água',AGUA:'Água',MIN:'Mineral',CERV:'Cerveja',CERVEJ:'Cerveja',ENERG:'Energético',ACHOC:'Achocolatado',
 LTE:'Leite',LEIT:'Leite',IOG:'Iogurte',IOGU:'Iogurte',QJO:'Queijo',QJ:'Queijo',QUEIJ:'Queijo',MUSS:'Mussarela',MUC:'Muçarela',REQ:'Requeijão',
 REQUEIJ:'Requeijão',MANT:'Manteiga',MARG:'Margarina',CR:'Creme',COND:'Condensado',PRES:'Presunto',PRESUN:'Presunto',MORT:'Mortadela',SALS:'Salsicha',
 LING:'Linguiça',FGO:'Frango',FRG:'Frango',FRANG:'Frango',PTO:'Peito',SOBRECX:'Sobrecoxa',CX:'Caixa',BOV:'Bovina',CARN:'Carne',ACEM:'Acém',PATIN:'Patinho',
 HAMB:'Hambúrguer',BISC:'Biscoito',BISCT:'Biscoito',BOL:'Bolacha',BOLAC:'Bolacha',CHOC:'Chocolate',CHOCOL:'Chocolate',BOMB:'Bombom',
 MAC:'Macarrão',MACARR:'Macarrão',ESPAG:'Espaguete',ARR:'Arroz',ARROZ:'Arroz',FEIJ:'Feijão',FJ:'Feijão',ACUC:'Açúcar',ACUCAR:'Açúcar',
 CAF:'Café',CAFE:'Café',FAR:'Farinha',FARIN:'Farinha',FUBA:'Fubá',OLEO:'Óleo',OL:'Óleo',AZEIT:'Azeite',AZ:'Azeite',VINAG:'Vinagre',
 MOLH:'Molho',MOL:'Molho',TOM:'Tomate',EXT:'Extrato',CATCH:'Ketchup',MAIO:'Maionese',MAION:'Maionese',MOST:'Mostarda',TEMP:'Tempero',
 SAL:'Sal',PAO:'Pão',PAOFORM:'Pão de Forma',TORR:'Torrada',CEREAL:'Cereal',GRAN:'Granola',GEL:'Gelatina',PUD:'Pudim',SORV:'Sorvete',
 MILHO:'Milho',VER:'Verde',ERV:'Ervilha',SARD:'Sardinha',ATUM:'Atum',BAT:'Batata',BATAT:'Batata',CEB:'Cebola',ALH:'Alho',
 DET:'Detergente',DETERG:'Detergente',SAB:'Sabão',SABAO:'Sabão',SABON:'Sabonete',SABONET:'Sabonete',AMAC:'Amaciante',AMACIANT:'Amaciante',
 DESINF:'Desinfetante',DESINFET:'Desinfetante',ESP:'Esponja',ESPONJ:'Esponja',LIMP:'Limpador',MULTIUSO:'Multiuso',SANIT:'Sanitária',
 PAP:'Papel',HIG:'Higiênico',HIGIENICO:'Higiênico',SANITARIA:'Sanitária',GAS:'Gás',LACTOSE:'Lactose',TOAL:'Toalha',GUARD:'Guardanapo',SHAMP:'Shampoo',SH:'Shampoo',CONDIC:'Condicionador',
 CREM:'Creme',DENT:'Dental',DESOD:'Desodorante',ABS:'Absorvente',FRALD:'Fralda',
 // qualifiers
 INT:'Integral',INTEG:'Integral',DESN:'Desnatado',SEMI:'Semidesnatado',SEMIDESN:'Semidesnatado',TRAD:'Tradicional',TRADIC:'Tradicional',
 ORIG:'Original',LIGHT:'Light',DIET:'Diet',ZERO:'Zero',LIQ:'Líquido',PO:'Pó',CONG:'Congelado',RESF:'Resfriado',FAT:'Fatiado',
 FATIAD:'Fatiado',RAL:'Ralado',RALAD:'Ralado',MOID:'Moído',TP:'Tipo',T1:'Tipo 1',PARB:'Parboilizado',CAR:'Carioca',
 MORANG:'Morango',MOR:'Morango',CHOCOLAT:'Chocolate',BAUN:'Baunilha',LIM:'Limão',LIMAO:'Limão',LAR:'Laranja',LARANJ:'Laranja',UVA:'Uva',
 ABAC:'Abacaxi',MARAC:'Maracujá',PESS:'Pêssego',PERA:'Pera',LAC:'Láctea',RECH:'Recheado',RECHEAD:'Recheado',
 CRACK:'Cracker',SACHE:'Sachê',REF:'Refil',REFIL:'Refil',PCT:'Pacote',PC:'Pacote',PT:'Pote',FR:'Frasco',GF:'Garrafa',GARR:'Garrafa',
 LATA:'Lata',LTA:'Lata',EMB:'Embalagem',UNID:'Unidade',
 // brands (casing the dictionary cannot guess)
 'COCA-COLA':'Coca-Cola',NESC:'Nescau',NESCAU:'Nescau',NEST:'Nestlé',NESTLE:'Nestlé',YPE:'Ypê',OMO:'Omo','H2OH!':'H2OH!',PEPSI:'Pepsi',
 GUARANA:'Guaraná',ANTARCTICA:'Antarctica',SADIA:'Sadia',SEARA:'Seara',PERDIGAO:'Perdigão',PIRAC:'Piracanjuba',ITAMB:'Itambé',ITAMBE:'Itambé',
 DANONE:'Danone',VIGOR:'Vigor',QUATA:'Quatá',LACTA:'Lacta',GAROTO:'Garoto',BAUDUC:'Bauducco',BAUDUCCO:'Bauducco',TRAKIN:'Trakinas',
 PILAO:'Pilão',MELITTA:'Melitta',TIOJ:'Tio João',CAMIL:'Camil',KICALDO:'Kicaldo',DOVE:'Dove',PALMOL:'Palmolive',COLGATE:'Colgate',
}
// Short words that stay lowercase inside a name.
const small=new Set(['DE','DA','DO','DAS','DOS','E','EM','COM','SEM','C/','S/','P/','A','O'])
// Tokens that only carry packaging/unit info already captured elsewhere on the line.
const filler=new Set(['UN','UND','UNID','KG','KGS','G','GR','ML','L','X','-','/','|','.'])
const unitName={ML:'ml',L:'L',LT:'L',LTS:'L',LITRO:'L',G:'g',GR:'g',GRS:'g',KG:'kg',K:'kg',M:'m',MT:'m',UN:'un',UND:'un',CM:'cm'}
// "2L", "1,5L", "500G", "12X350ML", "3UN"; returns null when the token is not a size.
function size(t){
 const m=t.match(/^(?:(\d+)X)?(\d+(?:[.,]\d+)?)(ML|LTS|LITRO|LT|L|GRS|GR|G|KG|K|MT|M|UN|UND|CM)$/)
 if(!m)return null
 return (m[1]?m[1]+'x':'')+m[2].replace('.',',')+unitName[m[3]]
}
const title=w=>w.toLocaleLowerCase('pt-BR').replace(/(^|[-\s])(\p{L})/gu,(_,a,b)=>a+b.toLocaleUpperCase('pt-BR'))
export function tidy(raw){
 let s=plain(String(raw||'')).replace(/\s+/g,' ').trim()
 for(const [re,to] of phrases)s=s.replace(re,to)
 // Glue "500 ML" / "1,5 L" into one size token.
 s=s.replace(/\b(\d+(?:[.,]\d+)?)\s(ML|LTS?|L|GRS?|G|KG)\b/g,'$1$2')
 const accented=String(raw||'').toUpperCase().replace(/\s+/g,' ').trim().split(' ')
 const out=[],sizes=[],seen=new Set()
 for(const t of s.split(' ')){
  if(!t)continue
  const sz=size(t)
  if(sz){if(!sizes.includes(sz))sizes.push(sz);continue}
  if(/^\d{5,}$/.test(t)||filler.has(t))continue // product codes and bare unit marks
  if(/^\d{2,4}$/.test(t)){if(!sizes.includes(t))sizes.push(t);continue} // bare size like "170", unit unknown
  const known=words[t]
  // Unknown words keep their original accents when OCR/XML had them.
  const w=known||(small.has(t)&&out.length?t.toLowerCase():title(accented.find(a=>plain(a)===t)||t))
  if(seen.has(plain(w)))continue
  seen.add(plain(w));out.push(w)
 }
 return [...out,...sizes].join(' ')
}
