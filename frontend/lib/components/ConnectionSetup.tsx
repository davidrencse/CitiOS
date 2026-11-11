'use client';

import { FormEvent, useState } from 'react';
import { ArrowRight, Check, Eye, EyeOff, Loader2, LockKeyhole } from 'lucide-react';
import { ConnectionStatus } from '../hooks/useConnectionSettings';

interface Props {
  status: ConnectionStatus;
  initialError: string;
  returning: boolean;
  onSaved: (status: ConnectionStatus) => void;
  onSkip: () => void;
  onRetry: () => void;
}

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300 focus-visible:ring-offset-4 focus-visible:ring-offset-zinc-950';

export function ConnectionSetup({ status, initialError, returning, onSaved, onSkip, onRetry }: Props) {
  const [openai, setOpenai] = useState('');
  const [mapbox, setMapbox] = useState('');
  const [parallel, setParallel] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/backend/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openai_api_key: openai.trim() || undefined,
          mapbox_token: mapbox.trim() || undefined,
          parallel_api_key: parallel.trim() || undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Check your keys and try again.');
      setOpenai('');
      setMapbox('');
      setParallel('');
      onSaved(result);
    } catch (problem) {
      setError(problem instanceof Error && !problem.message.includes('fetch') && !problem.message.includes('JSON')
        ? problem.message : 'Could not reach the local API. Start CitiOS with start.bat, then try again.');
    } finally {
      setSaving(false);
    }
  };

  const input = 'h-12 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors focus:border-zinc-300 focus:ring-1 focus:ring-zinc-300 disabled:opacity-60';

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 selection:bg-zinc-100 selection:text-zinc-950">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-7 sm:px-10">
        <span className="text-lg font-semibold tracking-tight">CitiOS</span>
        <span className="text-xs text-zinc-400">Your local policy workspace</span>
      </header>

      <div className="mx-auto grid max-w-6xl gap-12 px-6 pb-12 pt-8 sm:px-10 sm:pt-16 lg:grid-cols-[1fr_1fr] lg:gap-24 lg:pt-24">
        <section aria-labelledby="setup-title">
          <h1 id="setup-title" className="max-w-md text-4xl font-medium leading-[1.1] tracking-tight sm:text-5xl">
            {returning ? 'Your connections.' : 'Connect your workspace.'}
          </h1>
          <p className="mt-6 max-w-sm text-base leading-7 text-zinc-400">
            Bring a policy document. Explore its impact on housing, transport, and the people who live there.
          </p>

          <dl className="mt-10 max-w-sm divide-y divide-zinc-800 border-y border-zinc-800">
            <div className="py-5">
              <dt className="text-sm font-medium text-zinc-100">Read the policy</dt>
              <dd className="mt-1.5 text-sm leading-6 text-zinc-400">OpenAI powers document analysis, scenario generation, and conversations with your agents.</dd>
            </div>
            <div className="py-5">
              <dt className="text-sm font-medium text-zinc-100">See where it lands</dt>
              <dd className="mt-1.5 text-sm leading-6 text-zinc-400">Mapbox brings the city into view, with geographic layers and an interactive 3D map.</dd>
            </div>
          </dl>

          <p className="mt-6 flex max-w-sm items-start gap-2.5 text-xs leading-5 text-zinc-400">
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>Keys are saved on this computer. Secret keys stay in the local API; your public Mapbox token is used by the browser. Provider usage may incur charges.</span>
          </p>
        </section>

        <section aria-label="Service connections" className="lg:pt-1">
          <form onSubmit={save} className="space-y-7">
            <div>
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <label htmlFor="openai-key" className="text-sm font-medium">OpenAI API key</label>
                {status.openai_configured && <span className="inline-flex items-center gap-1 text-xs text-zinc-400"><Check className="h-3.5 w-3.5" aria-hidden /> Saved</span>}
              </div>
              <div className="relative">
                <input id="openai-key" type={showKey ? 'text' : 'password'} value={openai} onChange={event => setOpenai(event.target.value)} required={!status.openai_configured} disabled={saving} autoComplete="off" spellCheck={false} maxLength={4096} placeholder={status.openai_configured ? 'Leave blank to keep your saved key' : 'sk-...'} aria-describedby="openai-help" className={`${input} pr-14`} />
                <button type="button" onClick={() => setShowKey(!showKey)} aria-label={showKey ? 'Hide OpenAI key' : 'Show OpenAI key'} aria-pressed={showKey} className={`absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded text-zinc-400 hover:text-zinc-100 ${focus}`}>
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p id="openai-help" className="mt-2 text-xs leading-5 text-zinc-400">For AI analysis and chat. <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className={`rounded-sm text-zinc-300 underline underline-offset-4 hover:text-white ${focus}`}>Get an OpenAI key</a></p>
            </div>

            <div>
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <label htmlFor="mapbox-key" className="text-sm font-medium">Mapbox public token</label>
                {status.mapbox_configured && <span className="inline-flex items-center gap-1 text-xs text-zinc-400"><Check className="h-3.5 w-3.5" aria-hidden /> Saved</span>}
              </div>
              <input id="mapbox-key" type="text" value={mapbox} onChange={event => setMapbox(event.target.value)} required={!status.mapbox_configured} disabled={saving} autoComplete="off" spellCheck={false} maxLength={4096} placeholder={status.mapbox_configured ? 'Leave blank to keep your saved token' : 'pk....'} aria-describedby="mapbox-help" className={input} />
              <p id="mapbox-help" className="mt-2 text-xs leading-5 text-zinc-400">Use a public token starting with pk. <a href="https://account.mapbox.com/access-tokens/" target="_blank" rel="noreferrer" className={`rounded-sm text-zinc-300 underline underline-offset-4 hover:text-white ${focus}`}>Get a Mapbox token</a></p>
            </div>

            <details className="border-t border-zinc-800 pt-5">
              <summary className={`cursor-pointer rounded-sm text-sm text-zinc-400 hover:text-zinc-100 ${focus}`}>Optional city-data search</summary>
              <div className="mt-4">
                <label htmlFor="parallel-key" className="mb-2 block text-sm font-medium">Parallel API key {status.parallel_configured && <span className="font-normal text-zinc-400">· Saved</span>}</label>
                <input id="parallel-key" type="password" value={parallel} onChange={event => setParallel(event.target.value)} disabled={saving} autoComplete="off" spellCheck={false} maxLength={4096} placeholder={status.parallel_configured ? 'Leave blank to keep your saved key' : 'Add a key for external city research'} aria-describedby="parallel-help" className={input} />
                <p id="parallel-help" className="mt-2 text-xs leading-5 text-zinc-400">Enables external city-data search. You can add this later.</p>
              </div>
            </details>

            {(error || initialError) && <div role="alert" className="text-sm leading-6 text-red-300">{error || initialError}{initialError && <button type="button" onClick={onRetry} className={`ml-2 rounded-sm underline underline-offset-4 ${focus}`}>Retry connection</button>}</div>}

            <div className="space-y-3 pt-1">
              <button type="submit" disabled={saving} className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-zinc-100 px-5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white disabled:cursor-wait disabled:opacity-60 ${focus}`}>
                {saving ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving connections…</> : <>Save and continue <ArrowRight className="h-4 w-4" aria-hidden /></>}
              </button>
              <button type="button" disabled={saving} onClick={onSkip} className={`min-h-11 w-full rounded-md text-sm text-zinc-400 transition-colors hover:text-zinc-100 disabled:opacity-60 ${focus}`}>
                {returning ? 'Back to workspace' : 'Explore without keys'}
              </button>
              <p className="text-center text-xs leading-5 text-zinc-400">You can update these anytime in Settings.</p>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
