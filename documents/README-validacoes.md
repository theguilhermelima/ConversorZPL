# Validações, cotas e banco de dados

Este guia explica o que o servidor verifica antes de autorizar impressão/PDF e como o contador diário do Supabase deve ser mantido.

## Fonte de verdade

`print_usage` no Supabase é a fonte de verdade. O snapshot guardado no React existe só para exibição e nunca autoriza uma geração. O servidor consulta o saldo antes de rasterizar e chama `reserve_print_job` depois da geração; essa segunda RPC reserva atomicamente todas as páginas e é a autorização final. Imprimir ou baixar novamente um PDF já salvo no IndexedDB não faz outra reserva.

Isso permite que uma alteração manual no banco passe a valer na próxima operação, mesmo que a tela ainda esteja exibindo um resumo anterior. O cliente atualiza o texto do saldo no login/recarregamento e após tentativas de saída; não há sincronização realtime configurada.

## Validações do endpoint de saída

`POST /api/print-jobs` faz estas verificações:

1. Exige bearer token e valida o usuário com Supabase Auth.
2. Faz parsing do corpo JSON e exige objeto.
3. Valida nome, ZPL não vazio, tipo `print`/`pdf` e UUID de origem quando existe.
4. Lê o corpo JSON por fluxo e recusa requisições acima de `MAX_ZPL_REQUEST_BYTES` (padrão: 4.000.000 bytes), antes de interpretar o JSON.
5. Interpreta o ZPL no servidor com o mesmo parser usado na prévia.
6. Exige pelo menos uma etiqueta válida e conta as etiquetas no servidor.
7. Para PDF, consulta o saldo e não rasteriza se já for insuficiente.
8. Gera o PDF no runtime Node.js; uma falha de rasterização não reserva cota.
9. Chama `reserve_print_job` com usuário derivado do token, nome sanitizado, conteúdo e quantidade calculada.
10. Exige reserva total; resposta parcial ou incompatível é erro e não libera o arquivo.
11. Emite `429` se o saldo mudou e não comporta o arquivo completo.
12. Para PDF, retorna os bytes somente depois da reserva; para o tipo legado `print`, retorna os metadados JSON.

O valor da quantidade fornecido pelo cliente não é usado para cobrar. A função SQL também valida os argumentos e consulta o plano.

## Lógica da reserva no banco

A versão diária de `reserve_print_job`:

1. Obtém `auth.uid()` e recusa sessão ausente.
2. Bloqueia a linha do perfil com `FOR UPDATE`, serializando as reservas da mesma conta.
3. Busca `current_plan` em `profiles`, depois limite e política do plano em `plans`.
4. Calcula `usage_date` na zona `America/Sao_Paulo`.
5. Lê o valor de `print_usage.quantity` do perfil e data; se não há linha, o uso começa em zero.
6. Calcula `max(print_limit - used_quantity, 0)`.
7. Se não há saldo suficiente para todo o ZPL, retorna quantidade autorizada zero sem adicionar uso.
8. Se há saldo, grava/incrementa a linha com `INSERT ... ON CONFLICT (profile_id, usage_date) DO UPDATE`.
9. Registra histórico pendente. O conteúdo ZPL só é salvo se `print_history_status` estiver habilitado.
10. Retorna o restante e eventual ID do histórico.

As operações da reserva e de histórico acontecem dentro da transação da função PostgreSQL. Se um erro SQL não tratado ocorrer, a transação não deve deixar somente parte da reserva gravada.

### Fórmula e unidade

```text
saldo_disponivel = max(limite_diario - uso_diario, 0)
uso_novo = uso_diario + numero_de_etiquetas_do_ZPL
```

Gerar um PDF com cinco etiquetas consome cinco unidades; a cota é por etiqueta e por geração. A interface atual envia `outputType: 'pdf'`. O tipo histórico `print` ainda é aceito pelo banco/API para compatibilidade, mas não há mais um botão que faça uma reserva direta de impressão.

### Tabela `print_usage`

| Campo | Papel |
| --- | --- |
| `profile_id` | Perfil/usuário ao qual o uso pertence |
| `usage_date` | Data no fuso de São Paulo |
| `quantity` | Total de páginas reservadas nesse dia; zero é permitido para reset |
| `output_type` | Tipo da última operação gravada (`print` ou `pdf`) |
| `created_at` | Data/hora da última atualização da linha |

O índice único `(profile_id, usage_date)` garante uma linha por usuário por dia. As migrations convertem os eventos antigos em contador diário. Registros antigos de uso são removidos pelo processo de limpeza após cinco dias; o contador do dia atual permanece até expirar.

## Snapshot de leitura

`GET /api/print-usage` autentica a requisição e chama `get_print_usage`. A RPC calcula a data de São Paulo, busca `profiles.current_plan`, lê o limite e o uso atual e retorna:

- nome do plano;
- limite diário;
- quantidade usada;
- quantidade restante (nunca menor que zero);
- data do contador;
- acesso ao histórico.

A rota desabilita cache HTTP para não exibir respostas antigas. O bloqueio de saída, ainda assim, é feito exclusivamente pela RPC de reserva.

## Reset manual de uma conta

No Supabase SQL Editor, troque pelo `uid` da conta:

```sql
UPDATE public.print_usage
SET quantity = 0
WHERE profile_id = 'UUID_DO_USUARIO'::uuid
  AND usage_date = (NOW() AT TIME ZONE 'America/Sao_Paulo')::date;
```

Confira:

```sql
SELECT profile_id, usage_date, quantity, output_type
FROM public.print_usage
WHERE profile_id = 'UUID_DO_USUARIO'::uuid
ORDER BY usage_date DESC;
```

Se o `UPDATE` afetar zero linhas, não existe contador para a data de hoje e o saldo já é zero usado. No Supabase, confirme o UUID no Auth/Profiles para não zerar a conta errada.

## RLS e privilégios

- `print_usage` deve manter RLS habilitado.
- Acesso direto da role `anon` e `authenticated` à tabela deve continuar revogado.
- `reserve_print_job` e `get_print_usage` usam `SECURITY DEFINER`, `SET search_path = ''` e verificam `auth.uid()`.
- Execução de RPC deve ser revogada de `PUBLIC` e `anon`, concedida apenas a `authenticated`.
- Rotas Next.js usam chave pública e JWT do próprio usuário; não exigem service role para o caminho atual.
- Não crie endpoint que aceite `profile_id` ou `userId` do browser como autoridade.

## Histórico e estados

Ao autorizar uma geração com histórico habilitado, o banco cria estado `pending`. Depois que o cliente recebe e persiste o PDF, chama `PATCH /api/print-jobs/:id` e `complete_print_job` muda o estado para `completed`.

`completed` significa que o PDF foi gerado no servidor e o cliente atualizou o registro; não prova que a pessoa baixou o arquivo ou que a impressora imprimiu fisicamente. A cota é debitada nessa geração. Imprimir/baixar novamente o mesmo PDF não reserva unidades novas. Uma falha posterior no IndexedDB ou no navegador não estorna automaticamente a cota.

Os registros são do próprio perfil, e endpoints de história validam o dono, o plano e a janela de cinco dias. O `pg_cron` limpa dados expirados.

## Sequência das migrations

Aplicar em ordem crescente:

1. `20261127231500_print_quota_history.sql`: histórico e tabela inicial de uso, funções de reserva/conclusão e limpeza.
2. `20261127232500_strict_print_quota.sql`: validação de saldo completo e serialização das reservas.
3. `20261128001000_daily_print_usage_counter.sql`: migração dos eventos existentes para um contador diário por perfil/data; habilita zero e instala reserva diária.
4. `20261128002000_get_print_usage_snapshot.sql`: instala RPC de leitura consumida pelo endpoint de cota.

Não exclua migrations já aplicadas. Se o banco já está em produção, toda mudança de lógica deve ser uma migration nova, aplicada depois das existentes.

## Teste de integração de cota

Use uma conta e um ZPL com número conhecido de etiquetas:

1. Consulte `get_print_usage` ou `print_usage` antes da operação.
2. Solicite saída contendo, por exemplo, duas etiquetas.
3. Confirme que `quantity` aumentou em dois e que o endpoint retornou o saldo correspondente.
4. No SQL Editor, zere o contador da data atual.
5. Faça reload ou nova operação e confirme saldo atualizado/autoridade do banco.
6. Defina temporariamente `plans.print_limit` menor que a quantidade do ZPL e confirme resposta `429`, sem reserva parcial.
7. Faça duas requisições simultâneas perto do limite; o total não deve exceder o limite.
8. Teste sem token, token expirado, perfil sem plano e estrutura/RPC ausente.

Não faça teste de limite usando somente o texto exibido no React: inspecione a resposta do endpoint e a tabela no Supabase.

## Diagnóstico

| Erro/sintoma | Causa provável e ação |
| --- | --- |
| `401` | Token ausente/expirado; refaça login |
| `413` | Corpo JSON acima de `MAX_ZPL_REQUEST_BYTES` ou PDF acima de `MAX_GENERATED_PDF_BYTES`; nenhuma cota é reservada e a interface mostra um banner |
| `422` | Parser não encontrou etiqueta ZPL válida ou falha na interpretação |
| `429` | Saldo não atende a quantidade total do ZPL |
| `503` dizendo migration ausente | Aplique as migrations na ordem e confira nomes/parâmetros das RPCs |
| Snapshot sem plano | Perfil sem `current_plan` ou plano removido/inválido |
| Quantidade diferente da prévia | O subconjunto do parser ou comandos usados diferem; verifique warnings e parser compartilhado |
| Table Editor parece vazio | Atualize a tabela e confira filtro de usuário e `usage_date` no fuso de São Paulo |

O comando `Ctrl+P` do navegador não passa por `POST /api/print-jobs`. A aplicação controla a geração do PDF; o botão de impressão do modal abre o PDF salvo e não reserva novamente.
