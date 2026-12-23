# Alertas temporários

Este guia descreve os avisos que aparecem como banners no canto da tela e como o bloqueio de tamanho da requisição chega até eles.

## Comportamento

O componente reutilizável `AlertBanner` fica em `app/alerts/AlertBanner.tsx`; os estilos estão em `app/alerts/AlertBanner.css`.

- O banner aparece fixo no canto inferior direito.
- Fecha sozinho após cinco segundos ou imediatamente pelo botão **X**.
- Erros usam `role="alert"`; confirmações usam `role="status"` para leitores de tela.
- O estilo se adapta a telas estreitas e ao tema escuro, respeita a preferência por movimento reduzido e não aparece na impressão.
- A duração está em `ALERT_AUTO_DISMISS_MS`. A posição, cores e animação estão na folha de estilos do componente.

O temporizador é limpo quando o componente fecha ou quando a mensagem muda. A tela mantém estável o callback de fechamento para as atualizações do editor não reiniciarem a contagem.

## Mensagens integradas

`app/home/index.tsx` exibe no banner as mensagens de resultado das ações **Imprimir** e **Gerar PDF**: confirmações de saída e erros de autorização ou processamento.

Erros de importação de arquivo, avisos do parser e o estado de sincronização da cota continuam sendo mostrados junto às respectivas áreas da interface; eles não usam esse banner.

## Alerta de limite de tamanho (`413`)

A seleção e a leitura do arquivo `.zpl` ou `.txt` acontecem localmente no navegador. Portanto, importar o arquivo não chama o endpoint nem mostra o alerta de tamanho.

Ao solicitar impressão ou PDF:

1. `services/converter.ts` envia o ZPL para `POST /api/print-jobs`.
2. `app/api/print-jobs/route.ts` verifica o tamanho do corpo JSON completo, usando `MAX_ZPL_REQUEST_BYTES` (padrão de 4.000.000 bytes).
3. Se o corpo exceder o limite, o endpoint retorna `413` antes de interpretar o ZPL, gerar o PDF ou reservar a cota no Supabase.
4. Se o PDF gerado exceder `MAX_GENERATED_PDF_BYTES` (padrão de 4.000.000 bytes), retorna `413` sem reservar a cota.
5. O cliente transforma a resposta `413` em uma mensagem clara e a tela exibe essa mensagem como banner.

A Vercel também pode recusar uma requisição antes de ela chegar à rota. O tratamento do status `413` no cliente cobre tanto essa resposta da plataforma quanto a resposta emitida pela aplicação. Nenhum desses casos deve reservar impressões.

Para ajustar o texto mostrado em qualquer `413`, edite o tratamento em `services/converter.ts`. Para alterar o limite, configure `MAX_ZPL_REQUEST_BYTES` no ambiente do servidor; isso não altera o contador ou os planos do Supabase.

## Manutenção e testes

- Mantenha `onClose` estável ao integrar o componente a outra tela, para que renderizações frequentes não reiniciem o temporizador.
- Não dependa do banner como mecanismo de segurança: o limite e a autorização precisam continuar sendo validados no servidor.
- Para testar o fechamento, provoque uma mensagem, feche pelo **X** e repita aguardando cinco segundos.
- Para testar o limite, autentique-se, configure temporariamente um limite baixo e tente imprimir/gerar PDF com um corpo maior. Confirme o `413`, o banner e que `print_usage` não aumentou.

Mais cenários estão em [Testes do projeto](./README-testes.md); os detalhes da validação e da cota estão em [Validações e cotas](./README-validacoes.md).
