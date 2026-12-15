'use client';

/**
 * A request's journey as a line of steps: done (tick), current (filled), still to come (hollow),
 * or stopped (a rejection or cancellation, in red). The steps come from @knazawy/shared so the
 * airline and Karam read the same story.
 */
export function ProgressSteps({
  steps,
  label,
}: {
  steps: ReadonlyArray<{
    key: string;
    label: string;
    state: 'done' | 'current' | 'todo' | 'stopped';
  }>;
  label: string;
}) {
  return (
    <ol className="kz-progress" aria-label={label}>
      {steps.map((step) => (
        <li
          key={step.key}
          data-state={step.state}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <span className="kz-progress-dot" aria-hidden="true">
            {step.state === 'done' ? '✓' : step.state === 'stopped' ? '✕' : ''}
          </span>
          <span className="kz-progress-label">{step.label}</span>
        </li>
      ))}
    </ol>
  );
}
