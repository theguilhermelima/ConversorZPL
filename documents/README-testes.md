# Testes do projeto

Este guia descreve como verificar o ConversorZPL e quais cenários precisam ser exercitados antes de publicar alterações.

## Situação atual da suíte

No momento, o repositório não contém arquivos `*.test.*`/`*.spec.*`, diretórios de testes dedicados ou script `test` no `package.json`. Portanto, **não há uma suíte automatizada de testes unitários, integração ou ponta a ponta configurada**.

O projeto oferece verificações de qualidade que não substituem testes funcionais:

- ESLint encontra problemas de estilo e regras estáticas.
- TypeScript verifica tipos.
- Build confirma que o Next.js consegue compilar e gerar as rotas.
- O fluxo de ponta a ponta com Supabase e impressora precisa ser testado manualmente.

Não execute `npm test` esperando encontrar uma suíte configurada.

## Preparação segura

1. Instale dependências com `npm install`.
2. Use um projeto Supabase de desenvolvimento/teste, separado da produção.
3. Configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` no `.env.local`.
4. Aplique no banco de teste as migrations que ainda não foram aplicadas, em ordem cronológica.
5. Configure a URL de recuperação de senha do ambiente de teste em Supabase Auth.
6. Crie uma conta de teste com acesso ao e-mail usado.
7. Para testes de limite, use um plano e um perfil de teste. Não altere a cota de um usuário real ou a tabela de produção.
8. Use uma impressora térmica e papel de teste apenas quando validar saída física; imprimir ou exportar uma saída autorizada consome cota.

Nunca copie secrets ou dados pessoais do ambiente de produção para testes/documentação.

## Verificações automatizadas disponíveis

### TypeScript

```bash
npx tsc --noEmit
```

Resultado esperado: comando termina com código zero e sem erros de tipo.

### ESLint

Para verificar o código ativo:

```bash
npm run lint -- app services utils
```

O script `lint` executa ESLint; os caminhos acima limitam a execução às áreas de aplicação e serviços. O lint do repositório inteiro também pode alcançar arquivos de demonstração/arquivo fora do caminho ativo; avalie esses resultados separadamente antes de atribuí-los a uma mudança do produto.

### Build de produção

```bash
npm run build
```

Resultado esperado: compilação bem-sucedida e rotas esperadas listadas sem erro. Build não testa chamadas reais ao Supabase, regras RLS, RPCs nem funcionamento de hardware.

### Sequência sugerida

```bash
npx tsc --noEmit
npm run lint -- app services utils
npm run build
```

## Testes manuais de autenticação

Consulte [Login e contas](./README-login.md) para detalhes de implementação.

| Cenário | Passos | Resultado esperado |
| --- | --- | --- |
| Cadastro | Criar usuário com nome, e-mail válido e senha | Supabase Auth cria o usuário; trigger cria `profiles` vinculado ao mesmo UUID |
| Confirmação de e-mail | Cadastrar com confirmação habilitada | Interface informa para verificar o e-mail; login só funciona após confirmação, conforme configuração |
| Login | Entrar com credenciais válidas | Menu da conta mostra usuário e começa a consultar plano/cota |
| Senha incorreta | Entrar com senha incorreta | Erro visível; nenhuma sessão é considerada autenticada |
| Logout | Encerrar a sessão | Menu fecha, estado de conta/cota é limpo e endpoints privados deixam de aceitar o token |
| Recuperação | Pedir link para e-mail de teste e abri-lo | Redirect permitido; a página detecta `PASSWORD_RECOVERY` e permite salvar nova senha |
| Link inválido/expirado | Abrir link expirado ou sem sessão de recuperação | Mensagem de erro e solicitação para iniciar nova recuperação |
| RLS | Tentar ler perfil de outro usuário no cliente | Operação não deve retornar dados de terceiros |

Verifique ainda que o `profiles.uid` corresponde ao `auth.users.id`, e que o perfil tem `current_plan` válido.

## Testes manuais de conversão, PDF e impressão

Consulte [Conversor, impressão e PDF](./README-conversor.md) para as limitações do parser e o fluxo de saída.

### Conversão ZPL

1. Cole um ZPL válido com `^XA`, `^PW`, `^LL`, conteúdo e `^XZ`.
2. Confirme que a prévia aparece como SVG com marca d'água incorporada e que a conversão ocorre no navegador, sem `POST /api/zpl-preview`.
3. Edite o código e confirme que a prévia local é atualizada depois do debounce, sem enviar o ZPL ao servidor.
4. Importe arquivos `.zpl` e `.txt` válidos.
5. Teste extensão não suportada e arquivo vazio; confirme também que arquivo grande pode ser carregado no editor, mas uma solicitação de saída acima do teto do servidor retorna `413`.
6. Teste conteúdo inválido, sem início de etiqueta ou sem elementos; confirme aviso ou ausência de página.
7. Teste etiquetas simples e recursos suportados: texto, retângulo, Code 128, QR Code e gráfico Z64.
8. Inclua recurso ainda não suportado, como `^GF`, e confirme que o sistema avisa em vez de afirmar conversão completa.
9. Teste 500 etiquetas e um lote maior, confirmando que não há limite fixo de páginas nem limite de resposta HTTP na prévia. A capacidade depende dos recursos do navegador; a cota não deve ser alterada.
10. Use Ctrl+P e confirme que a imagem impressa mantém a marca d'água; gere um PDF autorizado e confirme que o PDF oficial está limpo.

### PDF

1. Com uma etiqueta válida e sessão autenticada, clique **Gerar PDF**; confirme que a requisição retorna um PDF gerado no servidor e que o modal oferece **Imprimir PDF** e **Baixar PDF**.
2. Baixe o arquivo e abra suas propriedades; confirme página 100 × 150 mm, conteúdo completo e dimensões raster correspondentes à densidade selecionada (6 dpmm: 600 × 900; 8: 800 × 1200; 12: 1200 × 1800; 24: 2400 × 3600 px).
3. Teste documento com mais de uma etiqueta; deve haver uma página por etiqueta.
4. Confira o nome no formato `ConversorZPL_Etiquetas_(AAAA-MM-DD_HH-mm-ss).pdf`.
5. Teste um documento com páginas repetidas; confirme que todas as páginas permanecem no PDF e que a saída abre corretamente.
6. Confirme que a seleção inicia em 8 dpmm e Grayscale; teste as quatro densidades e confirme que o PDF mantém páginas físicas de 100 × 150 mm.
7. Teste Bitonal; confirme que o PDF usa imagem DeviceGray de 1 bit por pixel, com luminância abaixo de 128 em preto e luminância a partir de 128 em branco. Confirme que Grayscale usa 8 bits por pixel.
8. Em conta Free, tente enviar 12 e 24 dpmm diretamente à rota; confirme `403` e nenhuma reserva de cota. Confirme que 6 e 8 dpmm continuam disponíveis.
9. Em conta de plano pago, confirme que 12 e 24 dpmm são aceitos.
10. Em desenvolvimento, configure `MAX_GENERATED_PDF_BYTES` abaixo do tamanho do PDF de teste; confirme alerta `413`, ausência de débito na cota e preservação do último PDF.
11. Feche o modal sem escolher uma ação, clique **Rever último gerado** e confirme que ele reabre sem gerar outro arquivo.
12. Recarregue a página, entre com a mesma conta e confirme que o último PDF ainda pode ser revisto no mesmo navegador.
13. Gere um PDF diferente; confirme que ele substitui o anterior no IndexedDB. Se a nova geração for negada, o anterior deve continuar disponível.
14. Com sessão autenticada, alterne para outra aba e volte; a renovação da sessão não deve deixar os botões em carregamento nem apagar o PDF disponível.

### Impressão física

1. Configure driver e impressora para etiqueta de 100 × 150 mm.
2. Gere ou reveja um PDF salvo e escolha **Imprimir PDF** no modal.
3. No diálogo, confira escala, orientação e margens; evite “ajustar à página” se isso alterar o tamanho esperado.
4. Compare a impressão com o PDF e com a prévia.
5. Cancele o diálogo, reabra o modal e imprima novamente; a segunda tentativa não deve incrementar `print_usage`.
6. Bloqueie pop-ups e confirme que a interface informa o problema e ainda permite baixar o PDF.

## Testes de validação e cota

Consulte [Validações e cotas](./README-validacoes.md) para RLS, SQL e detalhes de concorrência.

1. Consulte `/api/print-usage` autenticado e compare plano, limite, uso e saldo com o banco.
2. Gere um PDF de uma página e confirme incremento de uma unidade em `print_usage`.
3. Com várias etiquetas, confirme que a geração incrementa pelo número de etiquetas, não por clique.
4. Use **Baixar PDF**, **Imprimir PDF** e **Rever último gerado** repetidamente; confirme que essas ações não alteram `print_usage`.
5. Gere um PDF novo (inclusive com o mesmo ZPL) e confirme nova reserva pelo número de páginas.
6. Sem saldo suficiente para um arquivo de várias etiquetas, confirme `429`, nenhuma autorização parcial e nenhuma substituição do último PDF salvo.
7. Faça uma nova geração sem sessão e com token inválido/expirado; deve retornar `401` e não alterar o contador.
8. Altere `quantity` da conta de teste para zero no SQL Editor, atualize a interface ou gere novo PDF e confirme que o saldo retornado pelo servidor reflete o banco.
9. Altere o contador no banco para valor próximo ao limite e confirme bloqueio no valor real, sem depender do snapshot visual.
10. Envie duas gerações simultâneas perto do limite; o total reservado não deve superar `plans.print_limit`.
11. Teste perfil sem plano, função ausente e erro de banco; erro de infraestrutura não pode liberar saída.
12. Teste requisição maior que `MAX_ZPL_REQUEST_BYTES` e confirme `413`, sem executar a contagem ou reservar cota. Repita com limite configurado por variável de ambiente e com o padrão.

Nunca teste manipulação de cota em produção sem autorização e sem confirmar cuidadosamente o UUID e a data de São Paulo.

## Alertas temporários

Consulte [Alertas temporários](./README-alertas.md) para o fluxo e os pontos de manutenção.

1. Solicite uma saída sem sessão ou provoque um erro; confirme que a mensagem aparece no canto inferior direito.
2. Feche o banner pelo **X** e confirme que ele desaparece imediatamente.
3. Provoque uma nova mensagem e aguarde cinco segundos; confirme o fechamento automático.
4. Com sessão autenticada, envie uma saída acima de `MAX_ZPL_REQUEST_BYTES`; confirme `413`, mensagem de limite no banner e ausência de incremento em `print_usage`.

## Testes de histórico

1. Em plano com histórico habilitado, autorize saída e confirme registro `pending` com quantidade, tipo e nome corretos.
2. Confirme que o ZPL foi armazenado somente para plano que permite histórico.
3. Após iniciar saída, confirme atualização para `completed`.
4. Liste histórico e confira que somente dados do usuário atual são retornados.
5. Reabra uma etiqueta recente; confirme que sua próxima saída consome cota novamente.
6. Tente usar ID inválido ou pertencente a outro usuário; não deve revelar ou permitir operar sobre o registro.
7. Em plano sem histórico, confirme bloqueio da tela e ausência de conteúdo ZPL persistido.
8. Não aguarde cinco dias em teste manual para validar a rotina de limpeza; teste essa regra em ambiente separado com dados controlados.

## Testes das migrations

- Aplique migrations em projeto/local de desenvolvimento, na ordem cronológica descrita em [Validações e cotas](./README-validacoes.md).
- Confira sucesso de cada migration antes de seguir para a próxima.
- Verifique depois da migração que há índice único `(profile_id, usage_date)` e que `quantity = 0` é permitido.
- Confirme que funções `reserve_print_job` e `get_print_usage` existem e têm permissões previstas.
- Confira que RLS permanece habilitado e que leitura/gravação direta de `print_usage` não foi liberada ao cliente.
- Faça um teste de reserva real com uma conta de teste.
- Não edite nem reaplique manualmente migrations já aplicadas em produção. Crie migration nova para alterações subsequentes.

## Critérios para uma mudança estar pronta

- Fluxo afetado foi exercitado com casos de sucesso e falha.
- Cota e plano foram validados no Supabase, não apenas no estado visual do navegador.
- Não há fallback que autorize saída quando API, autenticação ou banco falham.
- `npx tsc --noEmit` passa.
- `npm run lint -- app services utils` passa ou qualquer erro preexistente foi identificado e isolado.
- `npm run build` passa.
- Documentação temática correspondente foi atualizada se limites, fluxo ou comportamento mudaram.

## Próximos passos para automatizar testes

Ainda não há runner configurado. Ao introduzir testes automatizados, implemente primeiro casos isolados para:

1. Parser ZPL com uma e múltiplas etiquetas e recursos suportados.
2. `validateZplFile` com extensões, arquivo vazio e tamanho máximo.
3. Contagem server-side do mesmo ZPL usado no cliente.
4. Validação de payload/respostas e mapeamento de erros da API.
5. Regras SQL da reserva em um Supabase local/de teste, incluindo concorrência e cota insuficiente.
6. Fluxos de usuário com browser e serviço Supabase de teste, mantendo a impressora física fora do caminho de CI.

Não crie testes que dependam de credenciais reais ou enviem cobranças reais.
