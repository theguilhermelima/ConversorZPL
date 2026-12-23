'use client'

import { useEffect, useState } from 'react'
import { getAvailablePlans, type AvailablePlan } from '@/services/auth'

type PlanPanelProps = {
  userId: string
}

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

export function PlanPanel({ userId }: PlanPanelProps) {
  const [plans, setPlans] = useState<AvailablePlan[]>([])
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let active = true

    getAvailablePlans(userId)
      .then((result) => {
        if (active) {
          setPlans(result.plans)
          setCurrentPlanId(result.currentPlanId)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Não foi possível carregar os planos.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [userId])

  return (
    <div>
      {loading && (
        <p className="mt-5 text-sm text-[var(--muted)]" role="status">
          Carregando planos...
        </p>
      )}
      {errorMessage && (
        <p className="mt-5 text-sm text-red-600" role="alert">{errorMessage}</p>
      )}
      {!loading && !errorMessage && plans.length === 0 && (
        <p className="mt-5 text-sm text-[var(--muted)]" role="status">
          Nenhum plano disponível no momento.
        </p>
      )}
      {!loading && !errorMessage && plans.length > 0 && (
        <div className="mt-5 max-h-[50vh] space-y-3 overflow-y-auto pr-1">
          {plans.map((plan) => {
            const isCurrentPlan = plan.id === currentPlanId

            return (
              <article
                className={`rounded-xl border p-4 ${
                  isCurrentPlan
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--line)] bg-[var(--page)]'
                }`}
                key={plan.id}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-[var(--ink)]">{plan.name}</h3>
                    <p className="mt-1 text-sm font-semibold text-[var(--accent)]">
                      {plan.monthlyFee === 0
                        ? 'Grátis'
                        : `${currencyFormatter.format(plan.monthlyFee)}/mês`}
                    </p>
                  </div>
                  {isCurrentPlan ? (
                    <span className="shrink-0 rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-bold text-[var(--accent)]">
                      Plano atual
                    </span>
                  ) : (
                    <button
                      className="h-9 shrink-0 rounded-lg bg-[var(--accent)] px-3 text-sm font-semibold text-white opacity-60"
                      type="button"
                      disabled
                      title="Assinaturas estarão disponíveis em breve."
                    >
                      Assinar
                    </button>
                  )}
                </div>

                <ul className="mt-3 space-y-1 text-sm text-[var(--muted)]">
                  <li>{plan.printLimit.toLocaleString('pt-BR')} impressões permitidas</li>
                  <li>
                    {plan.printHistoryEnabled
                      ? 'Histórico de impressões incluído'
                      : 'Sem histórico de impressões'}
                  </li>
                </ul>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
