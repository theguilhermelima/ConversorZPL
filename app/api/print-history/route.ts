import {
  authenticateRequest,
  hasPrintHistoryAccess,
  historyExpiryCutoff,
} from '../_lib/printApi'

// Supabase limita a quantidade por consulta; a rota pagina até carregar todos os registros recentes.
const HISTORY_PAGE_SIZE = 500

export async function GET(request: Request) {
  const authentication = await authenticateRequest(request)
  if ('response' in authentication) return authentication.response

  try {
    if (!(await hasPrintHistoryAccess(authentication.client, authentication.user.id))) {
      return Response.json(
        { error: 'O histórico de impressões não está disponível no seu plano.' },
        { status: 403 },
      )
    }

    const historyItems = []
    let offset = 0

    while (true) {
      const { data, error } = await authentication.client
        .from('print_history')
        .select('id, file_name, quantity, output_type, status, created_at, has_zpl')
        // Os filtros de proprietário e prazo são aplicados no servidor, não no navegador.
        .eq('profile_id', authentication.user.id)
        .gte('created_at', historyExpiryCutoff())
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + HISTORY_PAGE_SIZE - 1)

      if (error) throw error
      historyItems.push(...data)
      if (data.length < HISTORY_PAGE_SIZE) break
      offset += HISTORY_PAGE_SIZE
    }

    return Response.json({
      items: historyItems.map((item) => ({
        id: item.id,
        fileName: item.file_name,
        quantity: item.quantity,
        outputType: item.output_type,
        status: item.status,
        createdAt: item.created_at,
        hasZpl: item.has_zpl,
      })),
    })
  } catch (error) {
    console.error('Erro ao carregar histórico de impressões:', error)
    return Response.json({ error: 'Não foi possível carregar o histórico de impressões.' }, { status: 500 })
  }
}
