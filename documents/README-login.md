# Login e contas

Este guia descreve o login atual via Supabase Auth, a criação do perfil associado ao usuário, as permissões e os cuidados para adicionar ou manter recursos de conta.

## Componentes e serviços

| Arquivo | Função |
| --- | --- |
| `services/auth.ts` | Chamadas ao Supabase Auth, consulta de perfil/planos e assinatura de sessão |
| `utils/database.ts` | Cliente Supabase do navegador |
| `app/auth/index.tsx` | Botão de login, menu da conta e assinatura de mudanças de autenticação |
| `app/auth/components/LoginModal.tsx` | Formulário de login por e-mail e senha |
| `app/auth/components/RegisterModal.tsx` | Formulário de cadastro |
| `app/auth/components/RecoveryModal.tsx` | Solicitação de e-mail para recuperar senha |
| `app/auth/reset-password/` | Validação do link de recuperação e definição de nova senha |
| `app/api/_lib/printApi.ts` | Validação de bearer token nos endpoints privados |

## Fluxo de cadastro

1. O formulário lê nome, e-mail e senha.
2. `registerWithEmail` remove espaços externos do nome e do e-mail.
3. A função chama `supabase.auth.signUp` e envia `username` em `options.data`.
4. No banco, o trigger `on_auth_user_created`/`handle_new_user` deve criar `profiles.uid` com o ID da conta Auth, copiar `username` dos metadados e selecionar o plano Free.
5. Se o Supabase exigir confirmação de e-mail, o usuário precisa confirmar antes de entrar.

O relacionamento esperado é:

```text
auth.users.id 1 ─── 1 profiles.uid
profiles.current_plan ─── plans.current_plan
```

O código do formulário não deve inserir o perfil manualmente em paralelo ao trigger, pois isso causaria duplicidade. Se o cadastro criar um usuário sem perfil, verifique o trigger, a função SQL e as permissões do owner da função no Supabase.

## Fluxo de login e sessão

1. O modal chama `signInWithEmail`, que usa `signInWithPassword`.
2. `subscribeToAuthChanges` acompanha `INITIAL_SESSION`, login, logout e eventos de recuperação.
3. `LoginButton` exibe a conta e chama o callback de usuário para que a Home atualize a cota.
4. O perfil é consultado por `uid`; o plano é resolvido por `profiles.current_plan`.
5. Endpoints privados recebem o access token no cabeçalho `Authorization: Bearer ...`.
6. O servidor valida o token com `client.auth.getUser(accessToken)` antes de consultar ou alterar dados.

O nome e o identificador exibidos na tela não dão permissão por si só. Cada rota deve identificar o usuário por uma sessão validada no servidor; nunca aceite `userId` do corpo da requisição para escolher quem consultar.

## Recuperação de senha

1. O formulário chama `resetPasswordForEmail`.
2. O redirect configurado é `/auth/reset-password` na origem atual.
3. A URL completa (local e produção) deve estar permitida em **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**.
4. A página espera pelo evento `PASSWORD_RECOVERY` da sessão.
5. O usuário informa e confirma a nova senha; `updatePassword` chama `auth.updateUser`.

Não libere redefinição apenas porque alguém abriu a rota. O link de recuperação e a sessão emitida pelo Supabase são a prova de autorização.

## Configuração do Supabase

- Defina `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` no ambiente local e no deploy.
- A chave anon/public pode ser usada no navegador quando as políticas RLS estão corretamente configuradas.
- Nunca exponha `service_role` em código cliente, commits, logs ou variáveis `NEXT_PUBLIC_*`.
- Habilite confirmação de e-mail conforme a política desejada.
- Configure URLs de site e redirects para desenvolvimento e produção.
- O schema base precisa ter `plans`, `profiles`, o vínculo com `auth.users` e o trigger de perfil.

## Dados de plano na conta

`getAccountMenuProfile` lê o username e o plano atual para o menu. `getAvailablePlans` lista os planos e informa qual está associado ao perfil. A tela permite consultar os planos; atualmente o botão para assinar/trocar está desabilitado. Nenhuma dessas consultas equivale a uma cobrança ou a um processo seguro de pagamento.

Quando o Mercado Pago for integrado:

- o browser não deve poder escrever `profiles.current_plan`;
- a troca de plano deve ocorrer em serviço server-side após confirmação verificada;
- o endpoint de cota deve continuar consultando o plano do banco;
- consulte [Integrando pagamentos](./README-integrando-pagamentos.md) para o fluxo sugerido.

## Testes manuais de conta

1. Cadastre uma conta de teste e confirme se o usuário aparece em **Authentication → Users**.
2. Confirme se existe uma linha em `profiles` cujo `uid` é o mesmo `auth.users.id`.
3. Confirme se `username` foi salvo e `current_plan` aponta para o plano inicial.
4. Saia e entre novamente; confirme nome, plano e consulta de cota.
5. Solicite recuperação usando o e-mail de teste e complete a redefinição pelo link.
6. Teste token ausente/expirado em endpoint privado: deve responder `401`, sem revelar dados.
7. Tente consultar perfil de outro usuário: RLS deve impedir a leitura.

## Erros comuns

| Sintoma | Verificação |
| --- | --- |
| Cadastro existe, perfil não | Trigger, função `handle_new_user`, metadado `username` e permissões SQL |
| Redirect recusado | URL exata cadastrada no Supabase, protocolo, domínio e caminho |
| Login funciona, cota falha | Sessão/token, migrations de impressão, `profiles.current_plan` e RPC |
| Perfil ou plano não carrega | Políticas SELECT de `profiles` e `plans`, relacionamento e resposta de erro |
| Link de recuperação expirado | Solicitar um novo; confirmar configuração de URL e validade do token |

> **Limite atual:** não há OAuth social nem cobrança integrada no serviço de autenticação.
