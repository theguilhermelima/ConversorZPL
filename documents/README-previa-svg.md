# Prévia SVG de ZPL no navegador

Este guia descreve a prévia local, desde a entrada do ZPL até o SVG com marca d'água. A prévia serve para visualizar etiquetas; o PDF oficial continua sendo gerado no servidor, com autenticação e reserva de cota.

## Fluxo atual

```text
Editor ou arquivo local
  -> debounce de 300 ms
  -> parser ZPL compartilhado executado no navegador
  -> gráficos Z64 descompactados e preparados com Canvas
  -> SVG com marca d'água incorporada
  -> URL Blob local exibida pela interface
```

O ZPL da prévia não é enviado para uma rota de conversão. A geração ocorre no browser, não exige login e não consome cota.

## Etapas da conversão

1. `app/home/index.tsx` observa as alterações e, após 300 ms, chama `generateLocalPreview` em `app/home/conversorSVG.ts`.
2. `app/home/leitorZpl.ts` interpreta o subconjunto de ZPL aceito pelo projeto. O parser é compartilhado com o processamento server-side do PDF.
3. Gráficos Z64 são descompactados no navegador com `DecompressionStream`. O encoder baseado em Canvas transforma seus bits em PNG embutido no SVG.
4. `services/svgRenderer.ts` serializa cada etiqueta em SVG de 400 × 600 unidades. Texto e atributos variáveis são escapados antes de entrar no markup.
5. O serializador acrescenta cinco marcas SVG — quatro menores e uma maior no centro — com o texto `PRÉVIA · GERE PDF LIMPO`.
6. A interface cria URLs Blob locais para exibir as imagens e as revoga quando a prévia é substituída ou o componente é desmontado.

Não há um limite fixo de páginas nem limite de resposta HTTP para a prévia. A quantidade que pode ser exibida depende do tamanho do ZPL, dos gráficos e dos recursos disponíveis no navegador. Os limites de bytes configurados no servidor aplicam-se à solicitação de geração do PDF, não à prévia local.

## Marca d'água e segurança

A marca faz parte do SVG, não é uma camada HTML sobreposta. Assim, ao copiar o SVG gerado, a marca também está presente.

Como o parser e o serializador da prévia são enviados ao navegador, um usuário com conhecimento técnico pode inspecionar ou modificar o código e remover a marca. Ela é uma sinalização visual e não uma proteção contra cópia ou alteração. A autorização e a cota do PDF oficial não dependem da prévia nem de dados enviados pelo cliente: o servidor reinterpreta o ZPL e aplica as regras antes de entregar o arquivo limpo.

## Prévia e PDF são fluxos distintos

| Prévia | PDF oficial |
| --- | --- |
| Interpretada e gerada no navegador | Gerado no servidor |
| SVG com marca d'água | PDF limpo |
| Sem login e sem consumo de cota | Sessão validada e cota reservada |
| Sem envio do ZPL para uma rota de prévia | ZPL enviado a `POST /api/print-jobs` |

O PDF continua usando `services/pdfGenerator.ts`, que importa o serializador compartilhado e gera o SVG sem marca d'água antes da rasterização. Os limites `MAX_ZPL_REQUEST_BYTES` e `MAX_GENERATED_PDF_BYTES` permanecem relacionados à geração server-side do PDF.

## Problemas e decisões

- **Prévia server-side excedia o tamanho da resposta:** a rota criada para a prévia retornava `413` quando o SVG serializado ultrapassava o teto de resposta. A prévia voltou ao navegador, removendo essa transferência e o limite exclusivo de resposta.
- **Conversão intermediária para PNG:** rasterizar a prévia impedia o fluxo SVG solicitado e criava limites artificiais para lotes. A prévia atual permanece vetorial em SVG; gráficos ZPL são convertidos em PNG apenas como recursos internos do SVG.
- **Parser marcado `server-only`:** essa marca impedia o uso compartilhado no browser. Ela foi removida do parser; dependências Node e rasterização do PDF continuam isoladas em módulos server-only.
- **Marca removível:** incorporar o watermark ao SVG garante que ele esteja presente no resultado normal da conversão, mas não impede edição deliberada pelo usuário. A autorização do PDF permanece no servidor.

## Validações recomendadas

- Conferir texto, retângulos, barcode e QR Code na prévia.
- Testar gráfico Z64 no navegador compatível com `DecompressionStream`.
- Testar muitos rótulos e gráficos grandes sem assumir um limite fixo de páginas; observar memória e responsividade do navegador.
- Confirmar que editar ou importar ZPL não faz uma chamada de conversão ao servidor.
- Gerar PDF somente com conta de teste e confirmar que continua limpo e sujeito à cota server-side.
