# Guia de edição

Como mudar o que aparece no mapa: lugares, eventos, criaturas, personagens, vidas, reinos, relevo e traduções. Quase tudo se faz só nos arquivos de `dados/`. A apresentação do projeto está no [README](../README.md).

- [Arquivos](#arquivos)
- [Eventos](#eventos), com [viagens dia a dia](#viagens-dia-a-dia)
- [Lugares](#lugares), com [fichas](#fichas) e [construções](#construções)
- [Criaturas](#criaturas)
- [Personagens](#personagens)
- [Vidas](#vidas)
- [Reinos](#reinos)
- [Inglês](#inglês)
- [Relevo](#relevo) e [blocos do mapa](#blocos-do-mapa)
- [Arquivos novos e uso sem internet](#arquivos-novos-e-uso-sem-internet)

Um item com erro fica fora do mapa, sem derrubar o resto, e o console do navegador diz o que corrigir.

## Arquivos

| Caminho | Conteúdo |
| --- | --- |
| `js/main.js` | Carga e laço de desenho |
| `js/terreno.js` | Formas do mapa: relevo, mar, rios e florestas |
| `js/encostas.js` | Malha mais fina das montanhas, com as quinas da rocha |
| `js/aparencia.js` | Aparência do solo, da água e das matas: cores, grotas, ondas e névoa |
| `js/efeitos.js` | Fogo, clarões, fumaça e poeira dos eventos |
| `js/construcoes.js` | Maquetes dos lugares e cor das luzes de cada um à noite (`LUMES`) |
| `js/materiais.js` | Pedra, telha, madeira, folhagem, pelo e escama das construções e criaturas, e as luzes da noite |
| `js/organico.js` | Funde as partes do corpo das criaturas em uma peça só |
| `js/camera.js` | Câmera, por mouse, toque e teclado |
| `js/animacoes.js` | Eventos e tipos de etapa |
| `js/criaturas.js` | Modelos e movimento das criaturas |
| `js/figuras.js` | Figuras usadas em eventos e criaturas |
| `js/interface.js` | Menus, reprodutor e nomes |
| `js/busca.js` | Busca e ficha dos lugares |
| `js/linha.js` | Linha do tempo e sequência de eventos |
| `js/abertura.js` | Tela de abertura, com as portas que se acendem |
| `js/rotas.js` | Caminhos, linhas e marcas das rotas |
| `js/viagens.js` | Calendário e viajantes dia a dia |
| `js/som.js` | Som ambiente |
| `js/idioma.js` | Escolha do idioma e tradução |
| `js/personagens.js` | Personagens nas fichas e nos eventos |
| `js/vidas.js` | Leitura e conferência das vidas, e o passeio pelas paradas |
| `js/passeio.js`, `js/painel-vida.js` | Vida no mapa: câmera, eras, linha e painel |
| `js/trajeto.js` | Linha entre as paradas de uma vida ou os pontos de uma medida |
| `js/medida.js` | Contas da régua: milhas, dias de viagem, avisos e endereço |
| `js/regua.js` | Régua no mapa: painel, linha e pontos |
| `js/reinos.js` | Leitura e conferência dos reinos, e as fronteiras tiradas do relevo |
| `js/tinta.js` | Cores dos reinos sobre o solo |
| `js/painel-reinos.js` | Botão e painel dos reinos |
| `js/ano.js` | Contas de um ano: fronteiras, governantes, lugares e evento mais próximo |
| `js/regua-do-ano.js` | Régua em que se escolhe o ano |
| `arvore.html`, `js/arvore.js` | Página da árvore genealógica |
| `js/parentesco.js` | Leitura dos personagens e linhagens |
| `js/disposicao.js` | Posição das caixas e linhas da árvore |
| `js/quadro.js`, `js/miniatura.js` | Desenho da árvore, zoom e miniatura |
| `js/cartao.js`, `js/destaque.js`, `js/lista.js`, `js/grupos.js` | Cartão, painel Destacar e lista |
| `js/comum.js` | O que as duas páginas usam |
| `testes/` | Testes automáticos |
| `sw.js` | Cópia do site para uso sem internet |
| `dados/` | Lugares, fichas, eventos, criaturas, personagens, vidas, reinos, reinados, relevo e textos em inglês, em JSON |
| `vendor/` | Three.js 0.188.0 e a letra Alegreya Sans |

## Eventos

Um evento novo só precisa de um item em `dados/eventos.json`:

```json
{
  "id": "exemplo",
  "era": 3,
  "data": "2941",
  "anos": [2941, 2941],
  "titulo": "Exemplo",
  "descricao": "Texto mostrado antes da primeira etapa.",
  "foco": { "x": 430, "y": 280, "distancia": 165 },
  "duracao": 12,
  "lugares": ["bri", "valfenda"],
  "etapas": [
    { "tipo": "rota", "inicio": 2, "fim": 10, "data": "Primavera", "texto": "Legenda da etapa.", "pontos": [[121, 0], [304, -12], [417, -10]] }
  ]
}
```

- `foco` do evento: vista geral da câmera. `x` e `y` em milhas; `distancia` em unidades da cena (1 unidade = 10 milhas). Opcionais: `inclinacao` (0 = a pino) e `giro`, em radianos.
- `duracao`, `inicio` e `fim`: segundos. As etapas ficam em ordem de `inicio`.
- Na linha do tempo e na sequência, os eventos de cada era seguem a ordem do arquivo.
- `lugares` (opcional): ids de `lugares.json` cujos nomes ganham prioridade durante o evento.
- `escuridao` (opcional, de 0 a 1) e `ruinas` (opcional, ids de lugares): luz do mapa e construções em ruínas no início do evento.
- `ausentes` (opcional, ids de lugares): o que ainda não foi fundado, ou já não existe, na época do evento. Fica sem nome e sem construção, a menos que uma etapa `fundar` o erga.
- `antigas` (opcional, ids de lugares): o que ainda está como na era anterior, com o nome, a construção e o estado de então. É assim que Minas Morgul volta a ser Minas Ithil no ano 2.
- `nomes` (opcional): outros nomes da época, como `{ "rohan": "Calenardhon" }`.
- `submersas` (opcional, ids de camadas): terras que já afundaram quando o evento começa.
- Toda etapa aceita `data`, `texto`, `foco`, `ate` (segundo em que ela some), `aproximado`, `escuridao` (luz do mapa ao fim da etapa) e `arruina` (id do lugar que fica em ruínas no meio dela). Só etapas com `texto` ou `foco` movem a câmera; sem `foco`, o enquadramento é automático.

| `tipo` | O que mostra | Campos obrigatórios | Opcionais |
| --- | --- | --- | --- |
| `rota` | Linha que avança | `pontos` (2 ou mais) | `marca` (`ponto`, `anel` ou `silmaril`), `cor` |
| `exercito` | Tropa ou personagem em marcha; com 1 ponto, fica parado | `pontos`, `povo` ou `figura` | `nome`, `tamanho` (1 a 3), `quantos` |
| `navios` | Frota | `pontos`, `povo` | `nome`, `tamanho` (1 a 3), `quantos`, `figura` |
| `voo` | Criatura ou barco no ar | `pontos` (2 ou mais), `figura` | `nome`, `quantos`, `altitude`, `queda` |
| `fogo` | Incêndio | `pontos` (2 ou mais) ou `x` e `y` | `raio`, `derruba` (id do lugar cuja construção desaba) |
| `sombra` | Nuvem de escuridão | `pontos` (2 ou mais) ou `x` e `y` | `raio` |
| `erupcao` | Fumaça e lava | `x`, `y` | `forca`, `brasas` (`false` deixa só a poeira) |
| `onda` | Onda que varre o caminho | `pontos` (2 ou mais) | `largura`, `altura` |
| `afundar` | Terra que submerge | `camada` (`beleriand`, `numenor`, `aman` ou `tol-eressea`) | `ergue` (`true` faz a terra surgir) |
| `fundar` | Construção que se ergue | `lugar` (um id ou uma lista) | `de` (parte já pronta no começo, de 0 a 1) |

- `povo`: `elfos`, `teleri`, `homens`, `anoes`, `numenor`, `valinor`, `ents`, `hobbits` ou `sombra`.
- `figura` em `voo`: `dragao`, `nazgul`, `aguia` ou `barco`. Em `exercito`: `ungoliant`, `melkor`, `orome`, `carcharoth`, `glaurung` ou `urso`. Em `navios`: `vela` (padrão), `cisne` ou `ilha`.
- O movimento se ajeita ao relevo sozinho. Tropas saem até 14 milhas da linha dada, e rotas até 8, para contornar cumes, e navios se afastam da praia; o primeiro e o último ponto valem à risca. Comece as tropas em terra e os navios na água.
- Uma tropa da `sombra` e outra de qualquer povo que cheguem a cerca de 20 milhas uma da outra lutam enquanto as duas estiverem ali.

Um evento com erro fica fora da lista, e o console do navegador diz o que corrigir.

### Viagens dia a dia

Um evento também pode comparar viajantes por data, como "Caminhos da Guerra do Anel". Ele usa `calendario` e `viajantes` no lugar de `duracao`, `descricao` e `etapas`:

```json
"calendario": { "inicio": "23/9/3018", "fim": "20/10/3018", "ritmo": [{ "ate": "30/9", "segundos": 2 }, { "ate": "20/10", "segundos": 1 }] },
"viajantes": [
  { "nome": "Frodo", "cor": "#b3243a", "percurso": [
    { "dia": "23/9 18h", "pontos": [[0, 0]], "texto": "Deixa a Vila-dos-Hobbits." },
    { "dia": "29/9 21h", "ate": "30/9 10h", "pontos": [[64, 7], [121, 0]], "texto": "Chega a Bri." },
    { "dia": "20/10", "pontos": [[196, -6], [417, -10]], "texto": "Chega a Valfenda." }
  ] },
  { "nome": "Aragorn", "cor": "#1c6a94", "percurso": [
    { "dia": "23/9", "ate": "29/9 20h", "pontos": [[112, 5]], "texto": "Espera por Frodo." },
    { "dia": "30/9 10h", "com": "Frodo", "texto": "Guia os hobbits." }
  ] }
]
```

- Datas: `dia/mês`, com ano (`23/9/3018`) ou hora (`23/9 18h`) se preciso; sem hora, vale o meio-dia. É o calendário do Condado: todo mês tem 30 dias, e há dois dias de Yule entre dezembro e janeiro.
- `ritmo`: quantos segundos dura cada dia, até a data dada. A duração do evento sai dessa conta.
- Cada parada do `percurso` diz quando ele chega (`dia`) e, se demorar, quando parte (`ate`). O último par de `pontos` é o lugar da parada; os outros são o caminho até lá. A primeira parada tem um par só. Uma parada só com `texto` deixa o viajante onde está.
- `com`: ele viaja junto com outro, que precisa vir antes na lista, até a parada seguinte ou até `ate`.
- `texto`: o que aparece no painel a partir daquele dia.

Esses eventos aparecem na lista, mas não na sequência, porque recontam o que outros já mostram.

## Lugares

Cada lugar é um item de `dados/lugares.json`:

```json
{ "id": "moria", "nome": "Moria", "tipo": "fortaleza", "importancia": 1, "x": 403, "y": 166, "eras": [1, 2, 3], "nomes": { "1": "Khazad-dûm", "2": "Khazad-dûm" } }
```

- `tipo`: `regiao`, `mar`, `agua`, `serra`, `mata`, `ilha`, `cidade`, `fortaleza`, `pico` ou `marco`.
- `importancia`: 1 aparece sempre, 2 e 3 só com o mapa mais perto.
- `x` e `y`: milhas, como no relevo.
- `eras`: eras em que o lugar aparece (`0` são os Anos das Árvores).
- Opcionais: `nomes` (nome diferente em cada era), `ruinas` (eras em que a marca fica vazada), `lado` (posição preferida do nome: `direita`, `esquerda`, `acima` ou `abaixo`), `vista` (graus que a câmera gira ao visitar o lugar; sem ela, olha para o norte), `construcao` e `aproximado`.
- Para a busca e a ficha, também opcionais: `classe` (o que o lugar é, como `"Vulcão"`; sem ela, vale o `tipo`) e `busca` (lista de outros nomes pelos quais ele é encontrado).

Quando dois nomes não cabem juntos, fica o mais importante.

A régua mede a partir de `x` e `y`, sem nada a acrescentar. Os ritmos de viagem, em milhas por dia, estão em `RITMOS`, no começo de `js/medida.js`. No endereço, um ponto fora dos lugares é escrito como `x:y`: `?era=3&medir=edoras,430:280`.

### Fichas

O texto de cada lugar está em `dados/fichas.json`, com o `id` como chave. Se ele muda com a era, use um texto para cada grupo de eras:

```json
"tharbad": {
  "2": "Porto de rio no Gwathló, na passagem entre o norte e o sul.",
  "3": "Cidade da antiga ponte sobre o Gwathló. Ficou deserta depois das grandes enchentes do ano 2912."
}
```

A chave junta as eras em que o texto vale: `"012"` serve para as três primeiras. Um lugar sem texto mostra só o nome. A lista de eventos da ficha sai do campo `lugares` de cada evento.

### Construções

O campo `construcao` põe uma maquete no lugar. Pode ser só o nome do modelo ou um objeto:

```json
"construcao": { "modelo": "porto-humano", "giro": 45, "tamanho": 1, "desvio": [-15, 15] }
```

- Modelos para qualquer lugar: `cidade-humana`, `cidade-elfica`, `porto-humano`, `porto-elfico`, `fortaleza`, `fortaleza-sombria`, `salao-anao` e `ruina`. Cada lugar que já vem no mapa tem um modelo próprio, com o mesmo nome do `id` (como `umbar` e `fornost`), em `js/construcoes.js`; alguns mudam conforme a era ou têm uma versão em ruínas. Os genéricos servem para os lugares que você acrescentar. Se o nome estiver errado, o console lista todos.
- `giro`: graus, no sentido horário. Com 0, a frente fica para o sul.
- `desvio`: milhas para leste e para o sul, a partir de `x` e `y`.
- `planicie` (raio, em milhas) e `nivel` (altura) ajustam o terreno aplainado em volta.
- As serras ao sul de uma construção são rebaixadas, para nenhum pico a encobrir. `"encoberto": true` as mantém inteiras.
- `aumento` limita quanto a maquete cresce quando vista de longe (padrão 1,6; use 1 para não crescer).

Um lugar em `ruinas` cujo modelo não tem versão em ruínas usa `ruina` sozinho. As maquetes são desenhadas em código, sem arquivos externos, e ficam bem maiores que a escala do mapa. Elas interpretam as descrições dos livros; onde o texto não detalha, a inspiração são ilustrações conhecidas e os filmes.

## Criaturas

Cada criatura é um item de `dados/criaturas.json`:

```json
{ "id": "ents", "nome": "Ents", "modelo": "ent", "eras": [2, 3], "quantos": 5, "pontos": [[385, 292], [425, 290], [458, 310], [410, 360]], "velocidade": 3.5, "espalhados": true, "paradas": true, "someEm": ["abismo-de-helm"] }
```

- `modelo`: `aguia`, `dragao`, `nazgul`, `glaurung`, `ent`, `aranha`, `mumak`, `cavalo`, `lobo`, `lobisomem`, `carcharoth`, `urso`, `trol`, `balrog`, `vigia`, `ungoliant` ou `orome`.
- Trajeto: `pontos` (três ou mais, em milhas; o último se liga ao primeiro) ou um círculo, com `x`, `y` e `raio`. Só com `x` e `y`, a criatura fica no lugar, sem precisar de `velocidade`; `giro` a vira, em graus, no sentido horário (com 0, olha para o sul).
- `velocidade`: milhas do mapa por segundo.
- Opcionais: `quantos`, `tamanho` (1 é o normal), `altitude` (para quem voa, em unidades da cena), `espalhados` (cada uma em um ponto do trajeto, em vez de em bando), `paradas` (anda e para), `clareira` (milhas sem árvores de cada lado de `pontos`, para ela ser vista na mata) e `aproximado`.
- `someEm`: ids dos eventos em que ela sai de cena, por participar deles ou não existir na época. Use `"todos"` para que saia em qualquer evento.

As criaturas são bem maiores que a escala do mapa. Uma criatura com erro fica de fora, e o console diz o que corrigir.

## Personagens

Cada pessoa da árvore é um item de `personagens`, em `dados/personagens.json`. A posição na tela é calculada sozinha:

```json
{ "id": "exemplo", "nome": "Exemplo", "genero": "f", "povo": ["elfo"], "casa": "finwe", "eras": [1], "nivel": 2, "pais": ["finwe", "indis"], "texto": "Quem é, em até 200 letras.", "lugares": ["gondolin"], "livros": ["silmarillion"], "fontes": { "pais": "silmarillion" } }
```

- `povo`: `elfo`, `meio-elfo`, `homem`, `hobbit`, `anao`, `ainu`, `ent`, `orque`, `monstro`, `animal` ou `outro`. `especie` troca a palavra mostrada no cartão, como `"Dragão"`.
- `casa`: o `id` de um item de `casas`, no começo do arquivo. É o título que aparece sobre o grupo.
- `nivel`: 1 é só o nome, 2 tem `texto`, e 3 tem também `feitos`, de 2 a 5, com até 90 letras cada: `{ "texto": "…", "evento": "queda-de-gondolin" }`.
- Parentes, sempre em listas de `id`: `pais`, `conjuges`, `criadoPor`, `parentes` e `irmaos` (só quando os pais são desconhecidos). Basta escrever de um lado: filhos e irmãos saem de `pais`.
- `geracoes`: há gerações sem nome entre a pessoa e `pais`; use o número delas ou `true`, se não se sabe. `incerto`: o livro não explica o parentesco. `criacao`: só para os Ainur.
- Opcionais: `outros` (outros nomes), `busca` (nomes que só a busca conhece), `governante` (título), `nascimento` e `morte` (`"T.E. 2931"`, `"c. S.E. 1600"`), `eventos` e `divergencia` (o que diz outra versão).
- `livros` e `fontes`: `silmarillion`, `senhor-dos-aneis`, `hobbit` ou `contos`. Todo vínculo precisa de fonte.

O inglês fica em `dados/personagens-ingles.json`, com o `id` como chave. Um vínculo com erro fica de fora, e o console diz qual. Com o [Node](https://nodejs.org/) 22, `node --test testes/*.test.js` confere os dados e o desenho; ao acrescentar alguém, inclua o `id` na lista de `testes/dados-personagens.test.js`.

## Vidas

Cada vida é um item de `vidas`, em `dados/vidas.json`, com as paradas em ordem. Ela entra sozinha na busca, na lista de eventos e no cartão da pessoa na árvore:

```json
{
  "id": "elendil",
  "paradas": [
    { "lugar": "romenna", "era": 2, "ano": "S.E. 3319", "texto": "O que aconteceu ali, em uma ou duas frases.", "fonte": "silmarillion", "evento": "queda-de-numenor" }
  ]
}
```

- `id`: o mesmo de `dados/personagens.json`, de onde vêm o nome e os outros nomes que a busca aceita.
- `lugar` e `era`: um lugar de `dados/lugares.json` que exista naquela era (0 a 3). São pelo menos três paradas, e as eras não podem voltar atrás. O mesmo lugar pode se repetir.
- `texto`: até 200 letras, no presente.
- `fonte`: `silmarillion`, `senhor-dos-aneis`, `hobbit` ou `contos`, o livro em que a parada foi conferida.
- Opcionais: `ano` (`"T.E. 2941"`, `"c. S.E. 1600"`), só quando o livro o dá; sem ele, aparece a era. `evento`, para o botão **Ver evento**. `incerto: true` mostra de qual livro veio a parada; use quando os livros divergem e sempre que a fonte for `contos`.

O inglês fica no grupo `vidas` de `dados/ingles.json`. Uma vida com erro fica de fora, e o console diz qual e por quê. `node --test testes/*.test.js` confere também o tamanho dos textos, as traduções e as fontes.

## Reinos

Os reinos ficam em `dados/reinos.json`, em três partes. `reinos` dá o nome e a cor de cada um; `areas`, até onde ele ia; e `momentos`, quem havia em cada época. A mesma área pode valer em vários momentos:

```json
"reinos": { "rohan": { "nome": "Rohan", "cor": "#f2cf63" } },
"areas": {
  "rohan": {
    "reino": "rohan",
    "fonte": "contos",
    "onde": "Cirion e Eorl, os limites da dádiva",
    "fronteira": [
      { "rio": "Isen", "de": [178, 460], "ate": [318, 419] },
      { "pontos": [[326, 398], [352, 388]], "vago": true },
      { "serra": "Montanhas Brancas", "de": [529, 579], "ate": [328, 516] }
    ]
  }
},
"momentos": [
  { "id": "cinturao-de-melian", "era": 0, "titulo": "O Cinturão de Melian", "data": "1497", "reinos": [
    { "area": "doriath", "limites": "Neldoreth, Region e uma faixa a oeste do Sirion, dentro do Cinturão de Melian" }
  ] }
]
```

- `fronteira`: os trechos em ordem, dando a volta no reino. Um trecho segue um `rio`, uma `serra` ou uma `costa` de `relevo.json`, do ponto `de` ao ponto `ate`, ou une `pontos` soltos. As posições são em milhas, como em `lugares.json`.
- `vago`: o livro não descreve aquele lado. A cor some aos poucos ali, e, se isso valer para mais da metade da volta, o painel avisa que a fronteira é aproximada.
- `fonte`: o livro, com os mesmos nomes usados nas vidas. `onde` diz o trecho, para quem quiser conferir; não aparece no site.
- `nomeEm`: onde escrever o nome do reino, ou o `id` do lugar que já traz esse nome. Só é preciso se o reino não for um lugar do mapa com o mesmo `id`.
- `ilhas`: nomes de costas inteiras que também são do reino.
- `nomes`, em um momento: o nome de um lugar naquela época, com o `id` dele como chave, como `{ "rohan": "Calenardhon" }`.
- Um momento também pode mudar o mapa enquanto está ligado. Tudo isto é opcional:
  - `ausentes`: lugares que ainda não existiam.
  - `ruinas`: lugares que já estavam em ruínas.
  - `antigas`: lugares que ainda eram como na era anterior, com o nome, a construção e o estado de então.
  - `submersas`: terras que já estavam no fundo do mar.
  - `semCriaturas`: criaturas de outra época, pelos ids de `criaturas.json`.
- `data` é o que o painel mostra.
- Um momento com erro fica de fora, e o console diz o que corrigir. Depois de mudar algo, rode `node --test testes/reinos.test.js`.

### Ano por ano

Uma era com `extremos` em `reinos.json` ganha a régua, e nela se vai a qualquer ano. Só os Anos das Árvores não têm:

```json
"extremos": { "1": [1, 587], "2": [1, 3441], "3": [1, 3019] },
"submersas": { "2": { "numenor": 3319, "aman": 3319 } },
"fases": { "3": [
  { "area": "rohan", "anos": [2510, 3019], "limites": "Do Isen ao Anduin, e de Fangorn às Montanhas Brancas" }
] },
"momentos": [
  { "id": "nasce-rohan", "era": 3, "titulo": "Nasce Rohan", "ano": 2510, "anos": [2510, 2545] }
]
```

- `fases`: em que anos vale cada área, com o primeiro e o último incluídos. Duas fases do mesmo reino não se cruzam.
- `submersas`: desde que ano o mar cobre uma camada do relevo, por era.
- `conhecidaAte`, em uma fase: último ano em que os livros descrevem aquela fronteira. Depois dele, o painel avisa de quando ela é.
- Um momento dessas eras é só um título: `ano` é aonde os botões levam, e `anos`, de quando a quando o título aparece.
- Lugares e criaturas dizem o próprio tempo, em `"anos": { "3": … }`:
  - Lugar: `desde` e `ate`, o primeiro e o último ano em que aparece; `ruinaDesde`, o ano em que cai; `antigaAte`, o último em que é como na era anterior; `nome`, outro nome, com `nomeAte` ou `nomeDesde`. Um lugar que os livros não datam entra com o primeiro fato datado que o cita; sem nenhum, aparece a era toda.
  - Criatura: o primeiro e o último ano.
- Todo evento traz `anos`, o começo e o fim da `data`, para o painel achar o mais próximo.

Quem governava fica em `dados/reinados.json`, por era e por reino:

```json
"rohan": {
  "fonte": "senhor-dos-aneis",
  "onde": "Apêndice A, Os Reis da Marca",
  "reinados": [
    { "pessoa": "helm", "nome": "Helm", "papel": "rei", "de": 2741, "ate": 2759 },
    { "pessoa": "wulf", "nome": "Wulf", "papel": "usurpador", "de": 2758, "ate": 2759, "junto": true }
  ]
}
```

- `pessoa`: o `id` dela em `personagens.json`. `nome` é o que o painel escreve, e precisa ser o nome ou um dos `outros` da pessoa.
- `papel`: `rei`, `rainha`, `regente`, `regente-do-rei`, `usurpador` ou `senhor`, que aparece sem o ano do começo.
- `de` e `ate`: no ano da troca valem os dois, e o painel escreve "Helm; depois Fréaláf". Use `0` em `de` para quem já governava antes da era ou desde o começo do reino.
- `semData`: os livros não dão o ano do começo, e ele não aparece no painel.
- `junto`: governa ao lado de outro.
- Uma lista vazia diz que os livros não dão nenhum nome.

Depois de mudar algo, rode `node --test testes/ano.test.js`.

## Inglês

O site é escrito em português, e `dados/ingles.json` liga cada texto à tradução:

```json
"eventos": {
  "Queda de Gondolin": "Fall of Gondolin",
  "Gondolin arde.": "Gondolin burns."
}
```

- Vale para qualquer texto que aparece no mapa: nomes, classes, títulos, datas, descrições, legendas, fichas e interface. O texto em português precisa estar igual ao original, com a mesma pontuação.
- Um texto sem tradução aparece em português. Por isso, um evento novo funciona sem mexer neste arquivo; e, ao mudar um texto em português, é preciso mudá-lo aqui também.
- Os grupos (`interface`, `lugares`, `fichas`, `criaturas`, `eventos`, `vidas` e `reinos`) só organizam o arquivo. Um texto repetido precisa de uma tradução só.
- `{nome}` e outras palavras entre chaves são trocadas pelo valor: mantenha-as como estão.

Se o arquivo tiver erro, o site abre em português, e o console diz onde está o erro.

## Relevo

Tudo é desenhado a partir de `dados/relevo.json`, em milhas contadas da Vila-dos-Hobbits (x para leste, y para o sul). Itens com `"aproximado": true` não têm posição confirmada nos mapas oficiais.

`celula` é o detalhe da malha, em milhas: menor deixa as montanhas mais recortadas e o mapa mais pesado. `celulaSimples` vale para celulares. Nas montanhas, cada quadrado da malha é dividido de novo: veja `PARTES_DA_ENCOSTA`, em `js/terreno.js`.

`passos` abre passagens nas serras, para tropas e rotas não escalarem os cumes: `pontos` é a linha da passagem. São opcionais `largura` (milhas de cada lado; o normal é 13) e `fundo` (parte da altura da serra que sobra no meio; o normal é 0.3).

Nas `regioes`, a `cor` diz também o clima. Tons de areia ressecam o chão, os quase pretos o cobrem de cinzas e escurecem as pedras, os quase brancos trazem neve, e os vermelhos dão pedra vermelha.

As texturas `texturas/terra.png` (grão do chão) e `texturas/mar.png` são originais e podem ser trocadas por qualquer imagem que se repita sem emendas.

## Desenhos da interface

O visual segue as Portas de Durin. Os desenhos são arquivos SVG, fáceis de trocar:

- `texturas/porta-topo.svg` (384 × 300), `porta-meio.svg` (a parte que estica) e `porta-base.svg` (384 × 36) formam a porta do painel, quando há altura na janela. Com pouca altura, no celular e em "Caminhos da Guerra", o painel é um arco simples, feito em `css/estilo.css`.
- A tela de abertura usa as mesmas três partes, sem a moldura reta (`#solta` no endereço da imagem). A luz acompanha o carregamento: até 70% são os arquivos que chegam, e o resto é a montagem do mapa (`acender`, em `js/main.js`).
- `texturas/icone.svg` é o ícone da aba, e `texturas/icone-inicio.png` (180 × 180), o da tela inicial do celular.
- `texturas/ornamentos.svg` guarda os ícones, os símbolos das eras, o arco, o caracol e a estrela do fio. Cada um é um `symbol` com `id`, e a cor vem do texto ao redor.

O desenho da porta é adaptado do original de J.R.R. Tolkien: não é coberto pela licença MIT do código.

## Blocos do mapa

O mapa principal está em `dados/relevo.json`. Aman (`dados/aman.json`) e as terras do despertar dos Elfos, com Cuiviénen (`dados/leste.json`), são blocos à parte, baixados só quando se escolhe uma era em que aparecem. Cada bloco extra é um item de `meta.blocos`, em `relevo.json`:

- `arquivo`: JSON com as `camadas` do bloco, no mesmo formato de `relevo.json`.
- `camadas`: ids dessas camadas, para os eventos poderem citá-las antes de o arquivo ser baixado.
- `eras`: eras em que ele aparece. A névoa das bordas e a câmera se ajustam sozinhas.
- `limites`: em milhas, encostado no mapa principal e com o mesmo `norte` e `sul`.
- `celula` e `celulaSimples`: tamanho dos triângulos no computador e em telas de toque; quanto maior, mais leve.

Uma camada de relevo aceita ainda:

- `acompanha`: id de outra camada; quando um evento afunda aquela, esta afunda junto.
- `some`: com `"veu"`, a terra se desvanece em vez de afundar. É assim que Aman deixa o mundo.
- `gelo`: com `true`, a terra é pintada como gelo.
- `ilhas`: contornos de terra dentro de um lago.

Uma floresta aceita `silenciosa`: a lista das eras em que nenhum pássaro canta nela, como Trevamata na Terceira Era.

Um pico aceita `neve`: a fração da altura em que a neve começa (0,4 cobre do meio para cima).

Tolkien não deixou mapa detalhado de Aman nem a largura do Grande Mar. Aqui o contorno é dedução, o oceano está encurtado e tudo em Aman tem `aproximado`. As posições relativas seguem os textos e os esboços do *Ambarkanta*. Os Anos das Árvores mostram o fim do período, pouco antes do Escurecimento de Valinor.

O leste também é dedução. Para Cuiviénen, o mapa usa cerca de 450 milhas a leste do Mar de Rhûn, distância atribuída a *The Nature of Middle-earth*; outros textos dão 200 milhas, ou 2.000 a partir de Eglarest. O contorno do Mar de Helcar e das Orocarni é próprio.

Outros lugares são conhecidos só pelos textos ou por mapas pouco detalhados, e a posição é aproximada: Rhosgobel fica na borda oeste de Trevamata, entre a Carrocha e a Estrada Velha da Floresta, como em *Contos Inacabados* (outros textos sugerem um ponto mais ao sul); Framsburg, junto às nascentes do Anduin; Dorwinion, a noroeste do Mar de Rhûn; Tarn Aeluin, no leste de Dorthonion; Cabed-en-Aras, no Teiglin, a oeste de Brethil; e Oromet, a oeste de Andúnië.

## Arquivos novos e uso sem internet

Com conexão, vale sempre a versão publicada: não é preciso mudar nada em `sw.js` ao editar um arquivo. Ao criar ou apagar um arquivo usado pelo mapa ou pela árvore, atualize a lista `ARQUIVOS`, no começo de `sw.js`. Se um arquivo da lista não existir, nada é guardado para quem visita pela primeira vez.
