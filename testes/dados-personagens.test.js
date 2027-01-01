import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lerPersonagens, linhagem } from '../js/parentesco.js';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../dados/${nome}`, import.meta.url), 'utf8'));
const dados = ler('personagens.json');
const ingles = ler('personagens-ingles.json');
const { personagens, casas } = dados;

const ESPERADOS = `
  finwe miriel indis feanor fingolfin finarfin maedhros maglor celegorm caranthir curufin amrod amras celebrimbor
  fingon gil-galad turgon elenwe idril aredhel eol maeglin finrod orodreth finduilas angrod aegnor galadriel
  mahtan nerdanel
  olwe thingol elmo melian earwen luthien dior elured elurin elwing galadhon celeborn galathil nimloth
  elrond elros celebrian elladan elrohir arwen
  beor baran bereg boron boromir-ladros bregor barahir emeldir bregolas beren baragund belegund bereth morwen rian gorlim
  eilinel angrim radhruin dairuin dagnir ragnor gildor-dorthonion arthad urthel hathaldir
  marach malach imlach amlach magor hathol hador galdor-hador gundor gloredhel hurin huor turin lalaith nienor tuor
  earendil indor aerin sador gethron grithnir ragnir asgon dirhavel
  haldad haleth haldar haldan halmir haldir-brethil hareth handir brandir hunthor dorlas larnach glirhuin
  forweg androg algund ulrad orleg
  bor borlad borlach borthand ulfang ulfast ulwarth uldor brodda lorgan
  ingwe elemmire amarie rumil-tirion
  guilin gelmir-guilin gwindor edrahil gelmir-angrod arminas
  ecthelion glorfindel-gondolin aranwe voronwe elemmakil enerdhil
  daeron beleg mablung ithilbor saeros nellas
  cirdan annael aerandir erellont falathar lenwe denethor-nandor
  oropher thranduil legolas galion amdir amroth nimrodel mithrellas haldir-lorien rumil-lorien orophin
  glorfindel-valfenda erestor lindir gildor-inglorion galdor-portos
  vardamir tindomiel manwendil atanalcar tar-amandil vardilme aulendil nolondil tar-elendil earendur-amandil
  mairen yavien oromendil axantur caliondo malantur lindisse ardamir cemendur-axantur irilde hallatan nessanie
  hallacar silmarien isilme tar-meneldur ailinel almiel soronto tar-aldarion tar-ancalime tar-anarion tar-surion
  tar-telperien isilmo tar-minastir tar-ciryatan tar-atanamir tar-ancalimon tar-telemmaite tar-vanimelde herucalmo
  tar-alcarin tar-calmacil gimilzagar tar-ardamin ar-adunakhor ar-zimrathon ar-sakalthor ar-gimilzor inzilbeth
  tar-palantir gimilkhad tar-miriel ar-pharazon
  elatan valandil-andunie earendur-andunie lindorie numendil amandil
  veantur almarian beregar nuneth erendis hatholdir orchaldor zamin ulbar ibal henderch
  elendil isildur elendur-isildur aratan ciryon valandil eldacar-arnor arantar tarcil tarondor-arnor valandur
  elendur earendur-arnor amlaith beleg-arthedain mallor celepharn celebrindor malvegil argeleb-i arveleg-i araphor
  argeleb-ii arvegil arveleg-ii araval araphant arvedui
  aranarth arahael aranuir aravir aragorn-i araglas arahad-i aragost aravorn arahad-ii arassuil arathorn-i argonui
  arador arathorn-ii dirhael ivorwen gilraen aragorn eldarion halbarad malbeth ohtar estelmo
  anarion meneldil cemendur earendil-gondor anardil ostoher romendacil-i turambar-gondor atanatar-i siriondil
  tarannon beruthiel tarciryan earnil-i ciryandil hyarmendacil-i atanatar-ii narmacil-i calmacil-gondor
  romendacil-ii calimehtar-antigo valacar eldacar castamir ornendil angamaite sangahyando aldamir hyarmendacil-ii
  minardil telemnar minastan tarondor telumehtar narmacil-ii calimehtar ondoher artamir faramir-ondoher firiel
  minohtar arciryas calimmacil siriondil-calimmacil earnil-ii earnur
  hurin-emyn-arnen pelendur vorondil mardil eradan herion belegorn hurin-i turin-i hador-regente barahir-regente
  dior-regente denethor-i boromir-i cirion hallas hurin-ii belecthor-i orodreth-regente ecthelion-i egalmoth
  beren-regente beregond-regente belecthor-ii thorondir turin-ii turgon-regente ecthelion-ii denethor boromir
  faramir barahir-faramir
  imrazor galador gilmith adrahil-antigo angelimar adrahil imrahil finduilas-dol-amroth lothiriel
  borondir beregond baranor bergil iorlas ingold hirgon targon ioreth hurin-chaves forlong dervorin duinhir duilin
  derufin golasgil hirluin angbor mablung-ithilien damrod anborn findegil
  vidugavia vidumavi marhari marhwini forthwini frumgar fram leod eomund-eotheod
  eorl brego baldor aldor eofor frea freawine goldwine deor gram helm haleth-helm hama-helm hild frealaf brytta
  walda folca folcwine folcred fastred fengel thengel morwen-lossarnach theoden elfhild theodred theodwyn eomund
  eomer eowyn elfwine
  freca wulf galmod grima hama gamling ceorl erkenbrand grimbold elfhelm eothain garulf dunhere deorwine guthlaf
  harding herefara herubrand horn fastred-pelennor widfara gleowine
  girion bard bain brand bard-ii mestre-de-esgaroth
  beorn grimbeorn
  cevado bill-samambaia harry-barba-de-bode mat-urzal rowlie-macieira tom-espinheiro
  ghan-buri-ghan aghan
  barach
  rei-bruxo khamul boca-de-sauron herumor fuinur
  balbo mungo laura-fossador violeta-bolseiro ponto-i mimosa-bunce largo tanta-corneteiro lili-bolseiro
  togo-boncorpo bungo belba longo camelia-sacola linda bodo bingo chica-rolico rosa-bolseiro polo fosco bilbo otho
  odo falco posco goivita prisca dora drogo dudo lotho olo sancho papoula ponto-ii porto peonia angelica frodo
  margarida-bolseiro mosco moro mirta minto
  gundolfo alfrida gundahar dina-diggle rudolph cora-boncorpo gundahad adalgar adaldrida fastolph gundabald rudigar
  rudibert ametista rubi-bolger theobald nina-pesperto herugar adalbert wilibald odovacar filibert wilimar heribald
  nora fredegar estela
  buffo hera-bembom bosco basso brifo berila otto lavanda-fossador hugo-boffin uffo safira-texugo rollo druda-covas
  primula-boffin blanco-justa-correia jago jasmina gruffo gerda bruno lobelia vigo grifo hugo-justa-correia hilda
  folco-boffin tosto
  isumbras-i isengrim-ii isumbras-iii ferumbras-ii bandobras fortimbras-i gerontius adamanta isengrim-iii hildigard
  isumbras-iv hildigrim isembold hildifons isembard hildibrand beladona donamira mirabela isengar fortimbras-ii
  adalgrim flambard sigismond ferumbras-iii paladin-ii eglantina-ladeira esmeralda adelard rosamunda ferdinand
  perola pimpinela pervinca peregrin diamantina reginard everard ferdibrand faramir-tuk
  bucca gorhendad gormadoc malva-teimao madoc hanna-valeouro sadoc marroc marmadoc orgulas salvia gorbadoc gorbulas
  rorimac menegilda-oiro amaranta saradas dodinas asfodelia rufus-covas dinodas primula-brandebuque marmadas saradoc
  merimac seredic milo merimas menta melilota meriadoc berilac doderic ilberic celidonia
  hamfast-galabas wiseman hob-gamigi holman-da-mao-verde sorveira halfred-mao-verde erling hending rosa-mao-verde
  cottar cotman carl-cottar hobson holman-mao-verde holman-villa andwise hamfast campanula-bonfilho maiana-i
  halfred-sobremonte tolman-pai lili-castanho wilcome-will anson hamson halfred-gamgi margarida-gamgi maiana-ii
  samwise calendula halfast tolman-filho rosa-villa wilcome-risonho bowman carl-villa elanor fastred-ilhaverde
  frodo-jardineiro rosa-gamgi merry-gamgi pippin-gamgi cachinhos-douro hamfast-gamgi margarida-filha primula-gamgi
  bilbo-gamgi rubi-gamgi robin-gamgi tolman-gamgi elfstan holfast harding-da-colina
  marcho blanco tobold noques doispe viuva-rumbo ruivao ted-ruivao will-pealvo magote hob-guarda-cerca
  robin-covamiuda nob willie-ladeira
  gollum deagol
  durin-i durin-iii durin-vi nain-i thrain-i thorin-i gloin-rei oin-rei nain-ii dain-i borin thror fror gror farin
  thrain-ii nain-gror fundin groin thorin-ii frerin dis dain-ii balin dwalin oin gloin ori nori dori fili kili
  thorin-iii gimli durin-vii
  narvi nar bofur bombur bifur floi frar loni nali
  gamil-zirak telchar azaghal
  mim ibun khim
  iluvatar manwe varda ulmo aule yavanna mandos vaire irmo este nienna orome vana tulkas nessa morgoth eonwe
  ilmare osse uinen salmar arien tilion gandalf saruman radagast alatar pallando sauron gothmog balrog-moria
  barbarvore finglas fladrif fimbrethil bregalad ossofaia azog bolg golfimbul grande-gobelim ugluk lugdush
  mauhur snaga-isengard grishnakh shagrat gorbag snaga-cirith-ungol radbug lagduf muzgash ufthak bert tom-trol
  william-trol glaurung ancalagon scatha smaug ungoliant laracna draugluin carcharoth thuringwethil thorondor
  gwaihir landroval meneldor carc roac felarof scadufax pesperto snawmana pe-de-fogo windfola hasufel arod
  stybba nahar rochallor arroch asfaloth roheryn bill-ponei passolargo-ponei parrudinho orelha-alerta focinhudo
  bronco rabinho meia-branca huan garra presa lobo-magote bombadil fruta-d-ouro velho-salgueiro vigia-na-agua
  bladorthin gothmog-morgul bob ciryatur
`.trim().split(/\s+/);

const MAIOR_DESTAQUE = `
  finwe feanor maedhros celebrimbor fingolfin fingon gil-galad turgon idril maeglin finrod galadriel thingol luthien
  dior elwing elrond elros arwen cirdan beleg ecthelion glorfindel-gondolin glorfindel-valfenda legolas beor barahir
  beren hador hurin huor turin tuor earendil haleth
  tar-aldarion tar-minastir ar-pharazon amandil elendil isildur arvedui aragorn romendacil-ii earnil-ii earnur cirion
  denethor boromir faramir imrahil beregond eorl helm theoden eomer eowyn grima bard beorn ghan-buri-ghan rei-bruxo
  bilbo frodo samwise meriadoc peregrin gollum gimli thorin-ii thrain-ii dain-ii balin telchar azaghal mim
  iluvatar manwe varda ulmo aule yavanna mandos orome tulkas morgoth eonwe gandalf saruman sauron gothmog
  balrog-moria barbarvore azog glaurung smaug ungoliant carcharoth thorondor gwaihir huan bombadil
`.trim().split(/\s+/);

const LIVROS = ['silmarillion', 'senhor-dos-aneis', 'hobbit', 'contos'];
const todos = (condicao) => assert.deepEqual(personagens.filter((p) => !condicao(p)).map(({ id }) => id), []);
const ordem = (lista) => [...lista].sort();

test('todos os da lista estão presentes, uma vez cada', () => {
  assert.deepEqual(ordem(personagens.map(({ id }) => id)), ordem(ESPERADOS));
});

test('a leitura não tem nenhum aviso', () => {
  const avisos = [];
  lerPersonagens(dados, (aviso) => avisos.push(aviso));
  assert.deepEqual(avisos, []);
});

test('lugares e eventos existem no mapa', () => {
  const lugares = new Set(ler('lugares.json').map?.(({ id }) => id) ?? ler('lugares.json').lugares.map(({ id }) => id));
  const lista = ler('eventos.json');
  const eventos = new Set((lista.eventos ?? lista).map(({ id }) => id));
  todos((p) => (p.lugares ?? []).every((id) => lugares.has(id)));
  todos((p) => [...(p.eventos ?? []), ...(p.feitos ?? []).flatMap(({ evento }) => evento ?? [])].every((id) => eventos.has(id)));
});

test('todo personagem e todo vínculo têm livro de origem', () => {
  todos((p) => p.livros?.length && p.livros.every((livro) => LIVROS.includes(livro)));
  todos((p) => ['pais', 'conjuges', 'irmaos', 'criadoPor', 'parentes'].every((campo) => !p[campo] || LIVROS.includes(p.fontes?.[campo])));
});

test('textos dentro do limite de cada nível', () => {
  assert.deepEqual(ordem(personagens.filter(({ nivel }) => nivel === 3).map(({ id }) => id)), ordem(MAIOR_DESTAQUE));
  todos((p) => (p.nivel === 1 ? !p.texto : p.texto.length <= 200));
  todos((p) => (p.nivel === 3 ? p.feitos.length >= 2 && p.feitos.length <= 5 : !p.feitos));
  todos((p) => (p.feitos ?? []).every(({ texto }) => texto.length <= 90));
});

test('tudo tem tradução', () => {
  assert.deepEqual(casas.filter(({ id }) => !ingles.casas[id]), []);
  todos((p) => {
    const en = ingles.personagens[p.id] ?? {};
    return (
      Boolean(p.texto) === Boolean(en.texto) &&
      (p.feitos?.length ?? 0) === (en.feitos?.length ?? 0) &&
      Boolean(p.divergencia) === Boolean(en.divergencia)
    );
  });
  todos((p) => (!p.governante || ingles.interface[p.governante]) && (!p.especie || ingles.interface[p.especie]));
  assert.deepEqual(Object.keys(ingles.personagens).filter((id) => !ESPERADOS.includes(id)), []);
});

test('datas legíveis, e ninguém nasce antes dos pais', () => {
  const ERAS = { 'P.E.': 0, 'S.E.': 10000, 'T.E.': 20000, 'Q.E.': 30000 };
  const ano = (data) => {
    const partes = data?.match(/^(?:c\. )?([PSTQ]\.E\.) (\d+)$/);
    assert.ok(!data || partes, `data ilegível: ${data}`);
    return partes ? ERAS[partes[1]] + Number(partes[2]) : null;
  };
  const porId = new Map(personagens.map((p) => [p.id, p]));
  todos((p) => {
    const nascimento = ano(p.nascimento);
    const morte = ano(p.morte);
    if (nascimento && morte && morte < nascimento) return false;
    return (p.pais ?? []).every((pai) => !nascimento || !ano(porId.get(pai).nascimento) || ano(porId.get(pai).nascimento) < nascimento);
  });
  // Entre Hobbits, o Velho Tûk é o caso extremo: 72 anos. Fora disso, costuma ser alguém posto uma geração acima ou abaixo.
  todos((p) => {
    if (!p.povo.includes('hobbit') || p.geracoes || !p.nascimento) return true;
    return (p.pais ?? []).every((pai) => {
      const idade = porId.get(pai).nascimento?.startsWith('T.E.') ? (p.nascimento.startsWith('Q.E.') ? 3021 : 0) + Number(p.nascimento.match(/\d+/)) - Number(porId.get(pai).nascimento.match(/\d+/)) : 40;
      return idade >= 20 && idade <= 75;
    });
  });
});

const ANTEPASSADOS_DE_ELROND = `
  earendil elwing tuor idril huor rian galdor-hador hareth hador hathol magor malach marach halmir haldan haldar haldad
  belegund bregolas bregor boromir-ladros boron beor turgon elenwe fingolfin finwe indis dior nimloth beren luthien
  barahir emeldir thingol melian galathil galadhon elmo
`.trim().split(/\s+/);

test('a linhagem de Elrond', () => {
  const { forte, suave } = linhagem(lerPersonagens(dados), 'elrond');
  assert.equal(ANTEPASSADOS_DE_ELROND.length, 39);
  assert.deepEqual(ordem(forte), ordem([...ANTEPASSADOS_DE_ELROND, 'elladan', 'elrohir', 'arwen', 'eldarion']));
  assert.deepEqual(ordem(suave), ['celebrian', 'elros']);
});

test('Lúthien acende Melian e para ali', () => {
  const { pessoas, familias } = lerPersonagens(dados);
  const { forte, suave, familias: acesas } = linhagem({ pessoas, familias }, 'luthien');
  assert.ok(forte.has('melian') && forte.has('dior'));
  assert.ok(![...forte, ...suave].some((id) => pessoas.get(id).casa === 'valar'));
  assert.ok(familias.filter(({ tipo }) => tipo === 'criacao').every(({ id }) => !acesas.has(id)));
});

test('os Ainur vêm de Ilúvatar por uma linha própria, e só eles', () => {
  const { pessoas, familias } = lerPersonagens(dados);
  const [criacao, ...outras] = familias.filter(({ tipo }) => tipo === 'criacao');
  assert.deepEqual([criacao.pais, outras], [['iluvatar'], []]);
  assert.deepEqual(ordem(criacao.filhos), ordem([...pessoas.values()].filter(({ povo, id }) => povo?.[0] === 'ainu' && id !== 'iluvatar').map(({ id }) => id)));
  assert.deepEqual(ordem(linhagem({ pessoas, familias }, 'mandos').suave), ['irmo', 'nienna', 'vaire']);
});

test('a linhagem de Aragorn', () => {
  // Pelo pai, dos Chefes aos reis do norte e a Númenor; por Fíriel, os reis de Gondor; e a família de Gilraen.
  const ANTEPASSADOS = `
    arathorn-ii arador argonui arathorn-i arassuil arahad-ii aravorn aragost arahad-i araglas aragorn-i aravir aranuir
    arahael aranarth arvedui araphant araval arveleg-ii arvegil argeleb-ii araphor arveleg-i argeleb-i malvegil
    celebrindor celepharn mallor beleg-arthedain amlaith earendur-arnor elendur valandur tarondor-arnor tarcil arantar
    eldacar-arnor valandil isildur elendil amandil numendil earendur-andunie valandil-andunie elatan silmarien
    tar-elendil tar-amandil vardamir elros
    firiel ondoher calimehtar narmacil-ii telumehtar tarondor minastan minardil hyarmendacil-ii aldamir eldacar valacar
    vidumavi vidugavia romendacil-ii calmacil-gondor atanatar-ii hyarmendacil-i ciryandil earnil-i tarciryan siriondil
    atanatar-i turambar-gondor romendacil-i ostoher anardil earendil-gondor cemendur meneldil anarion
    gilraen dirhael ivorwen
  `.trim().split(/\s+/);
  const { forte, suave } = linhagem(lerPersonagens(dados), 'aragorn');
  assert.deepEqual(ordem(forte), ordem([...ANTEPASSADOS, ...ANTEPASSADOS_DE_ELROND, 'eldarion']));
  assert.deepEqual(ordem(suave), ['arwen']);
});

test('a linhagem de Frodo', () => {
  // Pelo pai, Bolseiros, Bolgers e Boffins; pela mãe, Brandebuques e Tûks. Bilbo o criou, e Bucca é um antepassado incerto:
  // nenhum dos dois acende.
  const ANTEPASSADOS = `
    drogo fosco rubi-bolger largo tanta-corneteiro adalgar balbo berila gundahar dina-diggle buffo hera-bembom gundolfo
    alfrida primula-brandebuque gorbadoc mirabela marmadoc adaldrida gerontius adamanta madoc hanna-valeouro
    fortimbras-i gormadoc malva-teimao ferumbras-ii gorhendad isumbras-iii isengrim-ii isumbras-i
  `.trim().split(/\s+/);
  const { forte, suave } = linhagem(lerPersonagens(dados), 'frodo');
  assert.deepEqual(ordem(forte), ordem(ANTEPASSADOS));
  assert.deepEqual(ordem(suave), []);
});
