import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { diasDe, escreverMedida, extensao, lerMedida, MAXIMO_DE_PONTOS, medir, RITMOS, temMar, zonaDe } from '../js/medida.js';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../dados/${nome}.json`, import.meta.url), 'utf8'));
const { lugares } = ler('lugares');
const porId = new Map(lugares.map((lugar) => [lugar.id, lugar]));
const em = (...ids) => ids.map((id) => ({ x: porId.get(id).x, y: porId.get(id).y, lugar: porId.get(id) }));
const terra = () => 1;
const exato = { aproximado: false, tipo: 'cidade' };

test('as distâncias do mapa são as do desenho', () => {
  const milhas = (...ids) => Math.round(extensao(em(...ids)));
  assert.equal(milhas('edoras', 'minas-tirith'), 288);
  assert.equal(milhas('isengard', 'minas-tirith'), 435);
  assert.equal(milhas('henneth-annun', 'minas-morgul'), 67);
  assert.equal(milhas('angband', 'menegroth'), 344);
});

test('com pontos no caminho, as distâncias se somam', () => {
  assert.equal(extensao([{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 30, y: 100 }]), 110);
  assert.equal(extensao([{ x: 5, y: 5 }]), 0);
});

test('os dias são arredondados, e menos de um vale zero', () => {
  assert.deepEqual(RITMOS, { pe: 24, pressa: 36, cavalo: 60 });
  assert.deepEqual(Object.values(RITMOS).map((ritmo) => diasDe(288, ritmo)), [12, 8, 5]);
  assert.equal(diasDe(23.9, 24), 0);
  assert.equal(diasDe(24, 24), 1);
  assert.equal(diasDe(37, 24), 2);
});

test('mar é água em 15 milhas seguidas: lago e rio não contam', () => {
  const pontos = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  const agua = (de, ate) => (x) => (x > de && x < ate ? -1 : 1);
  assert.equal(temMar(pontos, terra), false);
  assert.equal(temMar(pontos, agua(40, 50)), false);
  assert.equal(temMar(pontos, agua(40, 62)), true);
  // Dois lagos pequenos não somam um mar; a mesma água em dois trechos da linha soma.
  assert.equal(temMar(pontos, (x) => (x > 10 && x < 20) || (x > 60 && x < 70) ? -1 : 1), false);
  assert.equal(temMar([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }], agua(40, 62)), true);
});

test('cada lugar cai na sua zona', () => {
  const aman = lugares.filter(({ x }) => x < -1100);
  assert.ok(aman.length > 20 && aman.every((l) => l.eras.every((era) => zonaDe(l, era) === 'aman')));
  for (const id of ['armenelos', 'romenna', 'andunie', 'nindamos', 'sorontil', 'hyarrostar']) assert.equal(zonaDe(porId.get(id), 2), 'numenor', id);
  for (const id of ['gondolin', 'angband', 'nargothrond', 'himring', 'menegroth']) assert.equal(zonaDe(porId.get(id), 1), 'beleriand', id);
  for (const id of ['lindon', 'portos-cinzentos', 'valfenda']) assert.equal(zonaDe(porId.get(id), 2), 'terra', id);
  assert.equal(zonaDe(porId.get('moria'), 1), 'terra');
});

test('medida comum: milhas, quilômetros e dias, sem aviso', () => {
  const [a, b] = [{ x: 0, y: 0, lugar: exato }, { x: 288, y: 0, lugar: exato }];
  assert.deepEqual(medir([a, b], 3, terra), { milhas: 288, km: 463, dias: { pe: 12, pressa: 8, cavalo: 5 }, aviso: null });
  assert.equal(medir([a, { x: 288, y: 0 }], 3, terra).aviso, null); // ponto solto
  assert.equal(medir([a], 3, terra), null);
});

test('onde o mapa não permite, falta o número, e vale o aviso mais forte', () => {
  const r = (ids, era, solo = terra) => medir(em(...ids), era, solo);
  const mar = () => -1;
  assert.deepEqual(r(['romenna', 'lindon'], 2, mar), { milhas: null, km: null, dias: null, aviso: 'grande-mar' });
  assert.equal(r(['tirion', 'menegroth'], 0, mar).aviso, 'grande-mar');
  assert.equal(r(['tirion', 'valmar'], 1).aviso, 'grande-mar');
  const beleriand = r(['angband', 'menegroth'], 1, mar);
  assert.deepEqual([beleriand.milhas, beleriand.dias, beleriand.aviso], [344, null, 'beleriand']);
  const costa = r(['edoras', 'minas-tirith'], 3, mar);
  assert.deepEqual([costa.milhas, costa.dias, costa.aviso], [288, null, 'mar']);
  const ilha = r(['armenelos', 'romenna'], 2);
  assert.deepEqual([ilha.milhas, ilha.aviso], [58, 'aproximado']);
  assert.ok(ilha.dias);
  const area = [{ x: 0, y: 0, lugar: exato }, { x: 99, y: 0, lugar: { tipo: 'regiao' } }];
  assert.equal(medir(area, 3, terra).aviso, 'area');
});

test('o endereço vai e volta', () => {
  const ler = (texto, era = 3) => lerMedida(texto, { lugares: porId, era });
  const { pontos } = ler('edoras,430:-280,minas-tirith');
  assert.deepEqual(pontos.map(({ x, lugar }) => lugar?.id ?? x), ['edoras', 430, 'minas-tirith']);
  assert.equal(escreverMedida(pontos), 'edoras,430:-280,minas-tirith');
  assert.equal(escreverMedida([{ x: 1.6, y: -2.4 }]), '2:-2');
  assert.equal(ler('edoras').pontos.length, 1);
});

test('um endereço com erro não abre nada', () => {
  const erro = (texto, era = 3) => lerMedida(texto, { lugares: porId, era });
  for (const ruim of ['', 'edoras,lugar-nenhum', 'edoras,1:', 'edoras,a:b', 'edoras,99999:0', 'edoras,,bri', 'edoras,edoras']) {
    assert.ok(erro(ruim).erro, ruim);
    assert.equal(erro(ruim).pontos, undefined);
  }
  assert.ok(erro('gondolin,edoras').erro); // não existe na era
  assert.ok(erro(Array.from({ length: MAXIMO_DE_PONTOS + 1 }, (_, i) => `${i}:0`).join()).erro);
});
