import test from 'node:test'
import assert from 'node:assert/strict'
import {tidy} from '../dist/names.js'

const cases=[
 ['REFR COC COLA 2L ZERO REFRES','Refrigerante Coca-Cola Zero 2L'],
 ['REFR C COLA Z/AC 2L','Refrigerante Coca-Cola Zero 2L'],
 ['REFRIG COCA-COLA ZERO 2L','Refrigerante Coca-Cola Zero 2L'],
 ['REFR H20H LIMÃO 500','Refrigerante H2OH! Limão 500'],
 ['EEB LAC W NESC 250ML','Eeb Láctea W Nescau 250ml'],
 ['CHOC LACTA 80G','Chocolate Lacta 80g'],
 ['MILHO VER FUGINI 170','Milho Verde Fugini 170'],
 ['LARANJA PERA RIO','Laranja Pera Rio'],
 ['LTE INTEG PIRAC 1L','Leite Integral Piracanjuba 1L'],
 ['LEITE COND MOCA 395 G','Leite Condensado Moca 395g'],
 ['DET LIQ YPE 500 ML NEUTRO','Detergente Líquido Ypê Neutro 500ml'],
 ['ARROZ T1 CAMIL 5KG','Arroz Tipo 1 Camil 5kg'],
 ['P HIG NEVE 12X30M','Papel Higiênico Neve 12x30m'],
 ['AG MIN S/GAS 1,5L','Água Mineral sem Gás 1,5L'],
 ['CERV HEINEKEN LATA 350ML','Cerveja Heineken Lata 350ml'],
 ['7891000446799 BISC RECH TRAKIN MORANG 126G','Biscoito Recheado Trakinas Morango 126g'],
 ['Café Pilão Tradicional 500g','Café Pilão Tradicional 500g'],
]

test('tidy expands NFC-e abbreviations into readable names', () => {
  for (const [raw, want] of cases) assert.equal(tidy(raw), want, raw)
})

test('tidy is idempotent', () => {
  for (const [raw] of cases) assert.equal(tidy(tidy(raw)), tidy(raw), raw)
})

test('tidy tolerates empty input', () => {
  assert.equal(tidy(''), '')
  assert.equal(tidy(undefined), '')
})
