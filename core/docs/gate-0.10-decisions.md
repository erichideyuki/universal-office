# Portão da 0.10 (Rust como único motor) — folha de decisões

Estado em 2026-12-01, branch `rust-core` (HEAD `5491dadc`, todo o plano só-Rust commitado). Fontes: `core/docs/HANDOFF.md`,
`core/docs/rust-only-plan.md`, os registros em `core/docs/modules/` e `docs/security.md`.

**Como ler:** cada decisão diz o que muda para quem USA o produto (ou para a manutenção), o que cada opção causa e o que eu
recomendo. "Hoje" é como o código está agora: se você concorda com o "hoje", responda "aprovo" e nada muda. As escolhas
puramente internas, que não mudam nada para quem usa o produto, estão juntas no fim, num bloco "só confirmar".

## Respostas do mantenedor (2026-12-01)

- **X1:** trazer a 0.9.4 agora (juntar a main e refazer no Rust o que faltar). — **feito em 01/12** (merge `c05055a6`):
  filtro de esquemas de link do Write (`link-schemes`, `checkLinkAddress`, links colados), revisão ortográfica com CSP
  estrita, Slides sem slides e formas ocultas e com links por trecho, `ribbon.trailing`, Ajuda › Sobre, versões 0.9.4 — tudo
  no caminho Rust; os harnesses dos três produtos e o site passam na árvore juntada (`rust-only-plan.md` "0.9.4 brought into 0.10").
- **N1:** pacote `UniversalOffice.Native` separado; publicar os quatro (Docx, Xlsx, Pptx, Converter). — **feito em 01/12**:
  `UniversalOffice.Native` só com a biblioteca nativa e os avisos do Rust; Docx, Xlsx e Pptx dependem da versão exata dele
  (Xlsx/Pptx continuam dependendo também do Docx, onde fica a camada C# comum); os cinco no `publish-packages.yml` (Native →
  Docx → Xlsx/Pptx → Converter), `docs/publishing.md`, READMEs e CHANGELOG; pack local + restauração offline (win-x64)
  conferidos (`uo-bindings.md` "Gate answers of 2026-12-01").
- **G14:** incluir Linux musl x64; manter macOS Intel. — **feito em 01/12**: `linux-musl-x64` na matriz `nuget-native`
  (compilado num contêiner Alpine, `-crt-static`) e no `UoRequireRids`; macOS Intel mantido. A compilação musl só roda no CI
  (o alvo não está instalado nesta máquina).
- **SEC1:** sem 0.9.x corrigida.
- **SEC2:** o .NET segue o que outras bibliotecas fazem (pesquisar e comparar); o web component idem; no Electron, igual ao Word (medir).
  — **feito em 01/12** (detalhes e evidências em `uo-docx-d3.md` §9 "SEC2"). O que o Word faz, medido: link interno com
  `javascript:` → o Word nem abre o arquivo (diz que está corrompido; reparado, o link fica morto); link externo `javascript:`
  → vira link de verdade (o Word pede confirmação antes de seguir esquemas que não são http); relacionamentos do pacote →
  ignorados; `href` de forma VML → link de verdade; glossário → fica fora do documento até alguém inserir o bloco; campo sem
  fim → não é campo, a instrução vira texto comum; parte em `windows-1252` → lida como 1252 (`ISO-8859-1` como Latin-1);
  UTF-8 inválido → recusa o arquivo. Outras bibliotecas: nenhuma filtra esquema por conta própria (o .NET recusa link interno
  com URL absoluta); sanitizadores HTML só aceitam http/https/mailto. **O que mudou:** o sanitizador agora confere o esquema
  de todo link (interno ou externo), examina os relacionamentos do pacote e o `href` das formas VML, limpa também o glossário e
  os comentários, e transforma campo sem fim em texto, como o Word (S1–S5); partes em `windows-1252`/`ISO-8859-1` passam a ser
  lidas como o Word lê, em todos os produtos (S8); o `ReplaceTextWithImage` deixou de varrer o documento inteiro a cada
  ocorrência (S7, mesmo resultado). No corpus de paridade (2.802 documentos) só o documento de teste das falhas muda. No app
  desktop, links http/https/mailto do Write passam a abrir no navegador, como no Word (antes eram bloqueados); no editor,
  `HTTPS://` também abre. **Ficam com você:** (1) no desktop, outros esquemas (`file:`, protocolos registrados): o Word abre
  depois de pedir confirmação; nós não abrimos — recomendo manter fechado (é o caminho de ataques como o `ms-msdt:`) → **resposta 01/12: igual ao Word** (confirmação e abre)
  — **feito em 01/12** (2ª rodada, `uo-docx-d3.md` §9 "SEC2 round 2"): o app mostra o aviso de segurança de hiperlink do Word
  (padrão Não; para programa/script, o aviso "Abrindo…" com o alerta de vírus) e só então o sistema abre; `javascript:`,
  `data:`, `ms-msdt:` e afins são recusados; os editores entregam esses links ao host por `openLink`;
  (2) UTF-8 inválido: o Word recusa, nós mostramos com `�` — recomendo recusar só na API .NET → **resposta 01/12:** recusar
  na API .NET com opção de desligar a recusa e um método `Try…` que devolve `false` em vez de lançar, embasado no que outras
  bibliotecas fazem; nos componentes pode abrir, se abrir não for risco, mostrando um aviso de recuperação como o do Word — **feito
  em 01/12** (2ª rodada): nenhuma biblioteca conserta por padrão (Open XML SDK/System.Xml, POI/NPOI e python-docx lançam; só o
  lxml tem `recover` opcional); no .NET, `ReplaceInvalidUtf8` (padrão: recusar com `InvalidDataException`), `TryOpen` nos três
  e `ReplacedTextParts`; nos componentes abre (a troca por U+FFFD não muda estrutura nem cria link), com aviso na faixa,
  `recovered` e o evento `*-text-recovered`; (3) S7: limite de trabalho por
  chamada para modelos vindos de usuários; (4) S2: lista fechada de tipos de relacionamento do pacote (o Word guarda tipos
  desconhecidos; hoje seguimos o Word). → **(3) e (4), 01/12:** o mantenedor pediu recomendações elaboradas, com o que outras
  bibliotecas fazem, antes de decidir. → (4) respondida "(b) lista fechada" e **feita em 01/12** (ver "SEC2 — S7 e S2:
  recomendações" › S2); (3) respondida "`CancellationToken` obrigatório, e medir as outras antes" e **feita em 02/12** (ver
  › S7: a medição e a recomendação de tornar o algoritmo linear) → respondida 02/12 "Linear + Teto, com configuração para
  mudar o valor do teto" e **feita em 02/12** (mesmo resultado, linear; teto = os limites da abertura, configurável no
  documento aberto; ver › S7).
- **W3:** fazer a recriação do módulo, se for barato. — **feito em 01/12** (era barato): sem nenhum visualizador com documento
  aberto, o módulo é descartado e recriado no próximo uso (o módulo compilado fica em cache). Medido no Chromium: depois de
  fechar o documento de 500 páginas o processo da aba fica em 181 MiB, contra 367 MiB mantendo o módulo; a próxima abertura
  leva +29 ms (35 ms contra 6 ms até o 1º layout). Um editor na página mantém o módulo.
- **W5:** o PDF tem que poder ser cancelado; a API do cancelamento será validada com o mantenedor antes de implementar.
  — **API aprovada em 01/12**, no padrão da plataforma (DOM/WHATWG, MDN): `exportPdf({ signal, monitor })` →
  `Promise<Uint8Array>`; cancelar rejeita com `signal.reason` (AbortError por padrão, TimeoutError com
  `AbortSignal.timeout`); sinal já cancelado na entrada é recusado na hora; progresso pelo `monitor(m)`, um EventTarget
  que dispara `progress` (`ProgressEvent`, loaded = páginas prontas, total = páginas), como `Summarizer.create`; gerado num
  Web Worker; o mesmo em `print`, `downloadPdf`, `exportPdf` do visualizador (passa a ser assíncrono) e `docxToPdf` do
  conversor; a barra mostra progresso com Cancelar depois de ~0,5 s. Documento com efeitos pesados: **medir e acelerar**
  (por que somos 5–8× mais lentos que o Word), sem limite que mude o desenho.
  — **medido e acelerado em 02/12** (`modules/uo-bindings.md` "Gate W5 and W7"). Os 1,5–2,6 s da folha foram medidos ANTES
  da correção "efeitos de texto escalam com o tamanho da fonte" (do mesmo dia), que deixou o brilho de um trecho de 12 pt
  3,5 vezes menor; no estado de 02/12 a página de teste (600 trechos com brilho de 78,7 pt, uma cor cada) já levava ~110 ms
  na tela a 96 dpi, 220 ms a 192 dpi e 111 ms no PDF (Chromium) — abaixo dos 0,33 s de tela e 1,2 s de PDF do Word. O que
  sobrava: os 600 trechos têm o MESMO contorno, e cada um borrava o seu (desfoque e dilatação refeitos 600 vezes); e na
  tela o cache de camadas guardava só 256 por documento, então uma página de 600 trechos refazia tudo a cada repintura.
  Agora o motor guarda a máscara borrada pela entrada exata (cada bit do contorno e dos números do efeito; a cor entra
  depois), com teto de memória, na tela e no PDF; e o cache da tela guarda até 4.096 camadas com um teto de pixels. O
  desenho é o mesmo: pixels da página e bytes do PDF iguais antes e depois nos cinco documentos medidos, `viewer_switch`
  sem diferença. Números (Chromium; antes → agora): tela 96 dpi 1ª pintura ~110 → 75 ms, repintura 111 → 32 ms; 192 dpi
  220 → 170 ms, repintura 205 → 119 ms; PDF 111 → 70 ms (`exportPdf` no worker 119 → 75 ms). Word: 0,33 s na tela a 100 %,
  0,15 s a 200 %, 1,2 s no PDF. Nativo: camadas da página 63 → 32 ms, PDF 99 → 61 ms. A 192 dpi o que resta é do próprio
  navegador (~120 ms para desenhar 600 camadas ampliadas com suavização "high", que define os pixels; não mexi).
- **W6:** anotado para depois — o fuzz do editor não impede a 0.10 (01/12).
- **W7:** investigar. — **investigado e corrigido em 02/12** (`modules/uo-bindings.md` "Gate W5 and W7"). A causa NÃO era
  o navegador: no Node o layout do Rust em wasm e o NATIVO eram igualmente lentos (documento de 500 páginas: TS 1,7 s,
  wasm 2,8 s, nativo 2,9 s; em 10/11 o nativo empatava com o TS). Era uma regra do estudo WordCraft (campos C1/C6: "a fonte
  pedida é Symbol ou Wingdings?") consultada a CADA caractere, convertendo o nome da fonte para minúsculas duas vezes por
  caractere pelo caminho Unicode completo — 49 % do tempo do layout. Corrigido sem mudar o resultado (atalho ASCII na
  conversão para minúsculas, com teste de que dá o mesmo; e a resposta da regra guardada enquanto a fonte pedida não muda):
  500 páginas no Node, layout wasm 2,8 → 1,0 s, nativo 2,9 → 0,97 s (agora 0,57× e 0,52× do TS); 100 páginas 0,56 → 0,21 s;
  PDFs iguais. No Chromium medi o "aquecimento" do wasm: a 1ª passada de layout numa página nova leva o mesmo que numa
  página já aquecida, e forçar só o compilador otimizador não ajuda — **não é a otimização tardia do navegador**. O que ainda
  deixa o visualizador atrás do TS no documento de 500 páginas (no Chromium, antes → agora: 1ª abertura 17,5 → 7,6 s, as
  seguintes 6,4 → 3,0 s; o TS leva 5,5 s e 1,5 s) é que cada abertura faz o layout do documento INTEIRO duas vezes (três na 1ª, quando as fontes vêm da rede): a 1ª
  passada só descobre quais fontes faltam e é descartada (desde o W3 o módulo é liberado quando nenhum visualizador está
  aberto, então cada abertura começa sem fontes). Empurrar de antemão as fontes de documentos anteriores pode mudar qual
  fonte substituta um documento escolhe, então não fiz; fica a pergunta abaixo. Barato e feito: o motor é compilado com
  `WebAssembly.compileStreaming` quando servido como `application/wasm`, o que deixa o Chromium guardar o código já
  otimizado; numa 2ª visita a 1ª passada de layout cai de ~265 ms para ~220 ms (abrir 100 páginas: 1,50 → 1,42 s).
  **Pergunta para você:** vale fazer o motor listar as fontes que o documento pede, sem layout, para o visualizador
  empurrá-las antes da 1ª passada (abrir documentos grandes ~2× mais rápido; sem mudar o resultado, mas mexe no protocolo de
  fontes do visualizador)? Recomendo sim, depois da 0.10.
  **Resposta (02/12):** fazer agora, antes da 0.10.
  — **investigado em 02/12 e deixado anotado (decisão do mantenedor):** uma lista feita sem layout não garante saída
  idêntica. Hoje o resultado depende de TODAS as famílias que a 1ª passada anota, inclusive as que ela só consulta ao
  percorrer a cadeia de substitutas (no f7a/f7b/pages-long: Cambria, Times New Roman e Arial, que a diagramação final nunca
  pede). Essas famílias a mais mudam a regra do nome completo ("Arial Negrito" → Arial Bold só se Arial foi carregada), o
  estilo de reserva quando falta negrito/itálico, o orçamento de fontes e a prévia de marcadores do editor; e reproduzi-las
  exigiria copiar a lógica de pedidos da diagramação caractere a caractere (campos de página, rótulos de lista, hifens,
  metarquivos). Caminhos exatos para depois: (a) guardar as fontes de cada documento já aberto na página (reabrir 3,0 → ~1,9 s);
  (b) 1ª passada mais enxuta (ganho não medido); (c) medir no Word e fazer o resultado depender só das fontes que o
  documento usa de fato — muda a saída em casos raros e aí permite uma passada só. Notas: `core/target/tmp/fontlist/NOTES.md`.
- **W8:** manter como está.
- **W10:** aceitar; anotar para comparar com o Word no futuro.
- **W12:** toda mensagem para o programador (exceções, avisos) em inglês; se houver em pt-BR, acrescentar a localização en-US.
  — **feito em 01/12**: 14 mensagens do Rust (conversor `.ppt`, leitor do Slides, sessão do Sheet) e 21 do JS (app desktop,
  componentes, `shared/fonts`, `shared/ui`) passaram para o inglês; C# e conversor já estavam. Ficaram 7 da revisão
  ortográfica (`shared/spell`, área do port da 0.9.4 em andamento).
- **W14:** (01/12, 2ª rodada: dados de hifenização gerados = **MIT**, medições versionadas.) Quantidade de linhas 100% igual ao Word, sempre: comparação focada em hifenização com o Word, incluindo outros idiomas; usar biblioteca que atenda, senão construir a partir do comportamento observado. (O mantenedor lembra de já termos estado bem mais próximos.)
  — **feito em 01/12** (`uo-docx-layout.md` "Hyphenation equal to Word (as built)"). Não houve regressão: os padrões do Rust
  são os do TS, byte a byte; os números "mais próximos" da época mediam outra coisa (palavras com os mesmos pontos, numa
  amostra de palavras curtas). Nenhuma biblioteca chega no Word (hyph-utf8, os padrões do TeX/LibreOffice, os do WordCraft):
  o Word usa léxico próprio. Então medimos o Word palavra por palavra (410 mil em português, 204 mil em inglês, 178 mil em
  espanhol, tiradas dos dicionários abertos que já estão no repositório e da lista Moby) e geramos padrões que reproduzem
  exatamente os pontos dele; também corrigimos quatro regras de fim de linha medidas (vão mínimo = largura da coluna ÷ 25,6;
  palavra composta não é hifenizada depois do hífen; continuação de 1 letra; resto de palavra quebrada por caractere). Linhas
  iguais às do Word: português 888 → 900 de 900, inglês 880 → 900, espanhol 899 → 900; em 6.000 parágrafos em inglês, 5.831 →
  6.000; em texto gerado com palavras que NÃO foram medidas, 285 → 288 de 288 (pt), 274 → 288 (en), 284 → 287 (es). Ainda
  diferem: palavras nunca medidas (os padrões acertam 94–99 % delas) e quatro casos-limite registrados nos testes. Outros
  idiomas (francês, alemão, italiano, holandês, português de Portugal) não têm as ferramentas de revisão do Office instaladas
  aqui; medir exigiria baixar os pacotes de idioma da Microsoft (precisa do seu aval). **Decidido:** as medições (~2,7 MB, só palavras de listas
  públicas) ficam versionadas em `core/tools/hyphen/word-points/`; dados e padrões são MIT (as listas de palavras são
  creditadas nos avisos).
  — **02/12 (W14b), com os pacotes de idioma instalados:** francês, alemão, italiano, holandês e português de Portugal agora
  hifenizam como o Word. Medimos o Word palavra por palavra (300 mil em alemão, 180 mil em cada um dos outros, tiradas dos
  dicionários abertos do LibreOffice, baixados só para escolher as palavras) e geramos padrões que dão exatamente os pontos dele.
  O que o Word faz em cada idioma: alemão segue a ortografia nova ("zu-cker", "schiff-fahrt") e às vezes separa uma letra só
  no começo ("e-le-na"); holandês tira o trema da letra que começa a linha seguinte ("be-|eindig") — só o desenho muda, as
  linhas são as mesmas — e em 14 diminutivos tira uma letra ("omaatje" → "oma-|tje"; não reproduzido); em francês e italiano a
  palavra depois de "l'", "dell'" etc. tem regra própria ("all'a-zio-nan-do"), que agora seguimos; português de Portugal tem
  pontos próprios (4,6 % das palavras diferem do Brasil). O Word só hifeniza as regiões que o Windows conhece de fato (pt-PT sim,
  pt-AO não; de-AT sim, de-BE não; en-NG e es-GQ também não) — passamos a fazer igual em todos os idiomas. As regras de fim de
  linha medidas antes valem igual nesses idiomas. Linhas iguais às do Word em texto gerado (288 parágrafos por idioma, quase só
  palavras não medidas): francês 182 → 284, alemão 201 → 275, italiano 282 → 287, holandês 244 → 285, português de Portugal
  235 → 286; quantidade de linhas igual: 288, 286, 288, 288 e 287 de 288. As palavras medidas, sozinhas em seis larguras:
  900 de 900 em todos. Depois da atualização do Office conferimos o que já existia: nada mudou no Word, mas achamos 1.049
  palavras em espanhol medidas pela metade (um documento que o Word não exportou na 1ª rodada); corrigido, espanhol 283 → 285.
  As medições novas somam ~3,8 MB versionados (alemão 1,1 MB). Atenção: as listas de alemão e italiano são só GPL (as do
  português do Brasil e do espanhol tinham também opção MPL/LGPL); usamos só as palavras para escolher o que medir, como antes.
- **P1:** decidir pelo comportamento do PowerPoint (medir). — **feito em 01/12** (`uo-pptx.md` "P1"): o PowerPoint guarda 20
  passos de desfazer por padrão, configurável de 3 a 150 ("Número máximo de ações desfeitas", valor `Number of Undos` no
  registro), sem teto de memória documentado, e desfazer continua valendo depois de salvar. O editor agora segue isso: 20 passos
  por padrão e a propriedade `undoLevels` do `<universal-slides>` (3 a 150); o teto de 64 MiB fica como proteção de memória (o
  passo mais novo nunca é descartado); os 100 passos do TS só nas comparações com o TS. Não deu para medir no PowerPoint sem
  abrir uma janela (o desfazer não existe numa apresentação sem janela via COM): a contagem, o "depois de salvar" e quais ações
  viram um passo vêm da documentação.
- **P10:** seguir o PowerPoint (Calibri se instalada, senão Carlito). — **feito em 01/12**: o PDF (navegador, conversor e
  .NET) agora usa Calibri/Carlito para fonte latina desconhecida; o visualizador e o editor já faziam isso; a regra antiga
  fica no `ts_strict()`.
- **S1:** depois da 0.10; anotado. (02/12: mantido anotado — só se fosse muito ruim; não é: 8 ms × 4 ms e 78 ms × 36 ms no recálculo completo,
  8 a 16× mais rápido que o TS.) **W6** e **W10** continuam anotados para depois.
- **S2:** aceitar os 3,7 %.

## Ações só suas

- [ ] **Push do `rust-core`**: o `origin/rust-core` está em `6e00010a` (24/11); o local está em `c05055a6` (01/12), com todo o plano só-Rust, as respostas de 01/12 e a 0.9.4 commitados.
- [ ] **1ª execução verde do `rust-core.yml`**: nunca rodou (o arquivo era recusado pelo GitHub; corrigido em `e62b5de4`). Vem com o seu push. As 5 plataformas da biblioteca nativa além de win-x64 também compilam pela 1ª vez no CI.
- [x] **Teste em Safari real** (01/12, BrowserStack + devtunnel; os três achados — aviso falso de hifenização, `favicon.ico` e
  `apple-touch-icon` ausentes, 404 de `liberationsans-*-advances.json` — corrigidos em 01/12): Safari 27 e 16.5 no macOS, iPhone e iPad com iOS 27 — Write, Sheet, Slides, diff e os dois visualizadores abrem, desenham, editam e exportam, sem erro; CSP estrita com `wasm-unsafe-eval` ok no Safari 16.5. Não coberto: digitação real no iOS, Safari/iOS 15. Evidências em `core/target/tmp/safari/`.
- [ ] **Merge da 0.10 na `main`** (a 0.9.4 do `origin/main` já está no `rust-core` desde `c05055a6`: o merge na `main` é direto).
- [ ] **Publicar** na ordem font-files → npm → NuGet pelo `publish-packages.yml`, primeiro com `dry_run`.
- [ ] **Trusted Publishing no nuget.org** para os ids que a 0.10 publicar.
- [ ] **`smoke:packaged` do app desktop** à mão (abre janelas de verdade; o smoke com janelas ocultas passou 45/45).
- [ ] **Depreciar `UniversalOffice.Core`** no nuget.org (texto em `docs/publishing.md`).
- [ ] **Confirmar o force-push das reescritas de histórico de outubro** (a memória registra um push pendente de 12/10).

## Lançamento e .NET

### X1 — A 0.9.4 não está no `rust-core`
**O que é:** a 0.9.4 (12/11, na `main`) foi lançada depois que o `rust-core` saiu da `main`. Ela trouxe novidades nos
componentes TS: filtro de esquemas de link no Write (`link-schemes`), a revisão ortográfica funcionando com CSP estrita
(`worker.js`), Slides pulando slides e formas ocultas, `ribbon.trailing`, Ajuda › Sobre, abertura mais rápida. Como o
TS não existe mais, essas novidades precisam ser refeitas no caminho Rust; algumas já existem (o Slides e o Sheet do
`rust-core` filtram links, o Slides Rust pula slides ocultos no PDF).
**Opções:** a) trazer agora: juntar a `main` no `rust-core` e refazer no Rust o que faltar, antes de lançar a 0.10;
b) lançar a 0.10 sem elas e listar no CHANGELOG o que a 0.9.4 tinha e a 0.10 ainda não.
**Recomendo:** (a). Quem atualizar da 0.9.4 para a 0.10 perderia recursos se for (b). É trabalho meu, não seu.
**Resposta:** (a), 01/12 — feito (`c05055a6`).

### N1 — Como os pacotes NuGet ficam organizados
**O que é:** no .NET o motor é uma biblioteca nativa (o Rust compilado, um arquivo por sistema operacional). Hoje ela vai
DENTRO do pacote `UniversalOffice.Docx`, e `Xlsx`, `Pptx` e `Converter` dependem do Docx para recebê-la. Efeito: quem só
quer planilha instala também o pacote Docx (o código C# do Docx é pequeno; a biblioteca nativa é a mesma de qualquer jeito).
A API em si (funções de uma chamada como `PptxPdf.ToPdf`, e um objeto `IDisposable` para o documento aberto) já está
pronta e testada.
**Pergunta 1 — organização:** a) como está: a biblioteca nativa dentro do Docx; b) um pacote `UniversalOffice.Native` só
com a biblioteca, e Docx/Xlsx/Pptx dependendo dele (mesma API, só move arquivos; o usuário continua instalando só o pacote
que quer).
**Recomendo:** (b): fica claro para quem usa só Xlsx ou Pptx, e é o desenho habitual de pacotes com parte nativa.
**Resposta (organização):**
**Pergunta 2 — o que publicar na 0.10:** na 0.9 o Xlsx e o Pptx eram empacotados mas NÃO publicados. a) publicar os
quatro (Docx, Xlsx, Pptx, Converter); b) só Docx (o Converter não pode sair sem Xlsx e Pptx, porque depende deles).
**Recomendo:** (a): as fachadas de Xlsx e Pptx agora são o mesmo motor dos componentes web, testadas.
**Resposta (publicar):**

### G14 — Para quais sistemas o NuGet leva a biblioteca nativa
**O que é:** a biblioteca nativa é compilada separadamente para cada sistema/processador. O pacote só funciona nos
sistemas cuja biblioteca ele leva. Hoje o workflow de publicação compila 6: Windows x64 e ARM64, Linux x64 e ARM64 (glibc:
Ubuntu, Debian, RHEL), macOS Intel e macOS Apple Silicon.
**Perguntas:** 1) incluir **Linux musl** (Alpine, muito usado em imagens Docker pequenas)? Sem ele, o pacote não roda em
container Alpine. 2) manter **macOS Intel** (Macs antigos; a Apple não vende mais)?
**Recomendo:** 1) sim, incluir musl x64 (servidores em Docker Alpine são comuns; custo: mais um build no CI); 2) sim,
manter (custo baixo, ainda há Macs Intel em uso).
**Resposta (musl):**
**Resposta (macOS Intel):**

## Segurança

### SEC1 — Corrigir a linha publicada 0.9.x?
**Resposta (01/12): não** — não haverá 0.9.x corrigida; as correções vêm só na 0.10.

### SEC2 — Falhas do sanitizador herdadas do C#
**O que é:** o "sanitizador" é a limpeza que a API .NET faz em documentos de terceiros antes de usá-los (remove links
perigosos, conteúdo ativo etc.). Ele foi portado do C# idêntico, então a 0.10 herda sete falhas conhecidas: link
`javascript:` interno passa (S1); relacionamentos do pacote não são examinados (S2); links em formas antigas VML não são
checados (S3); a parte de glossário não é varrida (S4); um campo sem fim mantém a instrução (S5); documento hostil pode
causar trabalho quadrático, lento (S7); parte em `windows-1252` é lida como UTF-8 (S8). Cada uma tem correção descrita.
**Opções:** a) corrigir todas na 0.10 (o resultado do sanitizador muda em relação à 0.9 — mais seguro); b) manter igual
ao C# 0.9; c) corrigir só algumas [quais].
**Recomendo:** (a). A 0.10 já quebra API; não há motivo para manter falhas de segurança por compatibilidade.
**Resposta:** (a), 01/12 — feito (1º e 2º turnos; ver os itens no topo).

### SEC2 — S7 e S2: recomendações
(Pesquisa de 01/12 pedida na resposta do SEC2, pontos (3) e (4); nada foi implementado. Medições nesta máquina, build
release, com um teste descartável sobre a API pública `editing-api`, já apagado.)

#### S7 — Limite de trabalho no `Replace` e no `ReplaceTextWithImage` com modelos vindos de usuários
**O que é:** o host abre um modelo .docx (que pode ter sido enviado por um usuário) e troca marcadores como `#{Nome}` por
texto (`Replace`) ou por imagem (`ReplaceTextWithImage`). Quando um parágrafo tem MUITAS ocorrências, cada troca refaz um
trabalho do tamanho do parágrafo inteiro, então o tempo cresce com o quadrado do número de ocorrências (ou pior). Medido:

| Ocorrências num só parágrafo | 1.000 | 5.000 | 20.000 | 80.000 |
|---|---|---|---|---|
| `Replace`, uma ocorrência por trecho (run) | 0,9 ms | 13 ms | 0,32 s | 10,5 s |
| `Replace`, todas no mesmo trecho de texto | 7 ms | 0,38 s | 6,1 s | 105 s |
| `ReplaceTextWithImage`, uma por trecho | 0,19 s | 8,9 s | **312 s** | — |
| `ReplaceTextWithImage`, todas no mesmo trecho | 0,14 s | 6,8 s | **262 s** | — |
| as duas, uma ocorrência por parágrafo (caso normal) | ≤ 6,1 ms | ≤ 49 ms | ≤ 0,65 s | ≤ 0,8 s |

O parágrafo de 20.000 trechos tem 900 KB de XML e **2,7 KB compactado**: um upload minúsculo prende um núcleo do servidor
por 5 minutos. Os tetos de abertura (256 MiB por parte, 20 milhões de elementos) deixam passar parágrafos muito maiores:
1 MB de texto num trecho só (≈ 500 mil ocorrências) daria ≈ 1 h no `Replace`; 100 mil trechos (13 KB compactado), de 2 a 5 h
no `ReplaceTextWithImage`. A busca em si NÃO é o problema: o "recomeça uma posição depois" do registro (§9) é linear na
prática — 4 milhões de caracteres "aaaa…" levam 35 ms buscando "aab", 116 ms quando todo acerto é recusado por não ser
palavra inteira, 58 ms com um termo de 64 caracteres. O custo está em refazer o texto do parágrafo a cada troca (na imagem,
duas reconstruções por ocorrência) e em reescrever o trecho inteiro a cada troca quando várias caem no mesmo trecho.
**O que outras bibliotecas fazem:** nenhuma põe orçamento de trabalho no localizar/substituir. O padrão é teto na ENTRADA
+ algoritmo linear: Open XML SDK `OpenSettings.MaxCharactersInPart` (0 = sem limite; a documentação diz que é contra
negação de serviço); Apache POI `ZipSecureFile` (taxa mínima de compressão, tamanho máximo de entrada e de texto).
OpenXmlPowerTools (`TextReplacer`, `OpenXmlRegex.Replace`), docx4j (`VariablePrepare` + `variableReplace`), NPOI (não tem
substituir; o host percorre os trechos) e docxtemplater não documentam limite; o `OpenXmlRegex` só herda o `matchTimeout`
do `Regex` que o chamador passa (o .NET: padrão infinito, `RegexMatchTimeoutException`). O Aspose.Words (`Range.Replace` +
`FindReplaceOptions`) não tem tempo máximo nem contagem; o host pode parar devolvendo `ReplaceAction.Stop` no
`IReplacingCallback` — e o que já foi trocado fica trocado. Motores de modelo: o `SandboxedEnvironment` do Jinja2 (usado pelo
python-docx-template quando o host pede) bloqueia acesso perigoso e limita `range()` a 100.000 itens, e a documentação manda
limitar CPU e memória do processo; o Liquid (Shopify) é o único com orçamento de verdade — contadores, não relógio
(`render_length_limit` = bytes de saída, `render_score_limit`, `assign_score_limit` → erro "Memory limits exceeded").
**Opções:**
a) como está — os tetos de abertura não bastam (tabela acima);
b) tornar linear, com o MESMO resultado: montar o texto do parágrafo uma vez e trocar de trás para frente sem remontar (o
`Replace` de texto já faz assim; falta o de imagem), reescrever cada trecho de texto uma vez só com todas as suas trocas e
achar o trecho por busca binária. Esperado: as linhas de 20.000/80.000 caem para a ordem de 0,1–1 s, como a linha "uma por
parágrafo". Conferido pelos 100.872 itens do `parity_d3` e pelos testes do `sec2_sanitizer`;
c) orçamento por contagem: `DocxLimits.MaxReplacementsPerCall` (novo `OfficeLimit.Replacements`). Com o algoritmo
quadrático o teto teria de ser ~2.000 por chamada para ficar seguro, o que recusa modelos legítimos com milhares de
parágrafos de um marcador cada (que são lineares e rápidos) — contagem por chamada mede a coisa errada;
d) o resultado obedece aos MESMOS tetos da abertura: antes de mexer, contar as ocorrências (a busca é linear) e estimar o
crescimento da parte (elementos e bytes da troca × ocorrências; uma imagem acrescenta ≈ 25 elementos); se passar de
`MaxXmlElements`/`MaxPartBytes`, lançar `OfficeLimitExceededException` (o tipo único da D3A-1, `Limit` = `XmlElements` ou
`PartBytes`, `Stage = "edit"`, um valor novo ao lado de "read"/"layout"/"pdf") SEM ter alterado o documento. É a ideia do
`render_length_limit` do Liquid, sem opção nova. Protege do outro lado do problema, que (b) não resolve: trocar um
marcador repetido 1 milhão de vezes por um texto de 1 KB gera 1 GB;
e) tempo máximo ou `CancellationToken`: é o idioma do .NET, mas o resultado depende da máquina, exige um sinal de
cancelamento atravessando a fronteira nativa em cada laço e, como no Aspose, deixa o documento meio trocado.
**Custo:** (b) meio dia a um dia, com a paridade como rede; (d) algumas horas (um valor novo de `Stage`, uma linha no
CHANGELOG); (c) e (e) mais caros e piores.
**Risco:** (b) baixo — o resultado é o mesmo, conferido pela paridade; (d) só afeta quem geraria uma parte acima dos tetos
que a própria abertura já recusaria.
**Recomendo:** (b) + (d). Para quem usa a API: modelos normais dão o mesmo documento, mais rápido; um modelo hostil que
faria o documento explodir passa a dar `OfficeLimitExceededException` — a mesma exceção que o host já trata na abertura —
antes de qualquer mudança. Sem opção nova, sem relógio. Corrigir a frase do §9 (a busca não é quadrática).
**Fontes:** [OpenSettings.MaxCharactersInPart](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.packaging.opensettings.maxcharactersinpart) ·
[POI ZipSecureFile](https://poi.apache.org/apidocs/dev/org/apache/poi/openxml4j/util/ZipSecureFile.html) ·
[Aspose ReplaceAction](https://reference.aspose.com/words/net/aspose.words.replacing/replaceaction/) e
[FindReplaceOptions](https://reference.aspose.com/words/net/aspose.words.replacing/findreplaceoptions/) ·
[OpenXmlRegex.cs](https://github.com/OfficeDev/Open-Xml-PowerTools/blob/vNext/OpenXmlPowerTools/OpenXmlRegex.cs) ·
[.NET: tempo máximo em regex](https://learn.microsoft.com/en-us/dotnet/standard/base-types/best-practices-regex#use-time-out-values) ·
[Jinja sandbox](https://jinja.palletsprojects.com/en/stable/sandbox/) ·
[Liquid resource_limits.rb](https://github.com/Shopify/liquid/blob/master/lib/liquid/resource_limits.rb).
**Resposta (01/12):** `CancellationToken` obrigatório no `Replace`/`ReplaceTextWithImage`; ter tempo máximo ou não fica
com quem programa. Antes de fechar o resto, medir como as outras bibliotecas se comportam com o mesmo modelo hostil (no
trial, se der).
— **feito em 02/12** (`uo-docx-d3.md` §9 "S7 as built"; relatório completo da medição em
`core/target/tmp/s7lab/REPORT.md`, fora do git).
**O que mudou para quem usa a API .NET:** `DocxText.Replace`, `ReplaceParameter`, `ReplaceParameters`,
`DocxShapes.ReplaceTextWithImage`, `DocxCustomInlines.ReplaceText` e `DocxTableRowTemplate.Append` (todas as chamadas que
refazem trabalho a cada ocorrência) ganharam `CancellationToken ct = default` como último parâmetro. Cancelado, a chamada
para em milissegundos (medido de 1,5 a 21 ms nos modelos de 20.000 e 80.000 marcadores), lança
`OperationCanceledException` com o token e **deixa o documento exatamente como estava antes da chamada** (nenhuma troca
pela metade, nenhuma imagem acrescentada; o `ReplaceParameters` desfaz também os parâmetros que já tinha trocado; o `Append`
não acrescenta linha). Sem token, nada muda (mesmo caminho e mesmo resultado da 0.9). Com token, custa de 0 a 6 % a mais
nos casos hostis e uns 25 % (+23 ms) em 80.000 parágrafos de um marcador cada. Compatível no código-fonte; quem compilou
contra a assinatura antiga precisa recompilar (a 0.10 já quebra a API).
**O que as outras bibliotecas fazem com o mesmo modelo** (11 bibliotecas contando a nossa, os mesmos arquivos de 3 a 15 KB
com 1.000 a 80.000 marcadores num parágrafo; o Aspose no modo de avaliação):
- **Nenhuma limita sozinha o tempo nem tem token/tempo máximo no substituir.** Aspose.Words só deixa parar por um
  `IReplacingCallback` que devolve `Stop` — para em 0,5 ms, mas o documento fica **meio trocado** (ex.: 1.528 de 20.000), sem
  aviso. NPOI, POI e python-docx não têm substituir: o laço é do host, que para quando quiser, também meio trocado — e no
  laço usual de "cortar o texto e pôr a imagem", **marcadores somem** (até 79.272 de 80.000). docx4j e DocX não têm como
  parar (só matando). Os motores de modelo (docxtemplater, docx-templates, docxtpl) só param se o host lançar exceção
  quando eles pedem um valor: demoram de 0,3 ms a 6 s para perceber, e o docxtemplater compila o modelo no construtor sem
  gancho nenhum (passou de 10 min com 80.000 imagens). Open XML PowerTools: só o `matchTimeout` do `Regex`, que limita um
  casamento e não a chamada. NPOI e POI recusam abrir os modelos maiores como "zip bomb" (taxa de compressão) — a única
  defesa automática que vimos.
- **Tempos** (20.000 marcadores num parágrafo): texto, um por trecho — nós 0,2 s, Aspose 0,1 s, laços de host abaixo de
  1 s, Open XML PowerTools 2,1 min, DocX 8,9 min; texto, todos no mesmo trecho — **nós 9,6 a 17 s e 2,7 GB de memória**
  (mais de 36 GB com 80.000), Aspose 3,8 s, NPOI/POI/python-docx/docx4j em milissegundos; imagem, um por trecho — **nós
  6,6 min**, Aspose 0,7 s, POI 5,5 s, NPOI 16 s, docxtemplater 1,6 min, python-docx e DocX mais de 10 min. No caso normal
  (um marcador por parágrafo) somos dos mais rápidos (texto 28 ms, imagem 0,17 s com 20.000).
**Recomendo agora: tornar o algoritmo linear (a opção (b) acima), com o MESMO resultado** (conferido pelos 100.872 itens do
`parity_d3`). Motivos medidos: (1) nos casos hostis em que as outras são rápidas nós somos dos mais lentos — e o caso
normal mostra que o custo é só refazer o parágrafo a cada troca; (2) o cancelamento resolve o tempo, mas **não a
memória**: com 20.000 marcadores no mesmo trecho o `Replace` chega a 2,7 GB em uns 10 s, então um host sem tempo curto no
token ainda pode ficar sem memória com um upload de 3 KB. Esperado depois da troca: os casos hostis na ordem do caso
normal (dezenas a centenas de milissegundos). Custo: meio dia a um dia. A opção (d) (o resultado obedece aos tetos da
abertura) continua valendo como segunda camada, para o caso "1 milhão de marcadores trocados por 1 KB cada".
**Resposta (02/12):** "Linear + Teto, com configuração para mudar o valor do teto". — **feito em 02/12** (`uo-docx-d3.md`
§9 "S7 as built — linear replace and the edit cap").
**O que mudou para quem usa a API .NET:** as seis chamadas (`Replace`, `ReplaceParameter`, `ReplaceParameters`,
`ReplaceTextWithImage`, `DocxCustomInlines.ReplaceText`, `DocxTableRowTemplate.Append`) refazem cada parágrafo **uma vez só**,
não uma vez por ocorrência; o documento salvo é **byte a byte o mesmo** de antes (conferido nos 2.802 documentos da paridade e
em milhares de parágrafos sorteados contra o algoritmo antigo, inclusive onde o antigo falhava). E agora há um **teto**: antes
de mexer em qualquer coisa, a chamada estima quanto vai acrescentar a cada parte (elementos e bytes do XML); se passar do que
a abertura aceita para uma parte inteira — `MaxPartBytes` (256 MiB) ou o novo `MaxXmlElements` (20 milhões) por parte,
`MaxTotalBytes` (512 MiB) no total —, lança `OfficeLimitExceededException` com `Stage = "edit"` e **não muda o documento**.
Ex.: 300 mil marcadores trocados por 1 KB (300 MB) são recusados na hora. **Configuração:** os mesmos tetos da abertura
(`DocxOpenOptions.Limits`) e, agora, `DocxDocument.Limits` também pode ser trocado com o documento aberto (vale dali em
diante; o `Clone` herda). Decidi usar os tetos que já existem em vez de criar um "teto de crescimento" novo: é o que a opção
(d) propunha, o host já configura esses números, e o custo de memória que eles limitam é o mesmo da abertura. O teto mede o
que **uma chamada** acrescenta (saber o tamanho atual da parte exigiria percorrer a parte inteira a cada chamada, o que deixaria
um laço de `Append` quadrático); muitas chamadas seguidas ainda podem passar do teto — quem precisa limitar o arquivo final
confere o tamanho do `Save()`. Os padrões não recusam nenhum documento do corpus nem os modelos hostis da medição (20 mil
imagens acrescentam ≈ 19 MB). Restam dois casos não lineares, raros, que dependem de caracteres que o Word nunca grava
dentro de um `w:t`: um único trecho (run) com dezenas de milhares de `w:t` que tenham tabulação ou quebra de linha no
texto; e imagens/inlines trocando muitos marcadores que vêm depois de um par `&#13;&#10;` no mesmo `w:t` (ali o algoritmo
antigo erra a posição e, para dar o mesmo resultado, seguimos o caminho antigo). Nos dois o token para e o teto limita a
saída.

Antes e depois (build release, o mesmo executável .NET do relatório, mediana de 3; "uma por parágrafo" = o caso normal):

| Operação | Forma | 20.000: antes → depois | 80.000: antes → depois |
|---|---|---|---|
| `Replace` (texto) | uma por trecho (run) | 202 ms → 23 ms | 3,39 s → 90 ms |
| `Replace` (texto) | todas no mesmo `w:t` | 9,56 s (2,7 GB) → 5,1 ms (29 MB) | mais de 36 GB, morto → 18 ms (40 MB) |
| `Replace` (texto) | uma por parágrafo | 28 ms → 41 ms | 113 ms → 161 ms |
| `ReplaceTextWithImage` | uma por trecho | mais de 10 min → 120 ms | — → 512 ms |
| `ReplaceTextWithImage` | todas no mesmo `w:t` | 6,6 min (4,8 GB) → 94 ms | mais de 8 GB, morto → 364 ms |
| `ReplaceTextWithImage` | uma por parágrafo | 170 ms → 140 ms | 647 ms → 564 ms |

(Com 80.000 imagens o processo fica em ~670 MB: é o próprio documento com as 80.000 imagens.) A linha "texto, uma por
parágrafo" oscila entre passadas (28–39 ms antes); agora a busca é feita uma vez antes de mexer, por causa do teto.
Relatório completo, com as duas variantes (com e sem token) e o cancelamento medido de novo: `core/target/tmp/s7lab/REPORT.md`
› "Depois: linear + teto".

#### S2 — Lista fechada de tipos de relacionamento do pacote (`_rels/.rels`)
**O que é:** o `_rels/.rels` é o índice da raiz do pacote: diz onde está o documento principal e o que mais vem junto. Desde
01/12 o sanitizador limpa ali o mesmo que nas partes (tipos perigosos como macros e OLE, relacionamentos externos que não
são link, links com esquema proibido); o resto fica — inclusive faixa de opções personalizada (`customUI`), painel de
suplemento que abre com o documento (`webextensiontaskpanes`), assinatura digital e tipos desconhecidos, com as partes a
que apontam. A alternativa é uma lista fechada: só ficam os tipos que o Office lê e que são inofensivos.
**Onde isso chega no nosso código (a superfície real):** os leitores do Write, Sheet e Slides (visualizadores, editores, PDF,
conversor) NUNCA leem o `_rels/.rels`: abrem `word/document.xml`, `xl/workbook.xml`, `ppt/presentation.xml` e
`docProps/core.xml` por caminho fixo — um relacionamento estranho na raiz não faz nada na tela nem no PDF. Só a API .NET de
edição lê a raiz: para achar a parte principal (`officeDocument` interno; senão `word/document.xml`), as propriedades
(core/app/custom) e, ao salvar, para decidir o que guardar: toda parte alcançável a partir do `_rels/.rels` sobrevive à
coleta de lixo. Ou seja: o risco é o que o documento "limpo" CARREGA para o próximo programa (o Word do usuário final,
outra ferramenta, um arquivo guardado como seguro), não o que nós fazemos com ele.
**O que o Word faz** (medido no 1º turno + documentação): lê só documento principal, propriedades, miniatura, assinatura,
`customUI`, painéis de suplemento e rótulo de confidencialidade (`classificationlabels` → `docMetadata/LabelInfo.xml`);
ignora e GUARDA tipos desconhecidos ao salvar; ignora e descarta link na raiz; recusa o arquivo com link interno
`javascript:`. Risco de cada um no documento limpo aberto no Word: `customUI` num .docx sem macros (o sanitizador já tira)
não roda código, mas pode desenhar uma guia falsa ("Habilitar conteúdo") — engenharia social; painel de suplemento faz o
Word oferecer/abrir um suplemento web escolhido pelo autor do arquivo (com pedido de confiança) — é o único item ativo;
assinatura deixa de ser válida depois da limpeza (os bytes mudam) e só gera aviso; miniatura é uma imagem mostrada pelo
Explorer; tipo desconhecido não faz nada no Word, mas leva bytes arbitrários dentro de um documento que o host considera
limpo. O rótulo de confidencialidade é legítimo e precisa FICAR: tirá-lo apaga a classificação da empresa sem aviso.
**O que outras bibliotecas fazem:** as que PRESERVAM o pacote guardam tudo — System.IO.Packaging aceita qualquer tipo na
raiz (só recusa alvo interno absoluto); o Open XML SDK carrega tipo desconhecido como `ExtendedPart` e o salva, e o
validador não reclama de `ExtendedPart` (só de parte CONHECIDA fora do lugar, `PartIsNotAllowed`;
`MarkupCompatibilityProcessSettings` trata marcação `mc:` dentro do XML, não relacionamentos); Apache POI (`OPCPackage`) e
docx4j (carrega como `BinaryPart`, com aviso) também guardam e regravam. O LibreOffice lê só o que conhece e, ao salvar,
monta um pacote novo a partir do próprio modelo — o desconhecido some (lista fechada "por reconstrução"). As ferramentas
de SEGURANÇA usam lista fechada: OWASP (validação por lista permitida, não por lista proibida), os sanitizadores de HTML
(tags, atributos e esquemas permitidos) e os produtos de "desarmar e reconstruir" documentos. Nenhum sanitizador de OOXML
documenta a raiz. No corpus de paridade (2.802 documentos) os tipos na raiz são só `officeDocument` (2.799), propriedades
core/app (15), custom (1) e o link do documento de teste das falhas — a lista fechada não mudaria nenhum outro.
**Opções:**
a) como está: regras de exclusão (= o Word, que guarda o desconhecido);
b) lista fechada: ficam `officeDocument`, propriedades core/app/custom, miniatura e rótulo de confidencialidade (também
nas grafias do OOXML Strict); sai todo o resto — `customUI`, painéis de suplemento, assinatura, desconhecidos — e as
partes deles somem no salvar (ficam inalcançáveis);
c) meio-termo: (a) + tirar os conhecidos ativos ou inúteis (`customUI`, painéis de suplemento, assinatura); desconhecido
fica, como no Word;
d) (b) com uma opção para o host manter tipos a mais (`SanitizeOptions`), para quem precisar levar algo próprio.
**Custo:** pequeno em todas — uma lista, testes no `sec2_sanitizer`; o `csharp_09` continua igual (paridade com o C#
intacta) e no corpus só o documento de teste muda.
**Risco:** (b) pode tirar um tipo novo que um Office futuro venha a ler; como nada do conteúdo visível depende da raiz além
do `officeDocument`, o pior caso é perder esse extra no documento limpo. (a)/(c) deixam passar o que não conhecemos.
**Recomendo:** (b), sem a opção de (d) por enquanto (entra se um host pedir). O sanitizador é a fronteira de segurança do
host, e fronteira de segurança usa lista fechada; a raiz tem poucos tipos legítimos, e o que sai não aparece no documento.
Para quem usa a API: o documento limpo perde personalizações de faixa de opções, painéis de suplemento, assinatura (que já
estaria inválida) e extras desconhecidos do pacote; texto, propriedades, rótulo de confidencialidade e miniatura ficam. Os
componentes web e o app desktop não mudam (não leem a raiz).
**Fontes:** [Open XML SDK PackageValidator.cs](https://github.com/dotnet/Open-XML-SDK/blob/main/src/DocumentFormat.OpenXml.Framework/Validation/PackageValidator.cs) ·
[ExtendedPart](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.packaging.extendedpart) ·
[POI OPCPackage](https://poi.apache.org/apidocs/dev/org/apache/poi/openxml4j/opc/OPCPackage.html) ·
[docx4j Load3.java](https://github.com/plutext/docx4j/blob/master/docx4j-core/src/main/java/org/docx4j/openpackaging/io3/Load3.java) ·
[LibreOffice oox xmlfilterbase.cxx](https://git.libreoffice.org/core/+/refs/heads/master/oox/source/core/xmlfilterbase.cxx) ·
[Suplemento que abre com o documento](https://learn.microsoft.com/en-us/office/dev/add-ins/develop/automatically-open-a-task-pane-with-a-document) e
[avisos de confiança](https://learn.microsoft.com/en-us/office/dev/add-ins/publish/manage-trust-options) ·
[rótulo de confidencialidade na raiz (exemplo)](https://github.com/catamphetamine/write-excel-file/blob/master/README_FEATURE_SENSITIVITY_LABEL.md) ·
[OWASP Input Validation](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html).
**Resposta (01/12):** (b) lista fechada. — **feito em 01/12** (`uo-docx-d3.md` §9 "S2 as built"). Para quem usa a API .NET:
o `RemoveUnsafeContent` (ligado nos perfis `Content` e `Output` do `DocxSanitizer`) agora deixa na raiz do pacote só o
documento principal, as propriedades (core, app e custom), a miniatura e o rótulo de confidencialidade, nas grafias
Transitional e Strict conferidas na especificação, na documentação da Microsoft e no próprio Word; todo o resto da raiz sai
— faixa de opções personalizada (`customUI`, as duas versões), painel de suplemento que abre com o documento, assinatura
digital, tipos desconhecidos e qualquer relacionamento externo — e as partes que só eles alcançavam somem ao salvar. Não há
opção nova; o texto, as propriedades, o rótulo e a miniatura ficam iguais, e o Word abre o documento limpo sem pedir reparo
(medido). Os componentes web e o app desktop não mudam (não leem a raiz).

## Write — decisões de verdade

### W3 — Memória que o visualizador não devolve
**O que é:** para abrir rápido, o visualizador guarda as fontes e não encolhe a memória do WebAssembly. Depois de abrir
um documento de 500 páginas, a aba fica com cerca de 192 MiB até recarregar a página, mesmo fechando o documento.
**Opções:** a) aceitar e documentar (como está); b) quando nenhum visualizador da página tiver documento aberto, descartar
o módulo e recriá-lo no próximo uso — devolve tudo, mas o próximo documento abre um pouco mais devagar (reenvia ≈ 7 MiB
de fontes).
**Recomendo:** (b), porque hosts com muitas aberturas na mesma aba (ex.: lista de documentos) acumulariam memória.
**Resposta:**

### W5 — Documento com efeitos pesados demais
**O que é:** um documento com centenas de trechos com brilho/sombra pode levar muito tempo para desenhar (caso de teste:
600 trechos com brilho grande — 1,5 a 2,6 s na tela; o Word leva 0,33 s). Não há limite de tempo, e gerar o PDF no
navegador não pode ser cancelado no meio.
**Opções:** a) sem limite (como está); b) limite por página: acima dele os efeitos são desenhados de forma simplificada,
com aviso; c) (b) + poder cancelar o PDF no meio.
**Recomendo:** (c) para documentos de terceiros (não confiáveis) e (a) para os confiáveis — é a mesma separação que já
existe para os outros tetos.
**Resposta:**

### W6 — Teste de robustez contínuo do editor
**O que é:** "fuzz" = bombardear o código com documentos e comandos aleatórios por horas para achar travamentos. O motor
do servidor já tem; a sessão do editor no navegador só tem um teste curto de 10 s.
**Opções:** a) criar o fuzz do editor e rodar toda noite no CI; b) deixar como está.
**Recomendo:** (a). O editor recebe documentos de qualquer origem.
**Resposta:**

### W7 — Casos em que o Rust é mais lento que o TS antigo
**O que é:** no geral o Rust é mais rápido (abrir 0,56×, PDF 0,67× do tempo do TS). Mas no navegador Chromium o layout de
um documento de 500 páginas leva 9,0 s contra 7,1 s do TS, e a primeira abertura "fria" ≈ 1,8× mais lenta. A causa
provável é o navegador ainda otimizando o wasm nos primeiros segundos; não foi medida.
**Opções:** a) aceitar para a 0.10; b) investigar e tentar reduzir antes de lançar.
**Recomendo:** (b) com prazo curto (medir a causa; se for do navegador, aceitar).
**Resposta:**

### W8 — Tamanho do download do visualizador
**O que é:** o motor do visualizador do Write tem 1,59 MB comprimido (o TS antigo começava com 0,30 MB, mas baixava o
resto depois). Dá para compilar o motor otimizado para tamanho em vez de velocidade.
**Opções:** a) como está (1,59 MB); b) otimizar o leitor de docx para tamanho: 68 KB a menos, abrir 14 % mais lento;
c) otimizar tudo para tamanho: 156 KB a menos, abrir 60 % mais lento.
**Recomendo:** (a). 68 KB é pouco perto do custo de abrir 14 % mais devagar.
**Resposta:**

### W10 — Pico de memória ao paginar documentos grandes
**O que é:** enquanto pagina, o motor usa por um momento o dobro da memória que fica depois: 174 MiB num documento de 500
páginas (o TS chegava a 730 MiB). A meta interna era menor e não foi cumprida.
**Opções:** a) aceitar (já é 4× melhor que o TS); b) investigar e reduzir antes da 0.10.
**Recomendo:** (a), e reduzir depois se aparecer problema em celular.
**Resposta:**

### W12 — Mudanças na API C# de edição (usada pelo clickCompliance)
**O que é:** a API de edição C# (`DocxBodyWriter`, templates, sanitizador…) foi portada para o Rust com 11 mudanças que
quebram código de quem usa. As que mais afetam: uma exceção única `OfficeLimitExceededException` (com `Stage`) para
todos os limites; sai `DocxCustomInlines.Create`; os objetos de documento passam a ser `IDisposable` (precisa `using`) e
travam por documento (thread-safe); mensagens de exceção em inglês; os tipos do antigo `UniversalOffice.Core` passam para
dentro do Docx. Lista completa: `core/docs/modules/uo-docx-d3.md` §4.5.
**Opções:** a) aprovar as 11 (eu listo no CHANGELOG com o guia de migração); b) desfazer algumas [quais] para o
clickCompliance não precisar mudar.
**Recomendo:** (a), mas confira se o clickCompliance usa `DocxCustomInlines.Create` e mensagens de exceção em português.
**Resposta:**

### W14 — Hifenização igual à do Word
**O que é:** o Word usa padrões de hifenização próprios (fechados). Com os padrões abertos que usamos, as quebras de
linha batem com o Word em 97 % dos parágrafos em português (877/900), 90 % em inglês e 99,8 % em espanhol.
**Opções:** a) manter os padrões abertos (como está); b) eu procurar e baixar outros padrões abertos (licença verificada)
e medir se aproximam mais do Word; c) montar uma lista de exceções com as palavras que medimos no Word.
**Recomendo:** (b) para o inglês, que é onde está a diferença; (c) depende de você aceitar dados tirados da saída do Word.
**Resposta:** linhas 100 % iguais ao Word (01/12) — feito; ver "Respostas do mantenedor" no topo.

## Slides — decisões de verdade

### P1 — Quanto histórico de desfazer o editor guarda
**O que é:** o editor do Slides guarda 100 passos de desfazer e, além disso, um teto de memória: 64 MiB no navegador e
256 MiB no .NET; acima do teto, os passos mais antigos são descartados. No Sheet você escolheu 1 GiB no .NET e "o passo
mais novo nunca é descartado".
**Opções:** a) como está; b) igual ao Sheet.
**Recomendo:** (b), por coerência entre os produtos.
**Resposta:**

### P10 — Fonte que não existe no computador
**O que é:** quando um slide usa uma fonte que não está instalada (ex.: uma fonte de marca), o PowerPoint desenha em
Calibri. Nós usamos a regra comum dos três produtos: a substituta de mesma largura se houver (ex.: Arial → Liberation
Sans), senão Liberation Sans. A Calibri não pode ser distribuída; a versão aberta de mesma largura é a Carlito.
**Opções:** a) manter a regra comum (como está); b) imitar o PowerPoint: fonte latina desconhecida → Calibri se
instalada, senão Carlito.
**Recomendo:** (b) no Slides: o texto fica com a mesma largura do PowerPoint, então as quebras de linha batem.
**Resposta:**

## Sheet — decisões de verdade

### S1 — Recalcular tudo tão rápido quanto o Excel
**O que é:** o cálculo já empata ou vence o Excel (em 1 thread) em quase tudo. Sobram dois casos de "recalcular a
planilha inteira" que levam o dobro do Excel: uma cadeia de 100 mil fórmulas (8 ms contra 4 ms) e 1 milhão de fórmulas
iguais (78 ms contra 36 ms). Ainda é 8 a 16 vezes mais rápido que o TS antigo. Chegar ao Excel exige redesenhar como o
recálculo completo é organizado.
**Opções:** a) redesenhar antes da 0.10; b) depois da 0.10; c) não fazer.
**Recomendo:** (b). A diferença só aparece em planilhas muito grandes e não é perceptível ao usuário.
**Resposta:**

### S2 — Tamanho da mensagem por quadro ao rolar uma planilha enorme
**O que é:** ao rolar uma planilha de 200 mil linhas, cada quadro já sai no tempo-alvo (0,56 ms de 1 ms), mas a
mensagem enviada do motor para a tela tem 51 KB, 3,7 % acima do teto interno de 48 KB. Não há efeito visível; o teto é
uma meta nossa.
**Opções:** a) aceitar os 3,7 %; b) mudar o formato da mensagem para caber; c) subir o teto.
**Recomendo:** (a).
**Resposta:**

## Só confirmar (escolhas internas já implementadas; nada muda para quem usa o produto)

Responda "aprovo o bloco" ou cite o item que quer discutir.
- **W1** — escolhas técnicas do visualizador do Write (como erros e o PDF passam entre o wasm, o .NET e o JS; formato
  dos dados de tela).
- **W2** — o servidor .NET roda cada conversão numa thread com pilha grande, para documentos com tabelas muito aninhadas
  não derrubarem o processo; limites de tamanho de arquivo iguais aos do C# para documentos de terceiros.
- **W4** — tetos para documentos de terceiros (desfoque, efeitos, imagens): medidos em 860 documentos reais sem nenhuma
  recusa indevida.
- **W9** — seis ordenações internas que só diferem em documentos corrompidos (com número inválido): passar a usar a
  rotina comum (−10 KB). Eu faço se você aprovar.
- **W11** — três escolhas de como a sessão do editor guarda o estado internamente.
- **W13** — latência ao digitar: igual ao TS em 50 páginas, bem melhor em 500; Enter/Backspace duas vezes mais rápidos.
- **P2, P3, P6** — detalhes de testes e de medição internos do Slides (P3: um arquivo hostil que travava o TS agora
  desenha).
- **P4** — o conversor de `.ppt` é um download separado, só quando abre um `.ppt` (mesma escolha do `.xls` no Sheet).
- **P5** — texto curvado (WordArt): fica como está até medirmos a regra do PowerPoint para curvas não circulares.
- **P7** — escolhas internas do motor de gráficos.
- **P8** — escolhas iniciais do port do Slides (como o texto é medido, corpus de testes).
- **P9** — onde o PowerPoint e o TS antigo diferem, o produto segue o PowerPoint (sua regra "o Office manda").
- **P11** — nova dependência aberta `zune-jpeg` (MIT/Apache/Zlib) para decodificar JPEG no PDF.
- **S3** — escolhas iniciais do port do Sheet (fonte pelo nome, expressões regulares, separadores pelo navegador).
**Resposta (bloco):**

## Já decidido (só referência)

- **Só o motor Rust (25/11):** sai o atributo `engine`, os motores TS e o C# antigo de `dotnet/`; o converter fica sobre
  Rust; sem WebAssembly = erro claro; a 1ª 0.10 lê PDF com `pdfjs-dist`/PdfPig; APIs públicas podem quebrar na 0.10;
  `UniversalOffice.Core` depreciado. Tudo isso está feito no `rust-core`.
- **SEC1 (01/12):** sem 0.9.x corrigida.
- Sheet: SH1–SH8 respondidos com o Excel; Slides: Safari do M4 aceito com pendências; Write: "o Word manda sobre o TS".

## Já resolvidas ou obsoletas (não perguntar de novo)

- CSP estrita no Safari 15, wasm2js (G26), G22, G12, SW-3/5/7/14, os caminhos do Slides no modelo TS, o critério
  "≤ 0,5× o TS" do Sheet, toolchain Rust 1.100, os modos Web/Rascunho/Estrutura do editor.
- A colagem que ignorava a `formatting-policy` foi corrigida antes do commit da onda C1.
