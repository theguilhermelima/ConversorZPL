# ConversorZPL

Aplicação web para editar código ZPL, visualizar etiquetas em uma prévia SVG com marca d'água e imprimir ou exportar etiquetas em PDF. A prévia SVG é interpretada e gerada no navegador; o PDF limpo, a autorização de cota e o histórico são processados no servidor com o Supabase.

## Funcionalidades

- Edição de ZPL e importação de arquivos `.zpl` ou `.txt`.
- Prévia SVG atualizada automaticamente durante a edição, gerada localmente com marca d'água incorporada; sem limite fixo de etiquetas.
- Geração de PDF no servidor em Grayscale (padrão) ou Bitonal, com densidade selecionável de 6, 8, 12 ou 24 dpmm; o padrão é 8 dpmm (203 dpi), e o plano Free permite até 8 dpmm.
- Impressão ou download do PDF salvo; essas ações podem ser repetidas sem consumir a cota novamente.
- Cadastro, login, recuperação e redefinição de senha pelo Supabase Auth.
- Consulta do plano e da cota diária no Supabase.
- Histórico de saídas para planos que oferecem esse recurso; os dados são removidos após cinco dias.
- Alertas temporários de sucesso e erro nas ações de impressão e PDF, incluindo bloqueios `413` por tamanho.

## Executar localmente

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Configure as variáveis de ambiente no arquivo `.env.local`:

   ```env
   NEXT_PB_SUPABASE_URL=https://SEU_PROJETO.supabase.co
   NEXT_PB_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA_ANON
   MAX_ZPL_REQUEST_BYTES=4000000
   MAX_GENERATED_PDF_BYTES=4000000
   ```

   `MAX_ZPL_REQUEST_BYTES` e `MAX_GENERATED_PDF_BYTES` são opcionais, configurados somente no servidor e têm padrão de 4.000.000 bytes. Eles se aplicam à geração de PDF, não à prévia local. Mantenha o limite do PDF abaixo do teto de resposta da hospedagem. `NEXT_PB_*` é explicitamente disponibilizado no bundle do navegador; use somente a chave pública `anon`, nunca `service_role`.

3. Configure no Supabase Auth as URLs locais e de produção permitidas para redirecionamento, incluindo `/auth/reset-password`.

4. Inicie o ambiente de desenvolvimento:

   ```bash
   npm run dev
   ```

## Cota de impressão

O número mostrado na interface é apenas um resumo vindo do Supabase. Ao gerar um novo PDF, o servidor interpreta o ZPL, rasteriza e monta o arquivo, e a função `reserve_print_job` valida e reserva atomicamente a quantidade de páginas antes de entregá-lo. Imprimir ou baixar novamente o PDF guardado no IndexedDB não chama essa função; gerar outro PDF faz uma nova reserva.

O último PDF fica salvo por conta neste navegador até que outro seja gerado. O IndexedDB é armazenamento local do navegador: não sincroniza entre dispositivos e pode ser limpo pelo usuário ou pelo próprio navegador.

As migrations específicas de impressão estão em [`supabase/migrations`](./supabase/migrations/). A documentação técnica está separada por assunto:

- [Login e contas](./documents/README-login.md)
- [Validações e cotas](./documents/README-validacoes.md)
- [Alertas temporários](./documents/README-alertas.md)
- [Integrando pagamentos (Mercado Pago)](./documents/README-integrando-pagamentos.md)
- [Prévia SVG local](./documents/README-previa-svg.md)
- [Conversor, impressão e PDF](./documents/README-conversor.md)
- [Testes do projeto](./documents/README-testes.md)
- [Índice da documentação](./documents/README.md)

## Estrutura principal

| Caminho | Responsabilidade |
| --- | --- |
| `app/home/` | Editor ZPL, prévia SVG, impressão e interface de cota |
| `app/alerts/` | Banners de sucesso e erro com fechamento automático |
| `services/generatedPdfStore.ts` | Persistência do último PDF por usuário no IndexedDB |
| `app/auth/` | Interface de autenticação, planos e histórico |
| `app/api/` | APIs autenticadas para impressão, cota e histórico |
| `services/` | Integração do cliente com Supabase e geração de PDF |
| `utils/database.ts` | Cliente Supabase do navegador |
| `supabase/migrations/` | Alterações versionadas do banco relacionadas à impressão |
| `documents/` | Guias de login, validações, pagamentos, conversor e testes |

## Verificações rápidas

```bash
npx tsc --noEmit
npm run lint
npm run build
```

O roteiro completo de testes manuais e automatizados disponíveis está em [`documents/README-testes.md`](./documents/README-testes.md). O funcionamento detalhado das áreas está nos demais guias de [`documents/`](./documents/).
