# Portão da 0.10 (Rust como único motor) — folha de decisões

Estado em 2026-12-01, branch `rust-core` (HEAD `b0d71843` mais trabalho não commitado). Fontes: `core/docs/HANDOFF.md`,
`core/docs/rust-only-plan.md`, os registros em `core/docs/modules/` (citados em cada item) e `docs/security.md`.

**Como responder:** escreva a letra da opção (ou "aprovo") em cada **Resposta:**. "Já no código: sim" quer dizer que a
opção recomendada já está implementada e testada; "aprovo" mantém, outra letra pede mudança. Os registros também têm
tabelas "Decisions (declared)" com variantes menores já implementadas; esta folha traz só o que eles pedem a você.

Glossário: **TS** = motores TypeScript antigos (saem na 0.10; ficam só como referência congelada fora do repositório);
**wasm** = módulo WebAssembly que o navegador baixa; **gzip** = tamanho transferido no download; **oráculo** = medição
no Word/PowerPoint/Excel de verdade; **`ts_strict()`** = modo de teste que imita o TS antigo.

## Ações só suas

- [ ] **Push do `rust-core`**: o `origin/rust-core` está em `a0dcced7` (24/11); o local está em `27366030` (01/12) com todo o plano só-Rust commitado, nada pendente na árvore.
- [ ] **1ª execução verde do `rust-core.yml`**: as execuções de 23–24/11 falharam em 0 s ("workflow file issue": `runner.temp` no `env` de um job) — corrigido em `0f71b929`; nenhum job rodou ainda, a 1ª execução vem com o seu push. As outras 5 plataformas da biblioteca nativa (só win-x64 foi compilada aqui) também rodam pela 1ª vez no CI.
- [ ] **Teste em Safari real** do caminho só-Rust (Write e Slides foram testados antes da remoção do TS; o Sheet nunca rodou em Safari real, só WebKit headless). Pelo BrowserStack eu dirijo o Safari, mas ele precisa alcançar as páginas: autorize instalar o binário do BrowserStack Local aqui OU publicar uma prévia (ex.: um deploy de teste do site).
- [ ] **Merge da 0.10 na `main`**: o `origin/main` está em `82aa20bc` (0.9.4, 12/11), que o `rust-core` NÃO contém (ver X1); a `main` local está velha (0.9.2).
- [ ] **Publicar** na ordem font-files → npm → NuGet pelo `publish-packages.yml`, primeiro com `dry_run`. O job NuGet agora empacota as fachadas de `core/dotnet` (Docx, Xlsx, Pptx, Converter) com a biblioteca nativa de 6 plataformas (passo 5 feito em `f7b09a54`).
- [ ] **Trusted Publishing no nuget.org** para os ids que a 0.10 publicar (política para o repositório e o workflow + segredo `NUGET_USER`).
- [ ] **`smoke:packaged` do app desktop**: roda à mão (abre janelas de verdade); o smoke de desenvolvimento passou 45/45 com janelas ocultas.
- [ ] **Depreciar `UniversalOffice.Core`** no nuget.org (decidido em 25/11).
- [ ] **Confirmar o force-push das reescritas de histórico de outubro** (a memória registra a 4ª reescrita, 12/10, com push pendente) e o pedido de purga ao suporte do GitHub.

## Lançamento e .NET

### X1 — A 0.9.4 não está no `rust-core`
**Contexto:** achado agora no git, não está nos registros. A 0.9.4 (`origin/main`) trouxe: `link-schemes`/`checkLinkAddress`
no Write, `worker.js`/`hunspell.js` da revisão ortográfica (CSP estrita), Slides pulando slides e formas ocultas com
um link por trecho, `ribbon.trailing`, Ajuda › Sobre só com `about`, abertura mais rápida. O `rust-core` saiu de
`d0f45bc5` (o commit anterior): `checkLinkAddress`, `visibleSlideIndexes` e o `worker.js` não existem nele, e o CHANGELOG
não tem seção 0.9.4. O Slides e o Sheet do `rust-core` já filtram links por conta própria (pode haver sobreposição).
**Opções:** a) juntar o `origin/main` no `rust-core` antes da 0.10 e levar ao caminho Rust o que for motor;
b) fazer o merge só no lançamento e listar no CHANGELOG o que da 0.9.4 a 0.10 ainda não tem.
**Recomendação do registro:** nenhuma (não foi visto). **Já no código:** nada.
**Resposta:**

### N1 — Forma da API NuGet (plano §13 B)
**Contexto:** as fachadas C# sobre o núcleo Rust (`UniversalOffice.Docx`, `.Pptx`, `.Xlsx`) substituem o C# antigo.
Forma implementada: funções estáticas de uma chamada (`PptConverter.ToPptx`, `XlsConverter.ToXlsx`, `PptxPdf.ToPdf`)
+ um objeto descartável para o documento aberto (`PptxDeck`, a pasta de trabalho do Xlsx). A biblioteca nativa (uma por
plataforma) vai dentro do pacote Docx; Pptx e Xlsx dependem dele (≈ 100 KB a mais para quem só usa Slides).
**Opções:** a) aprovar como está; b) mesma API, com um pacote `UniversalOffice.Native` separado para a biblioteca
nativa (só move arquivos); c) outra forma.
**Recomendação do registro:** implementou (a) e chama (b) de "forma mais limpa" agora que há três fachadas, sem escolher.
**Também em aberto (ambíguo nos registros):** se `.Pptx` e `.Xlsx` são publicados na 0.10 — o workflow diz "empacotados,
ainda não publicados" e o plano só-Rust não diz. **Já no código:** (a).
**Resposta (forma):**
**Resposta (Pptx/Xlsx na 0.10?):**

### G14 — Bibliotecas nativas por plataforma no NuGet
**Contexto:** um NuGet com núcleo Rust precisa de uma biblioteca nativa por plataforma (RID) em `runtimes/<rid>/native`.
Nada disso existe: nenhum job de CI compila as plataformas e junta antes do `dotnet pack`; a fachada só foi testada no
Windows. Sem isso o pacote só funciona onde foi compilado.
**Opções:** a) nativo por RID: win-x64, win-arm64, linux-x64, linux-arm64, linux-musl-x64, osx-arm64, e osx-x64 (o
registro deixa com "?"); b) Wasmtime: um `.wasm` para todas as plataformas (dependência nova; velocidade não medida).
**Recomendação do registro:** o plano só-Rust (passo 5) segue (a); osx-x64 em aberto. **Já no código:** nada.
**Resposta:**

## Segurança

### SEC1 — Corrigir a linha publicada 0.9.x?
**Contexto:** o publicado (0.9.4) tem quatro achados que a 0.10 corrige ou elimina. C#: **S1** link `javascript:` sem
`TargetMode="External"` passa pelo sanitizador (médio); **S6** o importador é recursivo: um documento hostil com milhares
de estilos encadeados estoura a pilha e derruba o processo do servidor (grave). TS: o viewer do Slides e o Sheet abrem o
endereço do link sem filtrar o esquema (`javascript:`, `file:`…) — conferido no `origin/main` (Slides
`universal-slides-viewer.ts:1189`, Sheet `universal-sheet.ts:1559`). No `rust-core` os dois filtram e o C# sai.
**Opções:** a) lançar 0.9.5 com as quatro correções; b) 0.9.5 só com S6 e os filtros de link; c) nada, esperar a 0.10.
**Recomendação do registro:** não escolhe; se houver patch do C#: limitar a profundidade (S6) e checar todo relacionamento
de hyperlink pelo esquema, qualquer que seja o modo (S1). **Já no código:** nada na 0.9.x.
**Resposta:**

### SEC2 — Achados do sanitizador no port Rust (0.10)
**Contexto:** o sanitizador foi portado do C# idêntico (paridade), então a 0.10 herda S1–S5, S7 e S8 (S6 já foi corrigido
no port, profundidade máxima 256). S1 link `javascript:` interno; S2 relacionamentos do pacote (`_rels/.rels`) não
examinados; S3 `href` de formas VML; S4 glossário não varrido; S5 campo sem fim mantém a instrução; S7 trabalho
quadrático em modelo hostil; S8 parte `windows-1252` lida como UTF-8 (`uo-docx-d3.md` §9).
**Opções:** a) corrigir na 0.10 conforme as recomendações do registro (muda o resultado vs. o C# 0.9; a 0.10 pode
quebrar); b) manter a paridade com o C#; c) corrigir só [ids].
**Recomendação do registro:** cada achado tem uma correção recomendada; a escolha ficou com você. **Já no código:** (b).
**Resposta:**

## Write

### W1 — Bloco "aceitar como construído" (marco 1, viewer)
**Contexto:** escolhas técnicas do marco 1 sem mudança de resultado, já implementadas e testadas: G1 (caminho de leitura
num arquivo compartilhado por wasm e FFI), G2 (último erro por thread), G3 (códigos de erro 10–13), G6 (PDF do wasm sai
por import), G8-W (seção de geometria 1,9–2,2× a mensagem de render), G8-2 (seção calculada no layout), G9–G11, G13,
G15–G18, G20, G19 (job LeakSanitizer na fachada C#, nunca rodou), SW-1…SW-16 e SPEED-1…5 (viewer; SW-9: a publicação
falha sem o wasm).
**Opções:** a) aprovar o bloco; b) aprovar exceto [ids].
**Recomendação do registro:** (a) (revisão do marco 1). **Já no código:** sim (`uo-bindings.md` "Decisions taken (wave 7)").
**Resposta:**

### W2 — Pilha e limites de pacote (G23, G25)
**Contexto:** G23: 56+ tabelas aninhadas estouravam a pilha nativa e matavam o processo .NET; hoje cada conversão do
servidor roda numa thread própria de 16 MiB (64 em debug) e 64 e 200 níveis convertem. G25: entrada não confiável abre
com os limites do C# (256 MiB por parte, 512 MiB no total); confiável, 2 GiB/4 GiB.
**Opções:** G23 a) manter a thread; b) também reduzir a pilha por nível; c) baixar a profundidade do layout abaixo de 64.
G25 a) como está; b) os limites do C# nos dois níveis, com opção explícita para aumentar.
**Recomendação do registro:** G23 (a), G25 (a). **Já no código:** sim.
**Resposta:**

### W3 — Memória do viewer que não volta (G27, G28, G29)
**Contexto:** um ambiente de fontes por página (abre mais rápido) tem três efeitos: G27 quando enche (128 MiB de fontes),
famílias novas caem na substituta até recarregar; G28 a memória do wasm nunca encolhe — depois de um documento de 500
páginas fica perto de 192 MiB até recarregar a página; G29 retido após fechar: 13,6 MB vivos (antes 4,85 MB, +181 %,
acima da regra de 10 %), estável em 200 ciclos.
**Opções:** a) aceitar e documentar (o README do viewer já diz "devolvida ao recarregar"); b) descartar e recriar o
módulo quando nenhum viewer tiver documento (devolve tudo; reenvia ≈ 7 MiB de fontes); c) perfil "telefone" em touch.
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### W4 — Tetos para documentos não confiáveis (G5, G31)
**Contexto:** tetos para arquivos de terceiros: raio de desfoque 256, camadas de efeito 16 Mpx, imagens 40 Mpx (perfil
telefone 4 Mpx, G16). Medido no corpus real: 860 documentos convertidos como confiáveis e não confiáveis, 860 PDFs
idênticos, 0 recusas falsas.
**Opções:** a) manter os números; b) outros números.
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### W5 — Orçamento de trabalho para efeitos de brilho/sombra (G24)
**Contexto:** uma página de teste com 600 trechos de brilho de 78,7 pt levava 61 s. O PDF já usa a regra de resolução do
Word (1,3 s em wasm; Word 1,2 s); a tela usa camadas grosseiras suavizadas (6,2 → 1,5 s a 96 dpi; 39,7 → 2,6 s a 192 dpi;
Word 0,33 s). Não há teto de trabalho, e o PDF no wasm não pode ser cancelado no meio (imprimir/baixar na thread principal).
**Opções:** a) sem orçamento (como está); b) orçamento por página/documento que descarta efeitos com aviso ou falha;
c) (b) + cancelamento dentro do PDF do wasm.
**Recomendação do registro:** (a), porque um orçamento muda o resultado vs. o TS (com o TS fora do produto, esse
argumento pesa menos). **Já no código:** (a).
**Resposta:**

### W6 — Fuzz da sessão do editor no wasm (G21)
**Contexto:** fuzz = teste com entradas aleatórias por muito tempo. O pipeline do servidor tem (96.040 execuções, 0
falhas). A sessão do editor no wasm não: o alvo não cabe em `core/fuzz` (símbolos duplicados com `uo-ffi`, LNK1169).
Hoje a cobertura é um laço de 10 s (`session_hostile.test.mjs`) e os testes sem pânico.
**Opções:** a) crate de fuzz próprio (lock file próprio) + job noturno no CI; b) manter a cobertura atual na 0.10.
**Recomendação do registro:** nenhuma ("open item for the maintainer"). **Já no código:** (b), de fato.
**Resposta:**

### W7 — Casos mais lentos que o TS (G30)
**Contexto:** no total o Rust é mais rápido (vs. TS: nativo 0,90, wasm 0,94 em 68 documentos; abrir 0,56/0,61; PDF
0,67/0,77). Mais lentos: layout em wasm do documento de 500 páginas 1,40× o TS (5,9 s vs 4,2 s, causa aberta); no
Chromium, total 1,12–1,20× o TS, abertura fria ≈ 1,8×, layout 9,0 s vs 7,1 s (hipótese de "tier-up" do compilador
não medida). PDF do servidor Rust vs. o C# antigo: nunca cronometrado.
**Opções:** a) aceitar para a 0.10; b) investigar antes (alocador/`memory.grow`, tier-up, cronometrar o servidor).
**Recomendação do registro:** medir o tier-up no Chromium e então aceitar ou rejeitar. **Já no código:** nada.
**Resposta:**

### W8 — Tamanho do módulo do viewer (G7 + D-2)
**Contexto:** `uo-write.wasm` tem 4,46 MB bruto / **1,59 MB gzip** (25/11; era 1,405 MB em 7/11 — cresceu com links e
inlines no Rust). O JS do `document-viewer` caiu para 470 KB gzip; `.doc` é outro módulo (239 KB gzip, só quando abre
`.doc`). O TS antigo começava com ≈ 0,30 MB gzip. Orçamento do plano para os viewers do Slides/Sheet: 1,6 MB gzip.
**Opções:** a) aceitar; b) D-2 `opt-level="s"` no uo-docx: −68 KB gzip, layout +3,3 %, abrir +14 %, total +2,4 %;
c) `"z"`: −156 KB gzip, layout +7–9 %, abrir +60 %; d) fixar um orçamento e cortar até caber.
**Recomendação do registro:** (b) só se você aceitar ≤ +3 % no layout e ≤ +15 % ao abrir; G7 sem recomendação.
**Já no código:** (a).
**Resposta:**

### W9 — Ordenações com NaN no layout (D-1)
**Contexto:** seis ordenações do layout, quando a chave é NaN (número inválido, só em documento estranho), dão hoje uma
ordem diferente da do V8 (o motor JS que o TS usava). Passá-las pelo núcleo de ordenação comum economiza ≈ 49 KB bruto /
≈ 10 KB gzip e muda a ordem só com NaN, para a do V8; antes é preciso provar com uma entrada NaN por local.
**Opções:** a) fazer (com a prova por local); b) não fazer.
**Recomendação do registro:** trocar só onde a ordem do V8 for reproduzida. **Já no código:** não.
**Resposta:**

### W10 — Pico de memória do layout
**Contexto:** durante uma chamada de layout o pico é ≈ 2,0× a memória que fica retida depois: 35 MiB em 100 páginas,
174 MiB em 500 (o TS tinha pico de processo de 339 e 730 MiB). A meta do plano ("retido + 2× a maior página + fontes")
não foi cumprida como escrita; causa provável (crescimento de vetores, passes de balanceamento) não investigada. Retido:
45–99 B por caractere (meta de 48 no documento de 500 páginas: cumprida).
**Opções:** a) aceitar (0,23–0,41× a memória do TS); b) investigar e reduzir antes da 0.10.
**Recomendação do registro:** nenhuma ("decision for the maintainer"). **Já no código:** (a), de fato.
**Resposta:**

### W11 — Sessão do editor: três escolhas de arquitetura (D2a)
**Contexto:** (1) D2a-U6: assinaturas internas que dependem da ordem das chaves (como o TS), em vez de uma etiqueta de
ordem por trecho em `write::sig`; (2) D2a-C2: depois de desfazer no cabeçalho/rodapé, qual parte a página mostra —
implementado: o shell passa a parte (alternativa: pergunta nova ao layout); (3) D2a-C1: nota, cabeçalho ou caixa de texto
com tabela editados pela lista achatada de parágrafos (forma do TS), em vez de como histórias (mudaria o comportamento;
nenhuma nota do corpus tem tabela).
**Opções:** a) manter as três variantes implementadas; b) mudar [qual].
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### W12 — API C# de edição (D3A-1…D3A-13)
**Contexto:** a API de edição C# (que o clickCompliance usa) foi portada com 13 escolhas de forma, por exemplo: D3A-1 uma
exceção `OfficeLimitExceededException` com `Stage`; D3A-2 sai `DocxCustomInlines.Create`; D3A-7 `IDisposable` e trava
por documento; D3A-8 mensagens de exceção em inglês; D3A-9 tipos do Core dentro do assembly Docx (coerente com depreciar
`UniversalOffice.Core`). São 11 quebras declaradas vs. a 0.9 (`uo-docx-d3.md` §4.5), ainda fora do CHANGELOG.
**Opções:** a) aprovar em bloco; b) mudar [ids].
**Recomendação do registro:** nenhuma explícita; as variantes ficam enquanto você não decidir. **Já no código:** sim.
**Resposta:**

### W13 — Latência e memória ao digitar
**Contexto:** documento de 50 páginas: digitar 6,5–6,9 ms por tecla vs. TS 6,2–7,2 (empate na mediana, p95 menor);
Enter/Backspace 66/64 ms vs. 129/121. 500 páginas: digitar 16 vs. 24 ms. A meta "abaixo do TS" não foi cumprida na
mediana de 50 páginas. A memória do wasm cresce ao digitar (500 páginas termina perto de 0,6 GB); D-L7 criou um perfil
"telefone" com caches menores, que nenhum host usa ainda.
**Opções:** a) aceitar; b) mais trabalho de latência/memória antes da 0.10.
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### W14 — Hifenização igual à do Word
**Contexto:** o Word usa padrões de hifenização próprios (proprietários). Com os padrões abertos, as quebras de linha
batem com o Word em pt 877/900, en 809/900 e es 898/900 parágrafos.
**Opções:** a) manter os padrões abertos; b) autorizar baixar fontes de padrões com licença verificada e medir;
c) suspender sua diretiva contra exceções tiradas da saída do Word (lista de palavras medidas).
**Recomendação do registro:** nenhuma ("the maintainer's call"). **Já no código:** (a).
**Resposta:**

## Slides

### P1 — SP1: limite de memória do histórico de desfazer
**Contexto:** o editor guarda 100 passos (como o TS) e agora também um teto de bytes: 64 MiB no navegador, 256 MiB nativo;
acima dele descarta os passos mais antigos. No Sheet você decidiu 100 passos, 64 MiB no navegador e **1 GiB** nativo,
sempre mantendo o passo mais novo.
**Opções:** a) aceitar os números; b) alinhar ao Sheet (1 GiB nativo, passo mais novo sempre mantido); c) outros.
**Recomendação do registro:** aceitar. **Já no código:** (a).
**Resposta:**

### P2 — SP2: comparação de modelo com chaves ordenadas
**Contexto:** só testes: o JSON canônico do modelo é comparado com as chaves ordenadas (a ordem de criação das chaves do
TS não é comparada).
**Opções:** a) aceitar; b) comparar também a ordem.
**Recomendação do registro:** aceitar. **Já no código:** (a).
**Resposta:**

### P3 — SP3: arquivo hostil com lista enorme
**Contexto:** com um array gigante no arquivo, o TS quebra (`Math.min(...array)` → `RangeError`) e não desenha a forma;
o Rust desenha.
**Opções:** a) aceitar (o Rust desenha); b) imitar a falha do TS.
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### P4 — SP4: `.ppt` em módulo separado
**Contexto:** o conversor de `.ppt` é um módulo próprio carregado só quando abre um `.ppt` (`uo-slides-ppt.wasm`, 334 KB
gzip); o viewer `uo-slides.wasm` (1,08 MB gzip) não o carrega. É a mesma escolha que você aprovou no Sheet (SH6).
**Opções:** a) aceitar; b) `.ppt` dentro do módulo do editor.
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### P5 — DR1: texto curvado (WordArt warp)
**Contexto:** o viewer curva o texto no JS (`slides-warp.ts`, cópia do TS); o PDF, em Rust (`pdf/warp.rs`). A medição no
PowerPoint não achou a regra para caminhos não circulares (desvio ≈ 0 em 1:1 e 3:1, ≈ 7 pt em 1,5:1–2:1); quando achar,
a geometria vai para um único módulo Rust lido pelo viewer e pelo PDF.
**Opções:** a) aceitar; b) unificar já no Rust com a geometria do TS.
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### P6 — DR2 e DR3: chave das medidas e tamanho da forma
**Contexto:** DR2: a tabela de medidas de texto usa a fonte (`FaceKey`) como chave, não a string CSS (equivalente dentro
de uma pintura). DR3: orçamento `size_of::<Shape>() ≤ 256` bytes — cumprido (224 B).
**Opções:** a) aceitar os dois; b) mudar [qual].
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### P7 — CH-1…CH-6: motor de gráficos
**Contexto:** aplicadas em 17/11 com a opção recomendada: CH-1 pré-busca de medidas no quebra-linha (mesmo resultado);
CH-2 gravador nativo para a paridade rápida; CH-3 sem dependência de `uo-render`; **CH-4 o Slides NÃO canoniza os
prefixos XML da parte do gráfico** (igual ao TS; o Sheet canoniza; canonizar conserta arquivos cujo gráfico usa namespace
padrão); CH-5 fonte inválida mantém a anterior, inicial `10px sans-serif`; CH-6 mudança única de esquema.
**Opções:** a) aprovar o bloco; b) aprovar e mudar CH-4 (canonizar também no Slides; muda resultado só nesses arquivos).
**Recomendação do registro:** (a) (CH-4 pela paridade estrita com o TS). **Já no código:** (a).
**Resposta:**

### P8 — Escolhas do início do Slides (T1, T2, P1, C0) e B8-1
**Contexto:** T1 texto medido com tabelas de avanço + itens `TextRun` (como o TS); T2 fonte instalada pelo nome é
desenhada pelo navegador (regra do Slides/Sheet; o Write só usa fonte com o arquivo); P1 PDF no escopo M4 (os efeitos
foram portados e medidos depois); C0 corpus = decks gerados + 53 amostras versionadas (nada baixado); B8-1 uma edição que
falha volta inteira ao estado anterior (o TS deixava a mudança parcial) — revisada e mantida.
**Opções:** a) aprovar; b) mudar [qual].
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### P9 — Regras do PowerPoint como padrão do produto
**Contexto:** onde o TS e o PowerPoint diferem, mediu-se o PowerPoint 365 e o produto (viewer, editor, PDF, servidor)
segue o PowerPoint: cores do sistema, linha de base da 1ª linha, fontes de reserva por escrita, datas por idioma (15
locais), slides ocultos fora do PDF, retângulos de link, gráficos. O TS fica só em `ts_strict()` (testes). Concordância
com o PowerPoint em 736 páginas: 0,9616 → 0,9734 (amostras 0,9996); Rust × TS caiu de 0,9910 para 0,9798, de propósito.
**Opções:** a) aprovar; b) voltar ao TS em [regra].
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

### P10 — Fonte latina desconhecida: Calibri, como o PowerPoint?
**Contexto:** quando o slide pede uma fonte latina que não existe, o PowerPoint desenha em Calibri. O produto segue a regra
comum do repositório (`shared/fonts`: a família, senão a substituta métrica, senão Liberation Sans). A Calibri não pode
ser distribuída; a substituta aberta de mesma métrica é a Carlito.
**Opções:** a) manter a regra do repositório; b) seguir o PowerPoint: fonte latina desconhecida → Calibri se instalada,
senão Carlito.
**Recomendação do registro:** (a). **Ambíguo:** `uo-pdf.md` chama isso de "the maintainer's rule", o HANDOFF lista como
"a confirmar". **Já no código:** (a).
**Resposta:**

### P11 — Nova dependência `zune-jpeg`
**Contexto:** `zune-jpeg =0.5.15` (+ `zune-core`, licença MIT/Apache-2.0/Zlib) decodifica JPEG sob efeitos de cor no
PDF. Escolhida em vez de `jpeg-decoder`, que abre threads para toda imagem acima de 128 × 128 px. Diferença máxima de 4
níveis vs. libjpeg-turbo; contra o PowerPoint ±2. Avisos de licença regenerados. O registro de 18/11 diz que só a
biblioteca nativa a inclui (nenhum wasm) — não reconferido depois do `uo-slides-export.wasm`, que também gera PDF.
**Opções:** a) aprovar; b) `jpeg-decoder`; c) decodificador próprio.
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

## Sheet

### S1 — SH4: recálculo completo na velocidade do Excel
**Contexto:** depois das etapas 5/5b o cálculo empata ou vence o Excel em 1 thread em quase tudo (calc-heavy 0,51×, texto
0,67–0,89×, somas 0,89×, voláteis 0,99×). Ficam dois casos de "recalcular tudo": cadeia de 100 mil fórmulas 8,2 ms vs.
3,95 ms do Excel (2,07×) e 1 milhão de fórmulas compartilhadas 78 ms vs. 35,6 ms (2,20×) — ainda 0,06–0,13× do TS. O
perfil está plano: falta outro desenho (cadeia de cálculo pré-computada mantendo a ordem, valor guardado junto da
fórmula, leitura por bloco de coluna).
**Opções:** a) fazer o redesenho antes da 0.10; b) fazer depois da 0.10; c) aceitar e não fazer.
**Recomendação do registro:** "proposto para uma passada posterior" = (b). **Já no código:** nada.
**Resposta:**

### S2 — Orçamentos internos de rolagem (giant-200k)
**Contexto:** na planilha de teste de 200 mil linhas, depois da etapa 5b: emissão de um quadro 0,558 ms (teto 1 ms, ok),
5,4 KB alocados por quadro (ok), mas a mensagem por quadro tem 50.978 B, **3,7 % acima** do teto de 48 KiB. Resolver
exige mudar o codec (tabela de avanços por fonte). O Excel não permite comparar (≈ 12–15 ms por quadro com redesenho).
**Opções:** a) aceitar os 3,7 %; b) fazer a mudança do codec; c) subir o teto.
**Recomendação do registro:** aceitar até onde o Excel permite dizer; "é sua decisão se os orçamentos internos ficam".
**Já no código:** (a).
**Resposta:**

### S3 — Escolhas do início do Sheet (T2, R1, C1)
**Contexto:** aplicadas em 24/11 com a opção recomendada: T2 fonte instalada pelo nome desenhada pelo navegador (regra do
Sheet TS); R1 regex das funções pelo crate `regress` (semântica ECMAScript, tradução do TS 1:1) com teto de passos;
C1 o shell passa ao Rust separadores, ordem de data, AM/PM, moeda e ordenação vindos do `Intl` do navegador (qualquer
idioma, inclusive espanhol); servidor e .NET usam as tabelas medidas pt-BR/en-US (o .NET, a `CultureInfo` do host);
nomes de função só pt-BR/en-US.
**Opções:** a) aprovar; b) mudar [qual].
**Recomendação do registro:** (a). **Já no código:** (a).
**Resposta:**

## Já decidido (só referência, não responder)

- **Só o motor Rust (2026-11-25):** sai o atributo `engine`, saem os motores TS e o C# antigo de `dotnet/` (os ids NuGet
  vão para as fachadas de `core/dotnet`); `@universal-office/converter` fica, sobre Rust; sem WebAssembly = erro claro
  (wasm2js só como pacote opcional futuro); a 1ª 0.10 lê PDF com `pdfjs-dist`/PdfPig; APIs públicas podem quebrar
  (CHANGELOG + notas de migração); `UniversalOffice.Core` depreciado; a referência de paridade é o TS/C# congelado fora
  do repositório.
- Sheet: SH1, SH2, SH7, SH8 respondidos com o Excel (24/11); SH3, SH5, SH6 decididos e construídos; meta de velocidade
  = Excel em 1 thread (etapa 5).
- Slides: critério Safari do M4 aceito para esta versão com 6 pendências (18/11).
- Write: gate-O3 e a regra "o Word manda sobre o TS".

## Já resolvidas ou obsoletas (não perguntar de novo)

- **CSP estrita no Safari 15** ("usar o TS ou o wasm2js"): resolvido pelo só-Rust — WebAssembly obrigatório; Safari 15
  com CSP estrita precisa de `'unsafe-eval'` (Safari 16+ aceita `'wasm-unsafe-eval'`).
- **G26** (detectar trap do wasm2js), job/pacote wasm2js no CI, falha do `write_wasm2js.test.mjs`: não há wasm2js na 0.10.
- **G22** (`OptF64`): feito em 10/11.
- **G12** (a fachada .NET larga APIs da 0.9) e o **G27 do D3** (NuGet híbrido ou esperar o PDF Rust): cobertos pela
  decisão de 25/11; falta só listar as quebras no CHANGELOG.
- **SW-3, SW-5, SW-7, SW-14** (`.doc` pelo conversor TS, lacunas do viewer Rust, padrão `ts` até o portão): resolvidos
  por W1/W2 e pelo fim do atributo `engine`.
- **Os 5 caminhos do editor do Slides ainda no modelo TS:** removidos (P1/P2, 25/11).
- **Critério "≤ 0,5× o TS" do Sheet (SH4):** substituído pela meta Excel em 1 thread.
- **Toolchain Rust 1.100** (fixar 1.99 ou corrigir): corrigido no código na onda 7.
- **Modos Web/Rascunho/Estrutura do editor:** seguem o Word medido desde a onda 7c (o que resta, como o PageDown, é
  trabalho, não decisão).

## Para saber (pendências de trabalho, não decisões)

- Write: a política de formatação (`formatting-policy`) não é aplicada pelo motor ao conteúdo colado nem limita o recuo
  de lista (9 testes pulados) — o clickCompliance depende disso.
- Passos 3–6 do plano só-Rust (apagar os pacotes TS, conversor npm sobre Rust, .NET com os ids, infraestrutura — ondas
  C2/D) ainda não foram feitos; o passo 2 (só Rust nos três produtos) foi concluído em 26/11.
- `parity_d2b_f8_session` falha desde antes da onda A (84 diferenças `cbw`); arredondamento de tint/shade de tema sem
  regra do Word encontrada.
