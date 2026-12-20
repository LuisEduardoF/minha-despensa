import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSefaz} from '../dist/reader.js'

// Shape of the standard (SVRS-style) NFC-e page; not yet checked against a live page.
const page='<div class="txtTopo">SUPERMERCADOS BH</div><table id="tabResult"><tr id="Item + 1"><td><span class="txtTit">TOMATE L VIDA</span><span class="RCod">(Código: 64248 )</span><br><span class="Rqtd"><strong>Qtde.:</strong>0,14</span><span class="RUN"><strong>UN: </strong>KG</span><span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;19,98</span></td><td class="txtTit noWrap">Vl. Total<br><span class="valor">2,80</span></td></tr><tr id="Item + 2"><td><span class="txtTit">CHOC LACTA 98G</span><span class="RCod">(Código: 7622210528216 )</span><span class="Rqtd">Qtde.:1</span><span class="RUN">UN: UN</span><span class="RvlUnit">Vl. Unit.: 10,48</span></td><td>Vl. Total<span>10,48</span></td></tr></table><div>Valor a pagar R$:<span class="totalNumb">13,28</span></div><li><strong>Emissão: </strong>18/12/2026 20:18:08</li>'

test('parses items, total, date and store', () => {
  const n = parseSefaz(page)
  assert.equal(n.store, 'SUPERMERCADOS BH')
  assert.equal(n.date, '2026-12-18')
  assert.equal(n.total, 1328)
  assert.deepEqual(n.items.map(i => [i.raw, i.qty, i.unit, i.cost, i.rate]), [['TOMATE L VIDA', 0.14, 'kg', 280, 19.98], ['CHOC LACTA 98G', 1, 'un', 1048, 10.48]])
})
