# Documentação do ConversorZPL

Guias de arquitetura, manutenção e operação do projeto:

- [Login e contas](./README-login.md): cadastro, autenticação, perfil Supabase e recuperação de senha.
- [Validações e cotas](./README-validacoes.md): validação server-side, contador diário, banco, RLS e diagnóstico.
- [Alertas temporários](./README-alertas.md): banners de sucesso/erro, fechamento automático e mensagem do limite `413`.
- [Integrando pagamentos](./README-integrando-pagamentos.md): roteiro para adicionar Mercado Pago e vincular uma assinatura ao plano correto.
- [Prévia SVG local](./README-previa-svg.md): fluxo da conversão no navegador, marca d'água, limitações e situação atual.
- [Conversor, impressão e PDF](./README-conversor.md): parser ZPL, prévia, exportação, impressão, bloqueios e falhas.
- [Testes do projeto](./README-testes.md): comandos disponíveis, testes manuais e lacunas de automação.

## Leia primeiro

1. Leia [Login e contas](./README-login.md) para entender como a identidade autenticada chega ao sistema.
2. Leia [Validações e cotas](./README-validacoes.md) antes de alterar limites ou liberar ações pagas.
3. Consulte [Alertas temporários](./README-alertas.md) ao alterar notificações da interface ou mensagens de erro.
4. Use [Integrando pagamentos](./README-integrando-pagamentos.md) para planejar a cobrança recorrente. O Mercado Pago ainda não está integrado no código.
5. Consulte [Prévia SVG local](./README-previa-svg.md) para entender o caminho da prévia e suas limitações.
6. Consulte [Conversor, impressão e PDF](./README-conversor.md) para alterar interpretação ZPL ou saída física/digital.
7. Use [Testes do projeto](./README-testes.md) para validar mudanças antes de publicar.

## Visão geral da arquitetura

O navegador interpreta o ZPL e gera localmente SVGs de prévia com marca d'água incorporada, sem limite fixo de etiquetas ou requisição de conversão ao servidor. O PDF limpo e as operações que consomem cota continuam sendo validados no servidor. O Supabase mantém usuários, perfis, planos, contador de uso e histórico.

| Diretório | Responsabilidade |
| --- | --- |
| `app/home/` | Editor, conversão, prévia, impressão e exportação |
| `app/alerts/` | Banners temporários reutilizáveis para mensagens de saída |
| `app/auth/` | Interface de autenticação, planos e histórico |
| `app/api/` | Endpoints server-side para cota, impressão e histórico |
| `services/` | Integração do cliente com Supabase e gerador de PDF |
| `utils/database.ts` | Cliente Supabase com chave pública |
| `supabase/migrations/` | Migrations de banco relacionadas à impressão |
| `documents/` | Documentação técnica separada por tema |

## Ambiente e verificações

Configure `.env.local` com `NEXT_PB_SUPABASE_URL` e `NEXT_PB_SUPABASE_ANON_KEY`. Esses valores são incluídos no bundle do navegador pela configuração do Next.js; use somente a chave pública `anon`. Não coloque `service_role`, Access Token Mercado Pago, chave de webhook ou outro segredo em variável disponibilizada ao cliente.

Comandos de desenvolvimento e validação:

```bash
npm install
npm run dev
npx tsc --noEmit
npm run lint
npm run build
```

Consulte os guias acima para os pré-requisitos do banco, a ordem das migrations e os cenários de teste.
