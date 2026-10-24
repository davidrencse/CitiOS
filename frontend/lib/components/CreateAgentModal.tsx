import { useState } from 'react';
import { X } from 'lucide-react';

interface CreateAgentModalProps {
  onClose: () => void;
  onSuccess: (agentData: any) => void;
}

export function CreateAgentModal({ onClose, onSuccess }: CreateAgentModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    onSuccess({
      name,
      role: description,
      type: 'SIMULATION', // Default type for now, can be determined by backend later
      sources: [],
    });
  };

  const field =
    'w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition-[border-color] duration-150 focus:border-zinc-500 focus-visible:ring-2 focus-visible:ring-zinc-500/40';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-agent-title"
        className="w-full max-w-md rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <h2 id="create-agent-title" className="text-base font-semibold text-zinc-100">
            New agent
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-zinc-400 transition-colors duration-150 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label htmlFor="agent-name" className="mb-1.5 block text-sm font-medium text-zinc-300">
              Name
            </label>
            <input
              id="agent-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={field}
              placeholder="e.g., NYC transportation simulator"
              required
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="agent-description" className="mb-1.5 block text-sm font-medium text-zinc-300">
              Description
            </label>
            <textarea
              id="agent-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={`${field} resize-y`}
              rows={4}
              placeholder="What should this agent do?"
              required
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 flex-1 rounded-md border border-zinc-700 bg-transparent text-sm font-medium text-zinc-200 transition-colors duration-150 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name || !description}
              className="h-9 flex-1 rounded-md bg-zinc-100 text-sm font-medium text-zinc-950 transition-[background-color,scale] duration-150 hover:bg-white enabled:active:scale-[0.96] disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
            >
              Create agent
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


