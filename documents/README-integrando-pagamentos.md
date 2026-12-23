# Integrando pagamentos

Este guia propõe como adicionar Mercado Pago ao ConversorZPL e usar confirmações verificadas para vincular uma assinatura ao plano interno correto. **A integração ainda não está implementada**: não existe SDK, Access Token Mercado Pago, endpoint de checkout, webhook, registro de assinaturas nem atualização de plano pelo pagamento.

O objetivo não é liberar recursos com base no retorno do navegador. O status do plano deve ser decidido no servidor, após notificação autenticada e confirmação do estado atual pela API Mercado Pago.

## 1. Decida o produto Mercado Pago

Para cobrança recorrente de um plano mensal, comece pela solução **Assinaturas** do Mercado Pago (API de assinaturas/preapproval). Checkout Pro oferece checkout hospedado e funciona bem para cobranças avulsas; não assuma que um pagamento avulso renova automaticamente a assinatura.

Antes de implementar, defina:

- quais planos internos serão pagos;
- preço, moeda, frequência de cobrança e regras de teste;
- se criará planos de assinatura no Mercado Pago ou assinaturas sem plano associado;
- como cancelamento, atraso, reembolso, disputa e inadimplência alteram acesso;
- política de troca de plano e prorrateio;
- país/moeda/credenciais usados em cada ambiente.

Use o plano interno do Supabase como configuração comercial do produto. O browser pode solicitar um `planId` interno, mas servidor deve buscar o nome, valor, moeda e frequência permitidos; não aceite valor/preço ou limite de impressão enviados pelo cliente.

## 2. Configure a conta e credenciais

1. Crie ou selecione uma conta de vendedor e uma aplicação em [Suas integrações do Mercado Pago](https://www.mercadopago.com.br/developers/panel/app).
2. Use credenciais de teste para desenvolvimento e credenciais produtivas somente após validar o fluxo.
3. Guarde Access Token e segredo de assinatura de webhook em variáveis server-side do provedor de deploy.
4. Nunca use prefixos `NEXT_PUBLIC_` nessas credenciais, nem as envie ao React, logs, resposta da API ou repositório.
5. Configure URLs públicas HTTPS para sucesso/pendente/falha e para receber Webhooks. Em desenvolvimento local, exponha o ambiente por uma ferramenta de túnel confiável e não reutilize essa URL em produção.
6. Configure a URL de retorno do Supabase Auth separadamente; ela não é a URL de webhook de pagamentos.

Exemplo de nomes de ambiente — os nomes são uma sugestão para futura implementação:

```env
MERCADOPAGO_ACCESS_TOKEN=
MERCADOPAGO_WEBHOOK_SECRET=
APP_BASE_URL=https://seu-dominio.example
```

Não adicione valores reais neste arquivo/documento. Coloque-os no painel de secrets do hosting.

## 3. Modelo de dados recomendado

O schema existente possui `plans`, `profiles` e `payments_history`. `profiles.current_plan` representa o plano aplicado. A tabela existente de pagamentos pode ser usada para registrar cobranças, mas não modela necessariamente o ciclo de vida completo de uma assinatura recorrente. Revise seu DDL real antes de migrar.

Para assinaturas, mantenha um registro próprio (por exemplo, `subscriptions`) com pelo menos:

| Campo conceitual | Uso |
| --- | --- |
| `id` | UUID interno |
| `profile_id` | FK ao perfil Supabase |
| `plan_id` | FK ao plano interno autorizado |
| `provider` | `mercadopago` |
| `provider_preapproval_id` | ID de assinatura retornado pelo Mercado Pago, único |
| `provider_plan_id` | ID do plano recorrente do Mercado Pago, se usado |
| `status` | Estado normalizado no domínio do app |
| `current_period_start/end` | Vigência de acesso, quando aplicável |
| `cancel_at_period_end` | Política de cancelamento |
| `created_at`, `updated_at` | Auditoria |

Na tabela de pagamentos, guarde `provider_payment_id` com restrição única por provedor, valor em centavos (ou numeric com moeda), status bruto/normalizado e referência à assinatura. Não use e-mail como chave de vínculo entre Mercado Pago e usuário Supabase; o usuário interno é identificado por UUID.

Uma tabela de eventos recebidos (`payment_webhook_events`) com identificador idempotente, tipo, estado de processamento e timestamp é recomendada para auditar retries e evitar processar o mesmo evento várias vezes.

**Antes de aplicar qualquer SQL**, inspecione a estrutura existente de `payments_history`: o DDL inicial do projeto contém `provider` e `provider_payment_id`, com índice único parcial; evite criar coluna ou índice redundante.

## 4. Fluxo seguro para começar uma assinatura

1. Usuário autenticado escolhe um `plan_id` interno.
2. Frontend chama um endpoint novo, por exemplo `POST /api/billing/checkout`, enviando somente o identificador do plano.
3. Endpoint valida bearer token com `auth.getUser`, busca o perfil e o plano atual no Supabase e valida que o plano pode ser contratado.
4. Endpoint carrega preço, moeda, frequência e ID do plano do Mercado Pago da configuração server-side/banco; ignora qualquer preço recebido do browser.
5. Endpoint cria a assinatura via API do Mercado Pago, usando Access Token somente no servidor. Associa uma referência externa não forjável ao usuário/assinatura local, e metadados mínimos para localizar a assinatura e o plano interno.
6. Persistir o registro local em estado pendente e o identificador da assinatura do provedor.
7. Retornar ao browser somente a URL de checkout aprovada para redirecionamento.
8. Página de sucesso/retorno exibe resultado informativo; ela **não** atualiza `profiles.current_plan`.

Também proteja duplicidade de pedidos de checkout: um clique repetido não deve criar várias assinaturas ativas sem intenção. Decida se reaproveita uma assinatura pendente ou se cancela a anterior.

## 5. Webhook: confirmação e ativação

Configure eventos relevantes no painel Mercado Pago. Para assinaturas, a documentação do Mercado Pago lista notificações `subscription_preapproval` (vínculo/alteração de assinatura) e `subscription_authorized_payment` (cobranças da assinatura); também pode haver notificações de `payment`, conforme o fluxo. Habilite apenas os tópicos relevantes e confirme o comportamento para o produto específico escolhido.

Crie uma rota pública server-side, por exemplo `POST /api/webhooks/mercadopago`. Ela deve:

1. Ler os headers e query params necessários à validação da assinatura, sem confiar no payload como prova.
2. Validar `x-signature` com o segredo configurado, usando o algoritmo/formato oficial para o evento (incluindo `x-request-id` e `data.id`, quando exigidos). Rejeitar assinatura inválida.
3. Interpretar a notificação como aviso de que um recurso mudou, não como estado final confiável.
4. Usar o ID do recurso para consultar o recurso atual pela API oficial, com o Access Token privado.
5. Validar conta/ambiente, referência externa, usuário local, assinatura, plano esperado, moeda, frequência e valor conforme o produto contratado.
6. Aplicar transação idempotente: registrar evento/ID do pagamento com chave única; duplicata não pode duplicar cobranças ou renovações.
7. Atualizar o estado local da assinatura e, somente se a regra comercial estiver satisfeita, atualizar `profiles.current_plan` no Supabase.
8. Responder `200` ou `201` após receber e persistir/processar o evento. Se falhar temporariamente antes de persistir, retornar erro não-2xx para permitir retry; monitore retries e eventos pendentes.

Não faça operação lenta ou indisponível na rota sem estratégia de fila/retry. O Mercado Pago espera confirmação do recebimento e pode reenviar a notificação. Se a atualização do banco for assíncrona, primeiro persista a notificação com segurança e responda com sucesso; um worker deve concluir o processamento e permitir retry operacional.

### Regras de estado a definir

Mapeie explicitamente estados do provedor para estados internos; não trate qualquer estado não reconhecido como aprovado.

- **Ativo:** assinatura reconhecida como autorizada/ativa e condição de pagamento vigente confirmada de acordo com o produto.
- **Pendente:** checkout criado, aguardando autorização ou pagamento.
- **Atrasado/inadimplente:** cobrança recorrente falhou; aplicar período de tolerância definido pelo negócio.
- **Cancelado:** encerrar no final do ciclo ou imediatamente, conforme regra publicada.
- **Suspenso/pausado:** suspender benefícios se o estado do provedor e a regra de negócio pedirem.
- **Reembolsado/chargeback:** atualizar cobrança e decidir, de forma explícita, se a assinatura é suspensa.

Para cobrança recorrente, não conceda um novo período só porque recebeu `subscription_preapproval`. Verifique o status da assinatura e o pagamento autorizado correspondente; associe cada ciclo à cobrança única do provedor para que retries não prorrogem o acesso duas vezes.

## 6. Quem pode alterar o plano

`profiles.current_plan` controla limites usados por `reserve_print_job`. Portanto, conceder o plano é uma operação de segurança.

Implementação futura recomendada:

- atualização feita apenas em código server-side após webhook verificado e consulta à API;
- cliente administrativo do Supabase com segredo `service_role` mantido exclusivamente no servidor, ou uma função SQL cuidadosamente protegida que valide o estado local já verificado;
- nenhuma política RLS de escrita que permita ao próprio usuário escolher `current_plan`;
- alteração de plano, assinatura e cobrança numa transação com trilha de auditoria;
- função de reserva continua consultando o plano no banco em cada operação.

Nunca use `success=true`, query string, redirect de sucesso, valor local ou metadata do browser como autorização de plano.

## 7. Cancelamento, alteração de plano e fim de ciclo

Implemente endpoints server-side autenticados para cancelar/alterar assinatura. Eles devem confirmar que a assinatura pertence ao usuário da sessão e consultar o ID de provedor associado ao registro interno; não aceite um ID arbitrário de assinatura enviado pelo cliente.

Defina e documente:

- cancelamento imediato ou ao final do período pago;
- troca de plano: imediata, próxima renovação ou proporcional;
- tratamento de upgrade/downgrade;
- cobrança recusada e período de tolerância;
- estorno, disputa/chargeback e reativação;
- o que acontece com o histórico se o plano perde o benefício.

A cada mudança, mantenha `subscriptions.status`, cobranças e `profiles.current_plan` coerentes. Planeje um processo de reconciliação periódico que consulte assinaturas recentes no provedor e compare com o banco, pois webhooks podem sofrer atrasos e indisponibilidades.

## 8. Testes antes de produção

1. Use conta, aplicação e credenciais de teste do Mercado Pago.
2. Teste criação de assinatura e retorno com pagamento aprovado, pendente e recusado.
3. Simule Webhooks pelo painel; valide assinatura e comportamento de retry.
4. Envie webhook duplicado e fora de ordem: resultado final deve permanecer correto e sem duplicar cobrança/período.
5. Tente assinar enviando preço/limite adulterado pelo navegador; o servidor deve usar a tabela de planos.
6. Tente usar token inválido e referência externa de outra conta.
7. Teste cancelamento, reembolso, chargeback, cobrança recorrente recusada e recuperação.
8. Confirme que somente confirmação verificada altera `profiles.current_plan`.
9. Após ativar o plano, chame `GET /api/print-usage` e confirme limite/histórico atualizados.
10. Faça reserva de impressão e confirme que o servidor aplica o limite daquele plano.
11. Revise logs para assegurar que tokens, segredo de webhook, dados de cartão e payloads sensíveis não são expostos.

Só depois migre credenciais, webhook e URLs de retorno para produção. Credenciais de teste e produção são distintas.

## 9. Sequência de implementação no projeto

1. Decidir mensalidade, planos, regras de acesso e comportamento de inadimplência.
2. Revisar o schema real e criar migrations para assinatura, mapeamento de planos e idempotência de notificações.
3. Criar uma camada de serviço server-only do Mercado Pago e validar variáveis secretas na inicialização.
4. Criar endpoint autenticado de início de checkout; o browser só recebe a URL de redirecionamento.
5. Criar endpoint de webhook público com validação criptográfica, consulta do recurso e processamento idempotente.
6. Criar regras transacionais de ativação/cancelamento que atualizem o plano interno.
7. Implementar a interface real de assinatura e estado da assinatura; o botão atual está intencionalmente desabilitado.
8. Implementar cancelamento e tratamento de eventos de cobrança.
9. Testar com sandbox, observabilidade e reconciliação.
10. Publicar credenciais e configurar Webhook de produção somente após aprovação do fluxo.

## 10. Documentação oficial

Consulte a documentação oficial antes de implementar: payloads, endpoints, estados e validação de assinatura podem mudar e variam conforme o produto.

- [Visão geral de Assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/overview)
- [Assinaturas com plano associado](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-configuration/subscription-associated-plan)
- [Credenciais de teste e produção](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/credentials)
- [Notificações Webhooks](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/webhooks)
- [Visão geral do Checkout Pro](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/overview)
