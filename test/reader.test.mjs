import test from 'node:test'
import assert from 'node:assert/strict'
import {parse,parseXml} from '../dist/reader.js'

// Item lines exactly as Tesseract read a real ES receipt photo (OCR noise kept on purpose).
const ocr=`Cod  Descr.    atd. Unid. Preco             Total
7891000446799 EEB LAC W NESC 250ML 1 TP x 6,98      6,48
7892640812423 REFR H20H LIMÃO 500 | FR x 4,68       à 66
78694900/01517 KEFR C COLA Z/AC 2L 1 FRXK 10,28 — 10,28
71692840812850 REFR H20H LIHON 500 1 FR x 4,63       4,63
Pp 7891515660529 PRATO P PERD 3006 1 UM x 11,63       11,0
64248 TOMATE L VIDA 0,140 ka x 19,98               2)
14933 PRO FRANC F PROP 0,305 kg x 15,9)             do
1622210526216 CHOC LACTA 586 1 UN x 10,43       DO           Ç
T69H701660745 UVA BENFRUTI 5006 1 BJ x 19,03       1315
76975 17209544 MILHO VER FUGINI 170 | St x 3143      3.43
1373 LARANJA PERA RIO 0,400 ka x 5,43           2,19
— 7B8968/7300304 QUO VENEZA RAL 506 1 PT x 5,98        5,98
7696122302305 TOG PORTO ALEG 160G 1 PO x 3,48       3,48
7TB896122302305 JOG PORTO ALEG 160G | PO x 3.43       3,63
7694900701517 REFR C COLA Z/AC 2L 1 FR 10,28     19,28
CNPJ: 04.641.376/0343-863 - L.E: 084102934
| 010. TOTAL DE ITENS                                  1
VALOR TOTAL R$                                    66,32`

test('OCR parser keeps every item line despite noise', () => {
  const items = parse(ocr).items
  assert.equal(items.length, 15)
  assert.deepEqual([items[14].raw, items[14].unit, items[14].rate], ['REFR C COLA Z/AC 2L', 'un', 10.28])
  assert.deepEqual(items.slice(0, 2).map(i => i.raw), ['EEB LAC W NESC 250ML', 'REFR H20H LIMÃO 500'])
  assert.deepEqual([items[5].raw, items[5].qty, items[5].unit, items[5].cost], ['TOMATE L VIDA', 0.14, 'kg', 280])
  assert.equal(items[4].raw, 'PRATO P PERD 3006')
  assert.equal(items[11].raw, 'QUO VENEZA RAL 506')
})

const xml = `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe32261204641376034383650140000254941260958108" versao="4.00">
<ide><dhEmi>2026-12-18T20:18:08-03:00</dhEmi></ide><emit><CNPJ>04641376034383</CNPJ><xNome>SUPERMERCADOS BH COM. DE ALIMENTOS S.A</xNome><enderEmit><xLgr>RUA X</xLgr></enderEmit></emit>
<det nItem="1"><prod><cProd>64248</cProd><xProd>TOMATE L VIDA</xProd><uCom>KG</uCom><qCom>0.1400</qCom><vUnCom>19.9800000000</vUnCom><vProd>2.80</vProd></prod></det>
<det nItem="2"><prod><cProd>7622210528216</cProd><xProd>CHOC LACTA 98G &amp; CIA</xProd><uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>10.48</vUnCom><vProd>10.48</vProd><vDesc>0.50</vDesc></prod></det>
<total><ICMSTot><vProd>13.28</vProd><vNF>12.78</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`

test('XML parser reads exact items, discount, total and key', () => {
  const n = parseXml(xml)
  assert.equal(n.store, 'SUPERMERCADOS BH COM. DE ALIMENTOS S.A')
  assert.equal(n.date, '2026-12-18')
  assert.equal(n.total, 1278)
  assert.equal(n.fiscal, '32261204641376034383650140000254941260958108')
  assert.deepEqual(n.items.map(i => [i.raw, i.qty, i.unit, i.cost, i.rate, i.sale]), [['TOMATE L VIDA', 0.14, 'kg', 280, 19.98, 'Não sei'], ['CHOC LACTA 98G & CIA', 1, 'un', 998, 10.48, 'Sim']])
  assert.equal(n.items.reduce((s, i) => s + i.cost, 0), n.total)
})

test('XML parser rejects other files', () => assert.throws(() => parseXml('<html></html>')))

test('OCR parser finds the total behind leading OCR junk', () => {
  const p = parse(`7894900701517 REFR C COLA Z/AC 2L 1 FR x 10,28 10,28
\\ 1 uD. TOTAL DE ITENS                                   1
el        VALOR TOTAL R$                                   10,28
7   VALOR A PAGAR R$                                   10,28`)
  assert.equal(p.items.length, 1)
  assert.equal(p.total, 1028)
})
