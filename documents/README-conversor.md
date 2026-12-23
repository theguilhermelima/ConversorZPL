# Conversor, impressão e PDF

Guia do caminho que transforma ZPL em prévia e depois em uma saída física ou PDF, com seus bloqueios, autorizações, limites e falhas esperadas.

## 1. Arquivos envolvidos

| Arquivo | Papel |
| --- | --- |
| `app/home/index.tsx` | Estado do editor, prévia SVG, botões e sequência de saída |
| `app/home/PdfActionsModal.tsx` | Modal para imprimir ou baixar o PDF local |
| `app/home/leitorZpl.ts` | Parser compartilhado usado pela prévia local e pela contagem server-side |
| `app/home/conversorSVG.ts` | Interpreta o ZPL no navegador, prepara gráficos com Canvas e gera as páginas SVG da prévia |
| `app/home/ZplFileUpload.tsx` | Carrega um arquivo local no editor |
| `app/home/utils/validateZplFile.ts` | Validação local de extensão e arquivo vazio |
| `app/home/style.css` | Layout e regras `@media print` |
| `services/svgRenderer.ts` | Serializador SVG compartilhado pela prévia e pelo gerador server-side de PDF |
| `services/pdfGenerator.ts` | Gera o PDF limpo no servidor |
| `services/converter.ts` | Comunicação com as rotas autenticadas de cota, PDF e histórico |
| `services/generatedPdfStore.ts` | Leitura e gravação do último PDF por usuário no IndexedDB |
| `app/api/_lib/zplPageCounter.ts` | Interpretação server-side do ZPL e preparação dos gráficos |
| `app/api/_lib/readJsonBody.ts` | Leitura e limite do corpo JSON das rotas ZPL |
| `app/api/print-jobs/route.ts` | Autentica, gera o PDF no servidor e reserva cota |

## 2. Da entrada à prévia

O usuário pode colar/escrever ZPL ou importar arquivo `.zpl`/`.txt`. O upload é local: `file.text()` carrega o conteúdo no browser e não envia o arquivo ao Supabase nessa etapa.

A prévia é processada localmente no navegador e não envia o ZPL ao servidor. `MAX_ZPL_REQUEST_BYTES` limita o corpo JSON enviado à rota de geração de PDF (4.000.000 bytes por padrão); pode ser ajustado por ambiente, sem prefixo `NEXT_PUBLIC_`. Na Vercel, mantenha esse valor abaixo do teto de requisição da plataforma. O limite vale para o JSON completo, não apenas para os bytes do arquivo.

O tamanho máximo do PDF gerado é de 4.000.000 bytes por padrão. `MAX_GENERATED_PDF_BYTES` pode ajustar esse limite no servidor; mantenha-o abaixo do limite de resposta da hospedagem. Se o PDF ultrapassar o teto, a rota responde `413` antes da reserva da cota.

Cada alteração é convertida no navegador após debounce de 300 ms:

1. `app/home/leitorZpl.ts` interpreta o ZPL e prepara textos, retângulos, códigos de barras, QR Codes e gráficos.
2. Gráficos Z64 são descompactados no navegador e convertidos em PNG usando Canvas.
3. `services/svgRenderer.ts` serializa cada etiqueta em SVG de 400 × 600 unidades e incorpora cinco marcas d'água ao markup.
4. A interface exibe os SVGs via URLs Blob locais e atualiza o status e os avisos da conversão.

Essa prévia aparece ao vivo, sem login, sem consumo de cota e sem requisição de conversão ao servidor. Não há limite fixo de etiquetas ou limite de resposta HTTP para a prévia; a quantidade processável depende dos recursos do navegador. O SVG e seu código podem ser inspecionados ou copiados, e a marca d'água incorporada é uma sinalização visual, não uma proteção contra alteração pelo usuário. **Gerar PDF** continua sendo a saída limpa oficial: o servidor reinterpreta o ZPL, valida a sessão e reserva a cota antes de devolver o PDF.

O parser é um subconjunto de ZPL. `^PW` e `^LL` definem dimensões explícitas quando presentes; sem eles, limites dos objetos desenhados ajudam a estimar a área. Gráficos Z64 são descompactados com limites para evitar alocação excessiva. Elementos desconhecidos ou formatos ainda sem suporte podem não ser exibidos como na impressora original.

## 3. Conversão para PDF

O cliente envia o ZPL para `POST /api/print-jobs`; o servidor volta a interpretá-lo e gera o PDF sem usar a prévia ou um arquivo enviado pelo navegador. Para cada etiqueta:

1. Converte os elementos do parser em SVG e rasteriza com `@resvg/resvg-js`.
2. Cria a imagem conforme a densidade escolhida, mantendo a página física em 100 × 150 mm:
   - 6 dpmm: 600 × 900 px (152 dpi)
   - 8 dpmm: 800 × 1200 px (203 dpi, padrão)
   - 12 dpmm: 1200 × 1800 px (300 dpi)
   - 24 dpmm: 2400 × 3600 px (600 dpi)
3. Mantém a proporção da etiqueta e centraliza seu conteúdo dentro de margem de segurança de 2 mm.
4. Preenche a página em branco e aplica a qualidade selecionada:
   - Grayscale (padrão): imagem de 8 bits por pixel.
   - Bitonal: imagem de 1 bit por pixel; luminância abaixo de 128 vira preto e os demais pixels viram branco.
5. Comprime a imagem com `deflate` no servidor.
6. Gera os objetos de imagem, páginas, conteúdo, tabela xref e trailer PDF.
7. Reutiliza a rasterização de SVGs repetidos e deduplica imagens raster idênticas, reduzindo processamento e tamanho do arquivo.

Grayscale é a qualidade padrão. O padrão de densidade é 8 dpmm. Os controles de 12 e 24 dpmm são liberados para planos pagos; o servidor consulta o plano atual no Supabase e rejeita esses valores para o plano Free antes da rasterização e da reserva da cota. A validação não confia no valor de plano enviado pelo navegador.

O endpoint roda no runtime Node.js e cede tempo ao event loop periodicamente durante a rasterização. Se as imagens comprimidas já ultrapassarem `MAX_GENERATED_PDF_BYTES`, a geração é interrompida sem processar o restante; o tamanho completo do PDF também é conferido antes de montar o buffer final. Em ambos os casos de excesso, a rota responde `413` antes de reservar a cota. Dimensões inválidas, gráficos não preparados ou falhas do rasterizador interrompem a geração; o servidor não entrega um PDF alternativo ou não validado.

### Nome do arquivo

O nome é criado no servidor e enviado com o PDF:

```text
ConversorZPL_Etiquetas_(AAAA-MM-DD_HH-mm-ss).pdf
```

O timestamp segue UTC. O histórico mantém o nome de origem limpo com extensão `.txt`.

## 4. Caminho de imprimir ou gerar PDF

Somente a ação **Gerar PDF** reserva cota. O PDF gerado fica no IndexedDB do navegador; o modal e a ação **Rever último gerado** reutilizam o arquivo salvo, sem nova chamada de reserva.

1. Bloqueia cliques duplicados e espera a prévia terminar; exige uma sessão.
2. Envia o ZPL a `POST /api/print-jobs` com `outputType: 'pdf'`.
3. O servidor autentica e conta as etiquetas com o parser compartilhado; a quantidade do navegador é ignorada.
4. Consulta o saldo para evitar rasterização desnecessária quando a cota já é insuficiente.
5. Gera o PDF no servidor; em seguida, `reserve_print_job` valida novamente o saldo e reserva todas as páginas atomicamente.
6. Só depois da reserva bem-sucedida, devolve o PDF e os metadados para o cliente.
7. O cliente grava o Blob, nome, quantidade e perfil no IndexedDB, substituindo o último PDF daquela conta.
8. Abre o modal com as opções **Imprimir PDF** e **Baixar PDF** e atualiza o resumo visual da cota.
9. Se houver histórico, tenta marcar a geração autorizada como concluída.
10. **Rever último gerado** carrega o registro local da conta e reabre o modal, sem reprocessar ZPL nem chamar a API.
11. Imprimir abre o próprio PDF salvo em uma nova aba e solicita o diálogo de impressão; baixar cria um download do mesmo Blob.

O snapshot React e a consulta de saldo preliminar não autorizam saídas. A RPC de reserva continua sendo autoritativa para cada nova geração; o PDF só é devolvido depois de uma reserva integral bem-sucedida. As ações sobre um PDF já gerado não são novas gerações e não fazem outra reserva.

Ctrl+P exibe as imagens com a marca d'água incorporada. O cliente não recebe o SVG limpo nem os elementos vetoriais para redesenhá-lo, mas ainda pode capturar a imagem ou tentar remover a marca por edição. Use o PDF autorizado para obter uma saída limpa.

## 5. Bloqueios e respostas

| Situação | Comportamento |
| --- | --- |
| Conversão em andamento | Botões desabilitados e handler recusa ação |
| Já existe geração ativa | Clique repetido é ignorado |
| Nenhuma etiqueta válida | Mostra erro local; não reserva cota |
| Sem sessão/token válido | Endpoint retorna `401`; não libera saída |
| ZPL vazio, grande ou request inválido | Endpoint retorna `400` |
| ZPL não produz página | Contagem falha; endpoint retorna `422` |
| PDF maior que `MAX_GENERATED_PDF_BYTES` | `413`; PDF não é entregue e nenhuma cota é reservada |
| Perfil sem plano válido/RPC com erro | A rota retorna erro explícito, sem autorização local |
| Migrations/RPC ausentes | `503` pede instalação das migrations |
| Cota insuficiente | `429`; nenhuma página parcial é liberada |
| Banco retorna quantidade parcial/inesperada | `503`; o PDF não é liberado |
| Falha no gerador PDF | Erro apresentado; a reserva ainda não ocorreu e não há débito |
| Falha no IndexedDB depois da reserva | Cota já foi debitada; o PDF permanece apenas em memória até a página ser fechada, e um alerta explica a falha |
| Pop-up bloqueado ao imprimir | Mostra alerta; reabra o último PDF e permita pop-ups ou escolha baixar |

O endpoint responde `413` quando o corpo inteiro da requisição ultrapassa o limite configurado. O bloqueio acontece antes do parsing JSON, da conversão no servidor e da reserva da cota. A Vercel pode impor um teto próprio antes de a requisição chegar à aplicação; a resposta aparece como banner de erro, conforme [Alertas temporários](./README-alertas.md).

## 6. Quando a cota é consumida

A cota é reservada uma vez para cada PDF novo, depois de gerá-lo no servidor e antes de entregá-lo ao navegador. Assim:

- falha na geração server-side antes da reserva não consome cota;
- fechar o modal, fechar o navegador ou cancelar o diálogo de impressão depois da geração não estorna a cota;
- imprimir ou baixar o mesmo PDF novamente, inclusive por **Rever último gerado**, não consome cota adicional;
- gerar um novo PDF consome a cota correspondente novamente, mesmo que o ZPL seja igual;
- se o armazenamento local falhar após a reserva, a cota continua debitada e o PDF só pode ser usado enquanto permanecer na memória da página;
- a reserva é por páginas/etiquetas, e não por cliques;
- a cota registra a geração autorizada do PDF; não é uma confirmação física de impressão.

O registro é associado ao perfil autenticado e armazenado localmente neste navegador. Não sincroniza para outro aparelho ou navegador. Limpar os dados do site pode apagar o PDF; isso não estorna a cota nem cria uma cópia no Supabase.

## 7. Impressão física

No modal, **Imprimir PDF** abre o arquivo PDF salvo em uma nova aba e solicita o diálogo de impressão do navegador. A impressão é feita sobre o mesmo PDF que pode ser baixado; não cria uma saída nova nem reserva outra cota.

O tamanho real ainda pode depender do visualizador, driver e opções do diálogo:

- escolha papel/etiqueta 100 × 150 mm no driver;
- desative “ajustar à página” se o driver estiver escalando;
- confirme orientação, margem e escala 100%;
- teste com uma etiqueta conhecida antes de imprimir lote grande.

Se o navegador bloquear a nova aba, permita pop-ups para o site e tente novamente ou escolha **Baixar PDF**.

## 8. Histórico associado à saída

`reserve_print_job` cria registro `pending` quando a etiqueta é nova. Se o plano habilita histórico, o ZPL é armazenado; caso contrário, são mantidos apenas os metadados necessários ao registro, sem conteúdo ZPL.

Ao revisar uma etiqueta existente:

- a rota recebe `sourceHistoryId`;
- a função SQL valida usuário proprietário, ZPL disponível e prazo de cinco dias;
- uma nova saída consome cota outra vez;
- não cria cópia nova de histórico no fluxo atual de revisão.

Depois que a geração do PDF é autorizada, o frontend tenta marcar o registro como `completed`. Esse estado indica que o PDF foi gerado, não que ele foi impresso fisicamente. Se a atualização falhar, mostra erro; a reserva já realizada continua valendo.

## 9. Mensagens e diagnóstico

### Preview diverge da impressão

O parser apenas cobre parte de ZPL. Procure comandos sem suporte e avisos (`^GF`, gráficos ausentes, caracteres fora do conjunto de Code 128 ou campos malformados). Compare um arquivo pequeno, com `^PW` e `^LL` definidos, com a impressora original.

### PDF cortado ou escala errada

Verifique largura/altura resultantes do parser, se a imagem de prévia e a etiqueta correspondem, margem interna de 2 mm e se dimensões físicas PDF permanecem 100 × 150 mm. Não aumente somente canvas ou resolução sem ajustar o `MediaBox`, escala e documentação.

### PDF não gera, imprime ou baixa

Consulte a mensagem da interface. Diferencie falha de sessão, conversão, migration ausente, saldo insuficiente, IndexedDB indisponível e pop-up bloqueado. **Rever último gerado** usa somente a cópia local e não faz uma nova reserva.

### Contagem diferente da esperada

Confira quantos `^XA`/`^XZ` e blocos de etiqueta o parser compartilhado interpretou. A prévia local e o PDF usam o mesmo parser; só o endpoint autenticado do PDF reserva cota.

## 10. Manutenção segura

- Ao alterar gramática ZPL, mantenha retorno do parser e contagem do servidor coerentes.
- Valide dimensões e limite de descompactação antes de rasterizar os elementos no servidor.
- Não confie no número de páginas declarado pelo browser.
- Não mostre ações de imprimir/baixar antes que a geração tenha sido autorizada.
- Não chame `reserve_print_job` ao reabrir, imprimir ou baixar um PDF que já está salvo.
- Associe o arquivo local à conta autenticada para não exibir o PDF de outra conta no mesmo navegador.
- Não crie fallback que libere saída quando Supabase estiver indisponível.
- Se alterar quantidade, tamanho de etiqueta, resolução ou política de cancelamento, atualize também [`README-validacoes.md`](./README-validacoes.md) e teste a mudança.
