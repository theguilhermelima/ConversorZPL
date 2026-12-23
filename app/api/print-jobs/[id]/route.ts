import { authenticateRequest, isUuid } from '../../_lib/printApi'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authentication = await authenticateRequest(request)
  if ('response' in authentication) return authentication.response

  const { id } = await params
  if (!isUuid(id)) {
    return Response.json({ error: 'Identificador de impressão inválido.' }, { status: 400 })
  }

  // A cota já foi debitada na reserva; aqui apenas marcamos o histórico como concluído.
  const { data, error } = await authentication.client.rpc('complete_print_job', {
    p_print_history_id: id,
  })

  if (error) {
    console.error('Erro ao concluir o registro de impressão:', error)
    return Response.json({ error: 'Não foi possível atualizar o registro de impressão.' }, { status: 500 })
  }

  if (data !== true) {
    return Response.json({ error: 'Registro de impressão não encontrado.' }, { status: 404 })
  }

  return Response.json({ completed: true })
}
