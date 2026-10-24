import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Plus, Zap, MessageSquare } from 'lucide-react';
import { CreateAgentModal } from '../components/CreateAgentModal';
import { agentsService } from '../services/storage';

export function AgentsDashboard() {
  const [agents, setAgents] = useState<any[]>([]);
  const [showAgentModal, setShowAgentModal] = useState(false);
  const [loading, setLoading] = useState(true);

  // Load agents on mount
  useEffect(() => {
    loadAgents();
  }, []);

  const loadAgents = async () => {
    try {
      const data = await agentsService.list();
      setAgents(data);
    } catch (error) {
      console.error('Error loading agents:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAgent = async (agentData: any) => {
    try {
      const newAgent = await agentsService.create(agentData);
      setAgents([...agents, newAgent]);
      setShowAgentModal(false);
    } catch (error) {
      console.error('Error creating agent:', error);
      alert('Failed to create agent');
    }
  };

  const getAgentIcon = (type: string) => {
    switch (type) {
      case 'SIMULATION': return '';
      case 'DEBATE': return '';
      case 'AGGREGATOR': return '';
      case 'SUPERVISOR': return '';
      case 'PROPAGANDA': return '';
      default: return '';
    }
  };

  const getAgentGradient = (type: string) => {
    switch (type) {
      case 'SIMULATION': return ' ';
      case 'DEBATE': return ' ';
      case 'AGGREGATOR': return ' ';
      case 'SUPERVISOR': return ' ';
      case 'PROPAGANDA': return ' ';
      default: return ' ';
    }
  };

  return (
    <div className="relative min-h-screen bg-zinc-950 text-zinc-100">

      {/* Header */}
      <div className="relative z-10 px-8 py-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <Link
              href="/"
              className="flex items-center gap-3 text-white/80 hover:text-white transition"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>Workspace</span>
            </Link>

            <button
              onClick={() => setShowAgentModal(true)}
              className="group relative"
            >
              <div className="inline-flex h-9 items-center gap-2 rounded-md bg-zinc-100 px-3.5 text-[13px] font-medium text-zinc-950 transition-[background-color,scale] duration-150 hover:bg-white active:scale-[0.96]">
                <Plus className="h-3.5 w-3.5" aria-hidden />
                New agent
              </div>
            </button>
          </div>

          <div className="mb-10">
            <h1 className="text-xl font-medium text-zinc-100 mb-1">Agents</h1>
            <p className="text-[13px] text-zinc-400">Agents you create take part in simulations. Open one to chat with it.</p>
          </div>
        </div>
      </div>

      {/* Agents Grid */}
      <div className="relative z-10 px-8 pb-12">
        <div className="max-w-7xl mx-auto">
          {agents.length === 0 ? (
            <div className="py-24 text-center">
              <h2 className="text-base font-medium text-zinc-100 mb-1">No agents yet</h2>
              <p className="text-[13px] text-zinc-400 mb-6">
                Give an agent a name and a role, like “transit advocate”.
              </p>
              <button
                onClick={() => setShowAgentModal(true)}
                className="group relative inline-block"
              >
                <div className="inline-flex h-9 items-center gap-2 rounded-md bg-zinc-100 px-3.5 text-[13px] font-medium text-zinc-950 transition-[background-color,scale] duration-150 hover:bg-white active:scale-[0.96]">
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  Create agent
                </div>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {agents.map((agent) => (
                <div
                  key={agent.id}
                  className="group relative"
                >
                  <div className="relative bg-zinc-950 border border-zinc-800 rounded-lg p-6 hover:border-zinc-600 transition-colors">
                    <div className="flex items-start justify-between mb-4">
                      <div className={`w-10 h-10 rounded-md flex items-center justify-center text-sm font-medium bg-zinc-800 text-zinc-200`}>
                        {agent.name?.[0]?.toUpperCase() || 'A'}
                      </div>
                      <span className={`px-4 py-2 text-sm font-bold rounded-full ${
                        agent.status === 'ACTIVE'
                          ? 'bg-green-500/20 text-green-300 border border-green-500/30'
                          : 'bg-gray-500/20 text-gray-400 border border-gray-500/30'
                      }`}>
                        {agent.status}
                      </span>
                    </div>
                    <h3 className="text-2xl font-bold text-white mb-2">{agent.name}</h3>
                    <p className="text-white/60 mb-4">{agent.description || agent.role}</p>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="px-4 py-2 bg-white/10 text-white/80 rounded-full text-sm font-medium">
                          {agent.type || 'CUSTOM'}
                        </span>
                      </div>
                      <Link
                        href={`/agents/${agent.id}`}
                        className="px-6 py-2 bg-zinc-900 text-white rounded-xl font-medium hover:opacity-90 transition"
                      >
                        Chat
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Agent Modal */}
      {showAgentModal && (
        <CreateAgentModal
          onClose={() => setShowAgentModal(false)}
          onSuccess={handleCreateAgent}
        />
      )}
    </div>
  );
}

