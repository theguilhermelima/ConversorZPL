import {
  authenticateRequest,
  isRecord,
} from '../_lib/printApi'

export async function GET(request: Request) {
  const authentication = await authenticateRequest(request)
  if ('response' in authentication) return authentication.response

  // A RPC retorna somente o resumo do usuário autenticado e evita expor leitura direta da tabela.
  const { data, error } = await authentication.client.rpc('get_print_usage')

  if (error) {
    console.error('Erro ao consultar a cota de impressão no Supabase:', {
      code: error.code,
      message: error.message,
    })

    if (error.code === 'PGRST202' || error.code === '42883') {
      return Response.json(
        { error: 'A consulta de cotas ainda não está instalada no banco. Aplique a migration mais recente no Supabase.' },
        { status: 503 },
      )
    }

    return Response.json(
      { error: error.message || 'Não foi possível consultar a cota de impressão.' },
      { status: error.code === '28000' ? 401 : 500 },
    )
  }

  const snapshot = Array.isArray(data) ? data[0] : null
  if (
    !isRecord(snapshot)
    || typeof snapshot.plan_name !== 'string'
    || typeof snapshot.print_limit !== 'number'
    || typeof snapshot.used_quantity !== 'number'
    || typeof snapshot.remaining_quantity !== 'number'
    || typeof snapshot.usage_date !== 'string'
    || typeof snapshot.print_history_enabled !== 'boolean'
  ) {
    console.error('Resposta inválida ao consultar a cota de impressão.')
    return Response.json(
      { error: 'O Supabase retornou dados inválidos para a cota de impressão.' },
      { status: 500 },
    )
  }

  return Response.json({
    usage: {
      planName: snapshot.plan_name,
      printLimit: snapshot.print_limit,
      usedQuantity: snapshot.used_quantity,
      remainingQuantity: snapshot.remaining_quantity,
      usageDate: snapshot.usage_date,
      printHistoryEnabled: snapshot.print_history_enabled,
    },
  }, {
    // O saldo pode ser alterado no Supabase a qualquer momento; respostas antigas não devem ser cacheadas.
    headers: { 'Cache-Control': 'no-store' },
  })
}
