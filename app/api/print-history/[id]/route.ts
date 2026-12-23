import {
  authenticateRequest,
  hasPrintHistoryAccess,
  historyExpiryCutoff,
  isUuid,
} from '../../_lib/printApi'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authentication = await authenticateRequest(request)
  if ('response' in authentication) return authentication.response

  const { id } = await params
  if (!isUuid(id)) {
    return Response.json({ error: 'Identificador de etiqueta inválido.' }, { status: 400 })
  }

  try {
    if (!(await hasPrintHistoryAccess(authentication.client, authentication.user.id))) {
      return Response.json({ error: 'Histórico de impressões indisponível neste plano.' }, { status: 403 })
    }

    const { data, error } = await authentication.client
      .from('print_history')
      .select('file_name, txt_content')
      // UUID não é autorização: a consulta sempre limita o registro ao dono autenticado e ao prazo.
      .eq('id', id)
      .eq('profile_id', authentication.user.id)
      .gte('created_at', historyExpiryCutoff())
      .maybeSingle()

    if (error) throw error
    if (!data?.txt_content) {
      return Response.json({ error: 'O código ZPL desta etiqueta não está disponível.' }, { status: 404 })
    }

    return Response.json({ fileName: data.file_name, zplContent: data.txt_content })
  } catch (error) {
    console.error('Erro ao carregar etiqueta do histórico:', error)
    return Response.json({ error: 'Não foi possível carregar esta etiqueta.' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authentication = await authenticateRequest(request)
  if ('response' in authentication) return authentication.response

  const { id } = await params
  if (!isUuid(id)) {
    return Response.json({ error: 'Identificador de etiqueta inválido.' }, { status: 400 })
  }

  try {
    if (!(await hasPrintHistoryAccess(authentication.client, authentication.user.id))) {
      return Response.json({ error: 'Histórico de impressões indisponível neste plano.' }, { status: 403 })
    }

    const { data, error } = await authentication.client
      .from('print_history')
      .delete()
      .eq('id', id)
      .eq('profile_id', authentication.user.id)
      .gte('created_at', historyExpiryCutoff())
      .select('id')
      .maybeSingle()

    if (error) throw error
    if (!data) {
      return Response.json({ error: 'A etiqueta não foi encontrada.' }, { status: 404 })
    }

    return Response.json({ deleted: true })
  } catch (error) {
    console.error('Erro ao excluir etiqueta do histórico:', error)
    return Response.json({ error: 'Não foi possível excluir esta etiqueta.' }, { status: 500 })
  }
}
