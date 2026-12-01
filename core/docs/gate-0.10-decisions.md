# Portão da 0.10 (Rust como único motor) — folha de decisões

Estado em 2026-12-01, branch `rust-core` (HEAD `bb665f16`, todo o plano só-Rust commitado). Fontes: `core/docs/HANDOFF.md`,
`core/docs/rust-only-plan.md`, os registros em `core/docs/modules/` e `docs/security.md`.

**Como ler:** cada decisão diz o que muda para quem USA o produto (ou para a manutenção), o que cada opção causa e o que eu
recomendo. "Hoje" é como o código está agora: se você concorda com o "hoje", responda "aprovo" e nada muda. As escolhas
puramente internas, que não mudam nada para quem usa o produto, estão juntas no fim, num bloco "só confirmar".

## Respostas do mantenedor (2026-12-01)

- **X1:** trazer a 0.9.4 agora (juntar a main e refazer no Rust o que faltar). — **feito em 01/12** (merge `b8224845`):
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
  depois de pedir confirmação; nós não abrimos — recomendo manter fechado (é o caminho de ataques como o `ms-msdt:`) → **resposta 01/12: igual ao Word** (confirmação e abre);
  (2) UTF-8 inválido: o Word recusa, nós mostramos com `�` — recomendo recusar só na API .NET → **resposta 01/12:** recusar
  na API .NET com opção de desligar a recusa e um método `Try…` que devolve `false` em vez de lançar, embasado no que outras
  bibliotecas fazem; nos componentes pode abrir, se abrir não for risco, mostrando um aviso de recuperação como o do Word; (3) S7: limite de trabalho por
  chamada para modelos vindos de usuários; (4) S2: lista fechada de tipos de relacionamento do pacote (o Word guarda tipos
  desconhecidos; hoje seguimos o Word). → **(3) e (4), 01/12:** o mantenedor pediu recomendações elaboradas, com o que outras
  bibliotecas fazem, antes de decidir.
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
- **W6:** anotado para depois — o fuzz do editor não impede a 0.10 (01/12).
- **W7:** investigar.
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
- **S1:** depois da 0.10; anotado.
- **S2:** aceitar os 3,7 %.

## Ações só suas

- [ ] **Push do `rust-core`**: o `origin/rust-core` está em `a0dcced7` (24/11); o local está em `b8224845` (01/12), com todo o plano só-Rust, as respostas de 01/12 e a 0.9.4 commitados.
- [ ] **1ª execução verde do `rust-core.yml`**: nunca rodou (o arquivo era recusado pelo GitHub; corrigido em `0f71b929`). Vem com o seu push. As 5 plataformas da biblioteca nativa além de win-x64 também compilam pela 1ª vez no CI.
- [x] **Teste em Safari real** (01/12, BrowserStack + devtunnel; os três achados — aviso falso de hifenização, `favicon.ico` e
  `apple-touch-icon` ausentes, 404 de `liberationsans-*-advances.json` — corrigidos em 01/12): Safari 27 e 16.5 no macOS, iPhone e iPad com iOS 27 — Write, Sheet, Slides, diff e os dois visualizadores abrem, desenham, editam e exportam, sem erro; CSP estrita com `wasm-unsafe-eval` ok no Safari 16.5. Não coberto: digitação real no iOS, Safari/iOS 15. Evidências em `core/target/tmp/safari/`.
- [ ] **Merge da 0.10 na `main`** (a 0.9.4 do `origin/main` já está no `rust-core` desde `b8224845`: o merge na `main` é direto).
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
**Resposta:** (a), 01/12 — feito (`b8224845`).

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
**Resposta:**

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
