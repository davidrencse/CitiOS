'use client';

import { useEffect, useState } from 'react';
import { Scale, X } from 'lucide-react';
import flashpointLogo from '../assets/flashpoint-logo.png';

const pct = (value: number | null | undefined) => (value == null ? '—' : `${Math.round(value)}%`);

export function ConsensusButton({ issue, city, disabled }: { issue: string; city: string; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState<any>(null);
  const [error, setError] = useState('');

  const roundId = round?.id;
  const active = round?.stage === 'discovering' || round?.stage === 'collecting';

  useEffect(() => {
    if (!roundId || !active) return;
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/backend/consensus/rounds/${roundId}`);
        if (response.ok) setRound((await response.json()).round);
      } catch {
        // Keep the last snapshot; the next poll retries.
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [roundId, active]);

  const run = async () => {
    setError('');
    setRound(null);
    try {
      const response = await fetch('/backend/consensus/rounds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issue, city }),
      });
      if (!response.ok) throw new Error(String(response.status));
      setRound((await response.json()).round);
    } catch {
      setError('Could not start the consensus round. Restart the backend and try again.');
    }
  };

  const openPanel = () => {
    setOpen(true);
    if (!round || round.issue !== issue) run();
  };

  const groups: any[] = round?.stakeholders ?? [];
  const alternatives: any[] = round?.alternatives ?? [];
  const consensus = round?.consensus;
  const survey = round?.survey;
  const recommended = consensus?.recommended;
  const scores: any[] = consensus?.policies ?? [];
  const rows = scores.length
    ? scores.map((score) => ({ score, alt: alternatives.find((a) => a.id === score.id) }))
    : alternatives.map((alt) => ({ score: null, alt }));
  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? id;
  const altTitle = (id: string) => alternatives.find((a) => a.id === id)?.title ?? id;

  const stageText = error
    ? error
    : !round || round.stage === 'discovering'
      ? 'Identifying stakeholders and drafting policy alternatives…'
      : round.stage === 'collecting'
        ? `Survey in the field · ${survey?.responses ?? 0} of ${survey?.invited ?? 0} responses`
        : round.stage === 'complete'
          ? `Complete in ${round.elapsed_seconds}s · ${survey?.responses ?? 0} of ${survey?.invited ?? 0} responded`
          : round.error || 'The round failed.';

  return (
    <>
      <button
        onClick={openPanel}
        disabled={disabled}
        className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-zinc-700 text-[13px] font-medium text-zinc-100 transition-[background-color,scale] duration-150 hover:bg-zinc-900 enabled:active:scale-[0.96] disabled:cursor-not-allowed disabled:border-zinc-800 disabled:text-zinc-500"
      >
        <Scale className="h-3.5 w-3.5" aria-hidden />
        {active ? 'Finding consensus…' : 'Find consensus'}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 animate-fade-in">
          <div className="relative flex h-[88vh] w-[92vw] max-w-[1040px] flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 shadow-[0_24px_64px_rgba(0,0,0,0.6)] animate-rise-in">
            <div className="flex items-center justify-between gap-4 border-b border-zinc-800 px-6 py-4">
              <div className="min-w-0">
                <h2 className="text-base font-medium text-zinc-100">Policy consensus</h2>
                <p className="truncate text-xs text-zinc-500">{round?.issue || issue}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  onClick={run}
                  disabled={active}
                  className="h-8 rounded-md border border-zinc-800 px-3 text-[13px] text-zinc-300 transition-colors hover:border-zinc-600 hover:text-zinc-100 disabled:cursor-not-allowed disabled:text-zinc-600"
                >
                  Run again
                </button>
                <button
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>

            {/* Survey status and provenance */}
            <div className="border-b border-zinc-800 px-6 py-3">
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={flashpointLogo.src} alt="" className="h-5 w-5" />
                <span className="text-[13px] font-medium text-zinc-100">Flashpoint.AI survey</span>
                {survey && (
                  <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-[11px] text-zinc-400">{survey.panel}</span>
                )}
                <span className={`text-xs ${error || round?.stage === 'error' ? 'text-red-300' : 'text-zinc-400'}`} aria-live="polite">
                  {stageText}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full transition-[width] duration-700 ${round?.stage === 'complete' ? 'bg-emerald-400' : 'bg-zinc-100'}`}
                  style={{
                    width: `${
                      round?.stage === 'complete'
                        ? 100
                        : survey
                          ? 25 + (75 * survey.responses) / Math.max(1, survey.invited)
                          : round
                            ? 12
                            : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain p-6">
              {/* Recommended compromise */}
              {recommended && (
                <section className="rounded-md border border-emerald-500/40 bg-zinc-900 p-4">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-medium text-emerald-400">
                      {round.stage === 'complete' ? 'Recommended compromise' : 'Leading so far'}
                    </h3>
                    {recommended.provisional && <span className="text-xs text-amber-300">Provisional · waiting on more responses</span>}
                  </div>
                  <div className="mb-3 text-base font-medium text-zinc-100">{altTitle(recommended.policy_id)}</div>
                  <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div>
                      <div className="text-xs text-zinc-500">Minimum group approval</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{pct(recommended.min_approval_pct)}</div>
                      <div className="text-xs text-zinc-500">{groupName(recommended.min_group)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-zinc-500">Average approval</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{pct(recommended.avg_approval_pct)}</div>
                      <div className="text-xs text-zinc-500">across groups</div>
                    </div>
                    <div>
                      <div className="text-xs text-zinc-500">Responses</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{consensus.total_responses}</div>
                      <div className="text-xs text-zinc-500">of {survey?.invited} invited</div>
                    </div>
                  </div>
                  {round.rationale && <p className="text-[13px] leading-6 text-zinc-300">{round.rationale}</p>}
                </section>
              )}

              {/* Approval matrix */}
              {alternatives.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-medium text-zinc-500">Approval by stakeholder group</h3>
                  <div className="overflow-x-auto rounded-md border border-zinc-800">
                    <table className="w-full border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b border-zinc-800 text-xs text-zinc-500">
                          <th className="w-8 px-3 py-2 text-left font-medium">#</th>
                          <th className="px-2 py-2 text-left font-medium">Policy alternative</th>
                          {groups.map((g) => (
                            <th key={g.id} className="px-2 py-2 text-right font-medium">
                              {g.name}
                              <span className="block font-normal tabular-nums text-zinc-600">n={g.responses}</span>
                            </th>
                          ))}
                          <th className="px-2 py-2 text-right font-medium">Min</th>
                          <th className="px-3 py-2 text-right font-medium">Avg</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(({ score, alt }) =>
                          alt ? (
                            <tr
                              key={alt.id}
                              className={`border-b border-zinc-800/70 last:border-0 ${recommended?.policy_id === alt.id ? 'bg-emerald-500/5' : ''}`}
                            >
                              <td className="px-3 py-2.5 align-top tabular-nums text-zinc-500">{score?.rank ?? '—'}</td>
                              <td className="max-w-[300px] px-2 py-2.5 align-top">
                                <div className="font-medium text-zinc-100">{alt.title}</div>
                                <div className="text-xs leading-5 text-zinc-400">{alt.summary}</div>
                                {alt.tradeoff && <div className="text-xs leading-5 text-zinc-500">Trade-off: {alt.tradeoff}</div>}
                              </td>
                              {groups.map((g) => {
                                const cell = consensus?.matrix?.[alt.id]?.[g.id];
                                const usable = cell?.sufficient && cell.approval_pct != null;
                                return (
                                  <td key={g.id} className="px-2 py-2.5 text-right align-top">
                                    {usable ? (
                                      <span
                                        className={`inline-block min-w-[3.25rem] rounded px-1.5 py-0.5 tabular-nums ${
                                          cell.approval_pct < 50 ? 'text-amber-300' : 'text-zinc-100'
                                        } ${score?.min_group === g.id ? 'ring-1 ring-zinc-500' : ''}`}
                                        style={{ backgroundColor: `rgba(244,244,245,${(cell.approval_pct / 100) * 0.18})` }}
                                      >
                                        {pct(cell.approval_pct)}
                                      </span>
                                    ) : (
                                      <span className="text-zinc-600" title="Not enough responses yet">
                                        —<span className="block text-[11px] tabular-nums">n={cell?.n ?? 0}</span>
                                      </span>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="px-2 py-2.5 text-right align-top font-medium tabular-nums text-zinc-100">{pct(score?.min_approval_pct)}</td>
                              <td className="px-3 py-2.5 text-right align-top tabular-nums text-zinc-300">{pct(score?.avg_approval_pct)}</td>
                            </tr>
                          ) : null
                        )}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-xs text-zinc-500">
                    Ranked by minimum group approval, then average. Approval is a rating of 4 or 5 out of 5. Outlined cell is each
                    option's least supportive group; “—” means fewer than {consensus?.min_sample ?? 5} answers.
                  </p>
                </section>
              )}

              {/* Stakeholder preferences */}
              {groups.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-medium text-zinc-500">
                    Stakeholder preferences
                    {round?.provenance && <span className="font-normal"> · {round.provenance.preferences.source}, checked against survey answers</span>}
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {groups.map((g) => (
                      <div key={g.id} className="rounded-md border border-zinc-800 bg-zinc-900 p-3 text-[13px]">
                        <div className="font-medium text-zinc-100">{g.name}</div>
                        <div className="mb-2 text-xs text-zinc-500">{g.description}</div>
                        <dl className="space-y-1 leading-5">
                          <div><dt className="inline text-zinc-500">Priority: </dt><dd className="inline text-zinc-300">{g.priority}</dd></div>
                          <div><dt className="inline text-zinc-500">Concern: </dt><dd className="inline text-zinc-300">{g.concern}</dd></div>
                          <div><dt className="inline text-zinc-500">Likely objection: </dt><dd className="inline text-zinc-300">{g.objection}</dd></div>
                        </dl>
                        <div className="mt-2 border-t border-zinc-800 pt-2 text-xs text-zinc-400">
                          {g.reported_priority ? (
                            <>
                              Survey: <span className="text-zinc-200">{g.reported_priority.label}</span> chosen by{' '}
                              <span className="tabular-nums">{pct(g.reported_priority.share_pct)}</span> of {g.reported_priority.n}
                              {!g.reported_priority.matches_inferred && <span className="text-amber-300"> · differs from inferred</span>}
                            </>
                          ) : (
                            'Survey: waiting for enough responses'
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Disagreements and underserved groups */}
              {consensus && (consensus.disagreements.length > 0 || consensus.underserved.length > 0 || consensus.insufficient_groups.length > 0) && (
                <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-md border border-zinc-800 p-3">
                    <h3 className="mb-2 text-xs font-medium text-zinc-500">Unresolved disagreements</h3>
                    {consensus.disagreements.length === 0 && <p className="text-[13px] text-zinc-500">None above a 25-point gap.</p>}
                    <ul className="space-y-2 text-[13px] leading-5 text-zinc-300">
                      {consensus.disagreements.slice(0, 4).map((d: any) => (
                        <li key={d.policy_id}>
                          <span className="font-medium text-zinc-100">{altTitle(d.policy_id)}</span>: {groupName(d.most_supportive)}{' '}
                          <span className="tabular-nums">{pct(d.most_supportive_pct)}</span> vs {groupName(d.least_supportive)}{' '}
                          <span className="tabular-nums">{pct(d.least_supportive_pct)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-md border border-zinc-800 p-3">
                    <h3 className="mb-2 text-xs font-medium text-zinc-500">Underserved groups</h3>
                    {consensus.underserved.length === 0 && consensus.insufficient_groups.length === 0 && (
                      <p className="text-[13px] text-zinc-500">Every group gives the leading option majority approval.</p>
                    )}
                    <ul className="space-y-2 text-[13px] leading-5 text-zinc-300">
                      {consensus.underserved.map((u: any) => (
                        <li key={u.group}>
                          <span className="font-medium text-zinc-100">{groupName(u.group)}</span>: only{' '}
                          <span className="tabular-nums">{pct(u.approval_pct)}</span> approve the leading option; closest fit is{' '}
                          {altTitle(u.best_policy_id)} (<span className="tabular-nums">{pct(u.best_approval_pct)}</span>)
                        </li>
                      ))}
                      {consensus.insufficient_groups.map((i: any) => (
                        <li key={i.group} className="text-amber-300">
                          {groupName(i.group)}: {i.responses} responses so far, needs {consensus.min_sample}
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              )}

              {/* Data provenance */}
              {round?.provenance && (
                <section>
                  <h3 className="mb-2 text-xs font-medium text-zinc-500">Data provenance</h3>
                  <dl className="space-y-1.5 text-[13px] leading-5">
                    {(['preferences', 'responses', 'scoring'] as const).map((key) => (
                      <div key={key} className="flex gap-3">
                        <dt className="w-24 shrink-0 capitalize text-zinc-500">{key}</dt>
                        <dd className="text-zinc-300">
                          <span className="font-medium text-zinc-100">{round.provenance[key].source}.</span> {round.provenance[key].detail}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {survey && (
                    <details className="mt-3 text-[13px] text-zinc-400">
                      <summary className="cursor-pointer text-zinc-300">Survey sent · {survey.questions.length} questions</summary>
                      <ol className="mt-2 space-y-1.5">
                        {survey.questions.map((q: any) => (
                          <li key={q.label}>
                            <span className="text-zinc-500">{q.label}</span> {q.text}
                            <span className="block text-xs text-zinc-600">{q.options.join(' · ')}</span>
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
