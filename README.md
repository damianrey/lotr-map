# Mapa 3D das Eras

Mapa 3D interativo da Terra-média e de Aman, dos Anos das Árvores à Terceira Era. Site estático em HTML, CSS e JavaScript, sem build.

**Abrir o mapa:** <https://damianrey.github.io/lotr-map/>

Troque de era, explore o relevo, encontre criaturas em suas regiões e reproduza 19 acontecimentos, da Grande Jornada dos Eldar à Destruição do Anel. Funciona em computador e celular, com temas claro e escuro.

Precisa de um navegador com WebGL 2 e *import maps*: Chrome ou Edge 108, Firefox 121, Safari 16.4 ou mais recentes.

## Rodar localmente

```
python -m http.server
```

Depois abra <http://localhost:8000>. Abrir o `index.html` direto do disco não funciona, porque o navegador bloqueia módulos em `file://`.

O endereço guarda a era escolhida (`?era=0` para os Anos das Árvores, `?era=1`, `?era=2` ou `?era=3`) e pode ser compartilhado.

## Publicar no GitHub Pages

1. Crie um repositório no GitHub e envie todos os arquivos desta pasta, com o `index.html` na raiz.
2. No repositório, abra **Settings → Pages**.
3. Em **Build and deployment**, escolha **Deploy from a branch**, a branch `main` e a pasta `/ (root)`. Salve.
4. Em alguns minutos o site fica em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

Não há build. Os caminhos são relativos e funcionam em qualquer subdiretório. O arquivo vazio `.nojekyll` faz o GitHub servir os arquivos como estão. Depois disso, cada envio para a `main` atualiza o site.

Em uma cópia com outro endereço, troque o endereço em `og:url` e `og:image`, no `index.html`: são a prévia mostrada quando o link é compartilhado (`texturas/previa.jpg`).

## Controles

| Ação | Mouse | Toque | Teclado (com o mapa em foco) |
| --- | --- | --- | --- |
| Mover | Arrastar | Um dedo | Setas |
| Girar e inclinar | Arrastar com o botão direito | Dois dedos | Q e E, R e F |
| Zoom | Roda | Pinça | + e − |
| Mapa todo | Botão | Botão | 0 ou Home |
| Reproduzir e pausar | Botão | Botão | Espaço |

A caixa **Criaturas** liga e desliga as criaturas, e o navegador lembra a escolha. Elas aparecem ao aproximar o mapa.

Na barra do evento, as setas avançam e voltam 2 segundos. Esc fecha os menus.

### Acessibilidade

- Tudo funciona pelo teclado. Em **Ajuda** há botões que substituem os gestos de mover, girar e inclinar.
- Os nomes do mapa são desenhados em um canvas; uma lista oculta, por era, os entrega aos leitores de tela. A legenda de cada etapa é anunciada quando muda.
- Com `prefers-reduced-motion`, os eventos não começam sozinhos, as criaturas ficam paradas e a câmera e as trocas de era não deslizam.
- O alto contraste do sistema é respeitado.

### Desempenho

O mapa só é redesenhado quando algo muda. Com criaturas à vista, são até 30 quadros por segundo; desligá-las poupa bateria. Em telas de toque, texturas e sombras têm metade da resolução, e a sombra acompanha com menos frequência as terras que se movem. Aman só é baixada nas eras em que existe. Se os quadros ficarem lentos, a nitidez diminui sozinha.

## Estrutura

| Caminho | Conteúdo |
| --- | --- |
| `js/main.js` | Carga e laço de desenho |
| `js/terreno.js` | Relevo, mar, rios e florestas |
| `js/construcoes.js` | Maquetes dos lugares |
| `js/camera.js` | Câmera, por mouse, toque e teclado |
| `js/animacoes.js` | Eventos e tipos de etapa |
| `js/criaturas.js` | Modelos e movimento das criaturas |
| `js/figuras.js` | Figuras usadas em eventos e criaturas |
| `js/interface.js` | Menus, reprodutor e nomes |
| `dados/` | Lugares, eventos, criaturas e relevo, em JSON |
| `vendor/` | Three.js 0.188.0 |

## Blocos do mapa

O mapa principal está em `dados/relevo.json`. Aman é um bloco à parte, em `dados/aman.json`, baixado só quando se escolhe uma era em que ela existe. Cada bloco extra é um item de `meta.blocos`, em `relevo.json`:

- `arquivo`: JSON com as `camadas` do bloco, no mesmo formato de `relevo.json`.
- `camadas`: ids dessas camadas, para os eventos poderem citá-las antes de o arquivo ser baixado.
- `eras`: eras em que ele aparece. A moldura e a câmera se ajustam sozinhas.
- `limites`: em milhas, encostado no mapa principal e com o mesmo `norte` e `sul`.
- `celula` e `celulaSimples`: tamanho dos triângulos no computador e em telas de toque; quanto maior, mais leve.

Uma camada de relevo aceita ainda:

- `acompanha`: id de outra camada; quando um evento afunda aquela, esta afunda junto.
- `some`: com `"veu"`, a terra se desvanece em vez de afundar. É assim que Aman deixa o mundo.
- `gelo`: com `true`, a terra é pintada como gelo.
- `ilhas`: contornos de terra dentro de um lago.

Um pico aceita `neve`: a fração da altura em que a neve começa (0,4 cobre do meio para cima).

Tolkien não deixou mapa detalhado de Aman nem a largura do Grande Mar. Aqui o contorno é dedução, o oceano está encurtado e tudo em Aman tem `aproximado`. As posições relativas seguem os textos e os esboços do *Ambarkanta*. Os Anos das Árvores mostram o fim do período, pouco antes do Escurecimento de Valinor.

## Lugares

Cada lugar é um item de `dados/lugares.json`:

```json
{ "id": "moria", "nome": "Moria", "tipo": "fortaleza", "importancia": 1, "x": 403, "y": 166, "eras": [1, 2, 3], "nomes": { "1": "Khazad-dûm", "2": "Khazad-dûm" } }
```

- `tipo`: `regiao`, `mar`, `agua`, `serra`, `mata`, `ilha`, `cidade`, `fortaleza`, `pico` ou `marco`.
- `importancia`: 1 aparece sempre, 2 e 3 só com o mapa mais perto.
- `x` e `y`: milhas, como no relevo.
- `eras`: eras em que o lugar aparece (`0` são os Anos das Árvores).
- Opcionais: `nomes` (nome diferente em cada era), `ruinas` (eras em que a marca fica vazada), `lado` (posição preferida do nome: `direita`, `esquerda`, `acima` ou `abaixo`), `construcao` e `aproximado`.

Quando dois nomes não cabem juntos, fica o mais importante.

### Construções

O campo `construcao` põe uma maquete no lugar. Pode ser só o nome do modelo ou um objeto:

```json
"construcao": { "modelo": "porto-humano", "giro": 45, "tamanho": 1, "desvio": [-15, 15] }
```

- Modelos para qualquer lugar: `cidade-humana`, `cidade-elfica`, `porto-humano`, `porto-elfico`, `fortaleza`, `fortaleza-sombria`, `salao-anao` e `ruina`. Cada lugar que já vem no mapa tem um modelo próprio, com o mesmo nome do `id` (como `umbar` e `fornost`), em `js/construcoes.js`; alguns mudam conforme a era ou ficam em ruínas. Os genéricos servem para os lugares que você acrescentar. Se o nome estiver errado, o console lista todos.
- `giro`: graus, no sentido horário. Com 0, a frente fica para o sul.
- `desvio`: milhas para leste e para o sul, a partir de `x` e `y`.
- `planicie` (raio, em milhas) e `nivel` (altura) ajustam o terreno aplainado em volta.
- `aumento` limita quanto a maquete cresce quando vista de longe (padrão 1,6; use 1 para não crescer).

Um lugar em `ruinas` sem modelo próprio usa `ruina` sozinho. As maquetes são desenhadas em código, sem arquivos externos, e ficam bem maiores que a escala do mapa. Elas interpretam as descrições dos livros; onde o texto não detalha, a inspiração são ilustrações conhecidas e os filmes.

## Eventos

Um evento novo só precisa de um item em `dados/eventos.json`:

```json
{
  "id": "exemplo",
  "era": 3,
  "data": "2941",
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
- `lugares` (opcional): ids de `lugares.json` cujos nomes ganham prioridade durante o evento.
- `escuridao` (opcional, de 0 a 1) e `ruinas` (opcional, ids de lugares): luz do mapa e construções em ruínas no início do evento.
- Toda etapa aceita `data`, `texto`, `foco`, `ate` (segundo em que ela some), `aproximado`, `escuridao` (luz do mapa ao fim da etapa) e `arruina` (id do lugar que fica em ruínas no meio dela). Só etapas com `texto` ou `foco` movem a câmera; sem `foco`, o enquadramento é automático.

| `tipo` | O que mostra | Campos obrigatórios | Opcionais |
| --- | --- | --- | --- |
| `rota` | Linha que avança | `pontos` (2 ou mais) | `marca` (`ponto` ou `anel`), `cor` |
| `exercito` | Tropa ou personagem em marcha; com 1 ponto, fica parado | `pontos`, `povo` ou `figura` | `nome`, `tamanho` (1 a 3), `quantos` |
| `navios` | Frota | `pontos`, `povo` | `nome`, `tamanho` (1 a 3), `quantos`, `figura` |
| `voo` | Criatura ou barco no ar | `pontos` (2 ou mais), `figura` | `nome`, `quantos`, `altitude`, `queda` |
| `fogo` | Incêndio | `pontos` (2 ou mais) ou `x` e `y` | `raio`, `derruba` (id do lugar cuja construção desaba) |
| `sombra` | Nuvem de escuridão | `pontos` (2 ou mais) ou `x` e `y` | `raio` |
| `erupcao` | Fumaça e lava | `x`, `y` | `forca`, `brasas` (`false` deixa só a poeira) |
| `onda` | Onda que varre o caminho | `pontos` (2 ou mais) | `largura`, `altura` |
| `afundar` | Terra que submerge | `camada` (`beleriand`, `numenor`, `aman` ou `tol-eressea`) | `ergue` (`true` faz a terra surgir) |

- `povo`: `elfos`, `teleri`, `homens`, `anoes`, `numenor`, `valinor`, `ents` ou `sombra`.
- `figura` em `voo`: `dragao`, `nazgul`, `aguia` ou `barco`. Em `exercito`: `ungoliant`, `melkor` ou `orome`. Em `navios`: `vela` (padrão), `cisne` ou `ilha`.

Um evento com erro fica fora da lista, e o console do navegador diz o que corrigir.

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

## Relevo

Tudo é desenhado a partir de `dados/relevo.json`, em milhas contadas da Vila-dos-Hobbits (x para leste, y para o sul). Itens com `"aproximado": true` não têm posição confirmada nos mapas oficiais.

`celula` é o detalhe da malha, em milhas: menor deixa as montanhas mais recortadas e o mapa mais pesado. `celulaSimples` vale para celulares.

As texturas `texturas/pergaminho.png` e `texturas/mar.png` são originais e podem ser trocadas por qualquer imagem que se repita sem emendas.

## Aviso

Projeto de fã, gratuito, sem vínculo com o Tolkien Estate, a Middle-earth Enterprises ou o LotrProject. A licença MIT cobre só o código deste repositório. O Three.js 0.188.0, em `vendor/`, tem licença MIT própria (`vendor/LICENSE-three.txt`).
