import type { ReactNode } from 'react';

type CotacaoFlowGuideMetric = {
  label: string;
  value: ReactNode;
  helper?: string;
  tone?: 'blue' | 'green' | 'amber' | 'slate';
};

type CotacaoFlowGuideCheckpoint = {
  label: string;
  done: boolean;
};

type CotacaoFlowGuideAction = {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
};

type CotacaoFlowGuideProps = {
  title: string;
  description: string;
  nextStep: string;
  metrics: CotacaoFlowGuideMetric[];
  checkpoints?: CotacaoFlowGuideCheckpoint[];
  actions?: CotacaoFlowGuideAction[];
};

const toneClassName: Record<NonNullable<CotacaoFlowGuideMetric['tone']>, string> = {
  blue: 'border-[#D9E2FF] bg-[#F8FAFF] text-[#3558C8]',
  green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  amber: 'border-amber-200 bg-amber-50 text-amber-700',
  slate: 'border-[#E5E8F0] bg-[#FAFBFF] text-gray-700',
};

export default function CotacaoFlowGuide({
  title,
  description,
  nextStep,
  metrics,
  checkpoints = [],
  actions = [],
}: CotacaoFlowGuideProps) {
  const metricsToShow = metrics.slice(0, 3);

  return (
    <section className="rounded-2xl border border-[#DCE4F5] bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-3xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#3558C8]">Resumo do fluxo</p>
          <h2 className="mt-1 text-base font-semibold text-gray-900">{title}</h2>
          <p className="mt-1 text-sm text-gray-500">{description}</p>
        </div>

        {actions.length > 0 ? (
          <div className="flex flex-wrap gap-2 lg:max-w-sm lg:justify-end">
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                disabled={action.disabled}
                className={
                  action.variant === 'secondary'
                    ? 'rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition disabled:cursor-not-allowed disabled:opacity-60'
                    : 'rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition disabled:cursor-not-allowed disabled:bg-[#B9C4D6]'
                }
              >
                {action.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4 rounded-xl border border-[#D9E2FF] bg-[#F8FAFF] px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#3558C8]">Agora</p>
        <p className="mt-1 text-sm font-medium text-gray-800">{nextStep}</p>
      </div>

      {metricsToShow.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {metricsToShow.map((metric) => (
            <div
              key={metric.label}
              className={`inline-flex min-w-[140px] items-center gap-3 rounded-xl border px-3 py-2 ${toneClassName[metric.tone || 'slate']}`}
            >
              <div className="text-lg font-semibold leading-none">{metric.value}</div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em]">{metric.label}</p>
                {metric.helper ? <p className="truncate text-[11px] opacity-80">{metric.helper}</p> : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}

    </section>
  );
}
