import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Play, Upload, MapPin, Send, Users, Building2, Car, TrendingUp, Zap, X, Check, FileText, Trash2, BarChart3, ChevronDown, MessageSquare } from 'lucide-react';
import { DynamicSimulationMap } from '../components/DynamicSimulationMap';
import { ConsensusButton } from '../components/ConsensusButton';
import { useConnectionSettings } from '../hooks/useConnectionSettings';
import { simulationsService, policyDocsService } from '../services/storage';

type StepState = 'pending' | 'active' | 'done' | 'error';
type PipelineStep = 'upload' | 'analysis' | 'city' | 'map';

const PIPELINE_STEPS: { key: PipelineStep; label: string }[] = [
  { key: 'upload', label: 'Uploading document' },
  { key: 'analysis', label: 'Reading the policy' },
  { key: 'city', label: 'Collecting city stats' },
  { key: 'map', label: 'Building the map' },
];

const DEFAULT_CITY = 'New York City';

// True until the first mount after a full page load. A refresh starts clean
// (app/providers.tsx resets the backend session), so nothing is restored then;
// navigating between pages keeps the session and restores it.
let freshPageLoad = true;

const formatCount = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${Math.round(n / 1_000)}K` : `${n}`;

export function SimulationsPage() {
  const { openSettings } = useConnectionSettings();
  const [city, setCity] = useState('');
  const [runningSimulation, setRunningSimulation] = useState<string | null>(null);
  const [simulationResults, setSimulationResults] = useState<any>(null);
  const [uploadedPolicyDoc, setUploadedPolicyDoc] = useState<File | null>(null);

  // City Data State - fetched from city_data agent
  const [cityData, setCityData] = useState<any>(null);
  const [loadingCityData, setLoadingCityData] = useState(false);

  // Policy Analysis State - fetched from policy_analysis agent
  const [policyAnalysis, setPolicyAnalysis] = useState<any>(null);
  const [loadingPolicyAnalysis, setLoadingPolicyAnalysis] = useState(false);

  // Map Visualization State - fetched from mapbox agent
  const [mapVisualization, setMapVisualization] = useState<any>(null);
  const [loadingMapVisualization, setLoadingMapVisualization] = useState(false);

  // Upload pipeline progress, shown as a loading overlay on the map
  const [pipeline, setPipeline] = useState<{
    fileName: string;
    steps: Record<PipelineStep, StepState>;
    error?: string;
  } | null>(null);
  const pipelineBusy = !!pipeline && !pipeline.error;

  // Agent Thoughts Stream State
  const [agentThoughts, setAgentThoughts] = useState<any[]>([]);

  // Simulation Stream State
  const [showSimulationModal, setShowSimulationModal] = useState(false);
  const [simulationStream, setSimulationStream] = useState<any[]>([]);
  const [currentPhase, setCurrentPhase] = useState<string>('');
  const [simulationProgress, setSimulationProgress] = useState(0);
  const [simulationMetrics, setSimulationMetrics] = useState<any>(null);
  const [simulationSummary, setSimulationSummary] = useState<string>('');

  // Left Modal State
  const [simulationFocus, setSimulationFocus] = useState('Urban Traffic');
  const [perspectiveMode, setPerspectiveMode] = useState<'Macro' | 'Micro'>('Macro');
  const [is3D, setIs3D] = useState(true);
  const [showAgentStream, setShowAgentStream] = useState(false); // Collapsed by default
  const [showPolicyAnalysis, setShowPolicyAnalysis] = useState(false); // Modal closed by default
  const [showChat, setShowChat] = useState(false); // Chat closed by default

  // Chat State
  const [chatMessages, setChatMessages] = useState<any[]>([
    {
      role: 'assistant',
      content: "Hi! I can help you visualize policy impacts on the map. Try asking:\n\n• \"Show me traffic on 34th Street\"\n• \"Add 500 housing units in East Harlem\"\n• \"Demolish the Empire State Building\"\n• \"What happens if we remove parking on 125th St?\"\n• \"Highlight the Lower East Side\""
    }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const chatMessagesEndRef = useRef<HTMLDivElement>(null);

  // Persist state to localStorage
  const STORAGE_KEY = 'simulation_page_state';

  // Load persisted state on mount
  useEffect(() => {
    if (freshPageLoad) {
      freshPageLoad = false;
      localStorage.removeItem(STORAGE_KEY);
      return;
    }

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const state = JSON.parse(saved);
        if (state.city) setCity(state.city);
        if (state.uploadedPolicyDoc) {
          const fileData = state.uploadedPolicyDoc;
          if (fileData.name) {
            setUploadedPolicyDoc(fileData as any);
          }
        }
        if (state.cityData) setCityData(state.cityData);
        if (state.policyAnalysis) setPolicyAnalysis(state.policyAnalysis);
        if (state.mapVisualization) setMapVisualization(state.mapVisualization);
        if (state.simulationFocus) setSimulationFocus(state.simulationFocus);
        if (state.perspectiveMode) setPerspectiveMode(state.perspectiveMode);
        console.log('Restored state from localStorage');
      }
    } catch (e) {
      console.error('Error loading persisted state:', e);
    }
  }, []);

  // Save state to localStorage whenever key data changes
  useEffect(() => {
    try {
      const stateToSave = {
        city,
        uploadedPolicyDoc: uploadedPolicyDoc ? {
          name: uploadedPolicyDoc.name,
          size: uploadedPolicyDoc.size,
          type: uploadedPolicyDoc.type,
          lastModified: uploadedPolicyDoc.lastModified
        } : null,
        cityData,
        policyAnalysis,
        mapVisualization,
        simulationFocus,
        perspectiveMode
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    } catch (e) {
      console.error('Error saving state to localStorage:', e);
    }
  }, [city, uploadedPolicyDoc, cityData, policyAnalysis, mapVisualization, simulationFocus, perspectiveMode]);

  // Clear persisted state function
  const clearPersistedState = async () => {
    if (confirm('Are you sure you want to clear all persisted data? This will reset everything to a fresh state.')) {
      try {
        // Clear localStorage
        localStorage.removeItem(STORAGE_KEY);
        
        // Clear all state
        setCity('');
        setUploadedPolicyDoc(null);
        setCityData(null);
        setPolicyAnalysis(null);
        setMapVisualization(null);
        setSimulationStream([]);
        setSimulationMetrics(null);
        setSimulationSummary('');
        setSimulationProgress(0);
        setCurrentPhase('');
        setRunningSimulation(null);
        setShowSimulationModal(false);
        setPipeline(null);
        
        // Reset the backend session (uploaded documents + caches)
        try {
          await fetch('/api?endpoint=reset', {
            method: 'POST',
          });
          console.log('Backend session reset');
        } catch (e) {
          console.error('Error resetting backend session:', e);
        }
        
        alert('All persisted data cleared!');
        console.log('All state cleared');
      } catch (e) {
        console.error('Error clearing state:', e);
        alert('Failed to clear state');
      }
    }
  };

  // Note: City data is fetched after document upload in handleFileUpload
  // We don't fetch on mount to avoid unnecessary API calls

  const fetchCityData = async (cityName?: string) => {
    setLoadingCityData(true);
    try {
      const targetCity = cityName || city.split(',')[0]; // Extract city name (e.g., "New York" from "New York, NY")
      console.log('Fetching city data for:', targetCity);

      const response = await fetch('/api?endpoint=orchestrate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'city_data',
          city: targetCity,
          stream: false
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch city data');
      }

      const data = await response.json();
      console.log('City data received:', data);
      console.log('Report preview:', data.report?.substring(0, 500));
      console.log('City extracted:', data.city);
      console.log('Raw data:', data.raw_data);
      setCityData(data);

      // Populate city search bar with extracted city name
      if (data.city && !city) {
        setCity(data.city);
      }
      return data;
    } catch (error) {
      console.error('Error fetching city data:', error);
      return null;
    } finally {
      setLoadingCityData(false);
    }
  };

  const fetchPolicyAnalysis = async (fileName?: string) => {
    setLoadingPolicyAnalysis(true);
    try {
      console.log('Fetching policy analysis...');

      const response = await fetch('/api?endpoint=orchestrate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'policy_analysis',
          message: fileName || uploadedPolicyDoc?.name || '',
          stream: false
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch policy analysis');
      }

      const data = await response.json();
      console.log('Policy analysis received:', data);
      setPolicyAnalysis(data);
      return data;
    } catch (error) {
      console.error('Error fetching policy analysis:', error);
      return null;
    } finally {
      setLoadingPolicyAnalysis(false);
    }
  };

  const fetchMapVisualization = async (cityName?: string) => {
    setLoadingMapVisualization(true);
    try {
      console.log(' Fetching map visualization...');

      const response = await fetch('/api?endpoint=orchestrate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'generate_map',
          city: cityName || city.split(',')[0],
          stream: false
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch map visualization');
      }

      const data = await response.json();
      console.log('Map visualization received:', data);
      console.log(' Layers generated:', Object.keys(data.layers || {}));
      console.log('Total features:', data.metadata?.total_features);

      setMapVisualization(data);

      // Update city if map has a center
      if (data.city && !city) {
        setCity(data.city);
      }
      return data;
    } catch (error) {
      console.error('Error fetching map visualization:', error);
      return null;
    } finally {
      setLoadingMapVisualization(false);
    }
  };

  const fetchThoughtsStream = async () => {
    try {
      const response = await fetch('/api?endpoint=orchestrate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'thoughts_stream',
          message: '',  // No agent filter
          stream: false
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch thoughts stream');
      }

      const data = await response.json();
      if (data.status === 'success' && data.thoughts) {
        // Skip the state update (and the full page re-render it causes every
        // 3s poll) when nothing changed
        setAgentThoughts(prev =>
          prev.length === data.thoughts.length && JSON.stringify(prev) === JSON.stringify(data.thoughts)
            ? prev
            : data.thoughts
        );
      }
    } catch (error) {
      console.error('Error fetching thoughts stream:', error);
    }
  };

  // Poll thoughts stream every 3 seconds
  useEffect(() => {
    // Fetch immediately on mount
    fetchThoughtsStream();

    // Set up polling
    const interval = setInterval(fetchThoughtsStream, 3000);

    return () => clearInterval(interval);
  }, []);

  // Get metric value - NO REGEX, just use numbers directly
  const getMetricValue = (metric: string): string => {
    if (!cityData?.numbers) {
      return 'N/A';
    }

    const numbers = cityData.numbers;

    if (metric === 'population' && numbers.population_number) {
      return formatCount(numbers.population_number);
    } else if (metric === 'housing' && numbers.housing_number) {
      return formatCount(numbers.housing_number);
    } else if (metric === 'traffic' && numbers.traffic_percentage) {
      // Descriptive level plus the congestion percentage behind it
      const traffic = numbers.traffic_percentage;
      const level = traffic <= 20 ? 'Low' : traffic <= 40 ? 'Moderate' : traffic <= 60 ? 'High' : 'Severe';
      return `${level} · ${Math.round(traffic)}%`;
    } else if (metric === 'gdp' && numbers.gdp_percentage) {
      return `${numbers.gdp_percentage.toFixed(2)}%`;
    }

    return 'N/A';
  };

  // No WebSocket - using direct API calls instead
  // WebSocket simulation updates removed - using direct API polling if needed

  // TODO: If simulation updates are needed, implement API polling here
  // useEffect(() => {
  //   if (!runningSimulation) return;
  //   // Poll /api/simulation/${runningSimulation}/status
  // }, [runningSimulation]);


  const handleChatSend = async () => {
    console.log('handleChatSend called');

    if (!chatInput.trim() || chatLoading) {
      console.log('Blocked: empty input or loading');
      return;
    }

    const userMessage = chatInput.trim();
    console.log('Sending message:', userMessage);

    setChatInput('');
    setChatMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setChatLoading(true);

    try {
      console.log('Calling API...');

      // Call the backend API with streaming
      const response = await fetch('/api?endpoint=chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: userMessage,
          session_id: 'simulation-chat'
        }),
      });

      console.log('Response received:', response.status);

      if (!response.ok) {
        throw new Error('Chat request failed');
      }

      // Handle streaming response
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantMessage = '';

      if (reader) {
        // Add initial assistant message placeholder
        setChatMessages(prev => [...prev, { role: 'assistant', content: '' }]);

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          console.log('Received chunk:', chunk);
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));
                console.log('Parsed data:', data);
                if (data.chunk) {
                  assistantMessage += data.chunk;
                  // Update the last message in real-time
                  setChatMessages(prev => {
                    const newMessages = [...prev];
                    const lastMsg = newMessages[newMessages.length - 1];
                    if (lastMsg && lastMsg.role === 'assistant') {
                      lastMsg.content = assistantMessage;
                    }
                    return newMessages;
                  });
                }
              } catch (e) {
                console.error('JSON parse error:', e);
              }
            }
          }
        }
      }

    } catch (error) {
      console.error('Chat error:', error);
      setChatMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again!'
      }]);
    } finally {
      setChatLoading(false);
    }
  };

  useEffect(() => {
    chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleMapCommand = (command: any) => {
    console.log('Map command received:', command);
    
    const instantUpdate: any = {
      metrics: {
        changes: {}
      }
    };

    switch (command.type) {
      case 'add-housing':
        instantUpdate.metrics.changes.housingAffordability = {
          percentage: command.impact || 15,
          description: `Adding ${command.units} units in ${command.location}`
        };
        instantUpdate.chatCommand = command;
        break;
      
      case 'highlight-roads':
        instantUpdate.metrics.changes.trafficFlow = {
          percentage: 10,
          description: `Analyzing ${command.target}`
        };
        instantUpdate.chatCommand = command;
        break;
      
      case 'highlight-area':
        instantUpdate.metrics.changes.focus = {
          percentage: 100,
          description: `Highlighting ${command.location}`
        };
        instantUpdate.chatCommand = command;
        break;
      
      case 'show-heatmap':
        if (simulationResults) {
          setSimulationResults({...simulationResults});
        }
        return;
      
      case 'demolish-specific':
        instantUpdate.metrics.changes.demolition = {
          percentage: -100,
          description: `Demolishing ${command.target}`
        };
        instantUpdate.triggerDemolition = true;
        instantUpdate.chatCommand = command;
        break;
      
      default:
        instantUpdate.chatCommand = command;
    }

    setSimulationResults(instantUpdate);
  };

  const startSimulation = async () => {
    if (!uploadedPolicyDoc) {
      alert('Please upload a policy document first!');
      return;
    }
    
    try {
      // Reset simulation state
      setSimulationStream([]);
      setCurrentPhase('');
      setSimulationProgress(0);
      setSimulationMetrics(null);
      setSimulationSummary('');
      setShowSimulationModal(true);
      setRunningSimulation('running');

      // Create simulation record
      const simulation = await simulationsService.create({
        city,
        policyDoc: {
          filename: uploadedPolicyDoc.name,
          uploadedAt: new Date().toISOString()
        },
        parameters: {
          timeHorizon: 10,
          analysisDepth: 'detailed',
          focusAreas: []
        }
      });
      
      // Start streaming simulation
      console.log('Starting simulation stream...');
      
      const response = await fetch('/api?endpoint=orchestrate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'run_simulation',
          simulation_type: simulationFocus,
          granularity: perspectiveMode,
          time_horizon: 10
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to start simulation');
      }

      // Check if response is streaming
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('text/event-stream')) {
        // Not a stream, try to parse as JSON
        const data = await response.json();
        console.error('Expected stream but got JSON:', data);
        throw new Error(data.message || 'Failed to start simulation stream');
      }

      // Read streaming response
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No reader available');
      }

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            console.log('Stream completed');
            break;
          }

          if (!value) continue;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (!line.trim()) continue;
            
            if (line.startsWith('data: ')) {
              try {
                const jsonStr = line.slice(6).trim();
                if (!jsonStr) continue;
                
                const data = JSON.parse(jsonStr);
                console.log('Simulation update:', data);

                // Update state based on update type
                if (data.type === 'simulation_start') {
                  setCurrentPhase('Initialization');
                  setSimulationMetrics(data.metrics);
                } else if (data.type === 'phase_start') {
                  setCurrentPhase(data.phase);
                } else if (data.type === 'agent_activity') {
                  setSimulationStream(prev => [...prev, data]);
                  setCurrentPhase(data.phase);
                  setSimulationProgress(data.progress || 0);
                  if (data.metrics) {
                    setSimulationMetrics(data.metrics);
                  }
                } else if (data.type === 'phase_complete') {
                  setSimulationProgress(data.progress || 0);
                  if (data.metrics) {
                    setSimulationMetrics(data.metrics);
                  }
                } else if (data.type === 'simulation_complete') {
                  setSimulationProgress(100);
                  setSimulationSummary(data.summary || '');
                  setSimulationMetrics(data.final_metrics);
                  setRunningSimulation(null);
                } else if (data.type === 'error') {
                  console.error('Simulation error:', data.message);
                  alert(`Simulation error: ${data.message}`);
                  setRunningSimulation(null);
                  setShowSimulationModal(false);
                  break;
                }
              } catch (e) {
                console.error('Error parsing simulation data:', e, 'Line:', line);
              }
            }
          }
        }
      } catch (streamError) {
        console.error('Stream reading error:', streamError);
        // Don't throw - just log and let the stream complete naturally
      } finally {
        reader.releaseLock();
      }
    } catch (error) {
      console.error('Error starting simulation:', error);
      alert('Failed to start simulation');
      setRunningSimulation(null);
      setShowSimulationModal(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still fires onChange
    if (!file || pipelineBusy) return;

    const setStep = (key: PipelineStep, state: StepState) =>
      setPipeline(prev => prev && { ...prev, steps: { ...prev.steps, [key]: state } });

    setPipeline({
      fileName: file.name,
      steps: { upload: 'active', analysis: 'pending', city: 'pending', map: 'pending' },
    });

    // The previous document's results no longer apply
    setCityData(null);
    setPolicyAnalysis(null);
    setMapVisualization(null);
    setSimulationResults(null);

    let step: PipelineStep = 'upload';
    try {
      await policyDocsService.upload(file);
      setUploadedPolicyDoc(file);
      setStep('upload', 'done');

      step = 'analysis';
      setStep('analysis', 'active');
      const analysis = await fetchPolicyAnalysis(file.name);
      if (analysis?.status !== 'success') {
        throw new Error(analysis?.message || 'The policy analysis did not complete.');
      }
      setStep('analysis', 'done');

      // City stats and the map both follow from the analysis and are
      // independent of each other, so they run side by side.
      const targetCity = analysis.analysis?.target_city || DEFAULT_CITY;
      setStep('city', 'active');
      setStep('map', 'active');
      const [cityResult, mapResult] = await Promise.all([
        fetchCityData(targetCity).then((data) => {
          setStep('city', data?.status === 'success' ? 'done' : 'error');
          return data;
        }),
        fetchMapVisualization(targetCity).then((data) => {
          setStep('map', data?.status === 'success' ? 'done' : 'error');
          return data;
        }),
      ]);

      const failed = [
        cityResult?.status !== 'success' && 'city stats',
        mapResult?.status !== 'success' && 'the map',
      ].filter(Boolean);

      if (failed.length > 0) {
        setPipeline(prev => prev && { ...prev, error: `The document was analyzed, but ${failed.join(' and ')} could not be loaded.` });
      } else {
        setPipeline(null);
      }
    } catch (error) {
      console.error('Error processing policy document:', error);
      setStep(step, 'error');
      setPipeline(prev => prev && {
        ...prev,
        error: step === 'upload'
          ? 'The upload failed. Check that the backend is running on port 8000, then try again.'
          : error instanceof Error ? error.message : 'Something went wrong while reading the document.',
      });
    }
  };

  const metricRows: { key: string; label: string; icon: typeof Users }[] = [
    { key: 'population', label: 'Population', icon: Users },
    { key: 'housing', label: 'Housing units', icon: Building2 },
    { key: 'traffic', label: 'Traffic congestion', icon: Car },
    { key: 'gdp', label: 'GDP growth', icon: TrendingUp },
  ];

  return (
    <div className="flex h-dvh flex-col bg-zinc-950 text-zinc-100 antialiased">
      {/* Top bar */}
      <header className="relative z-50 flex h-12 shrink-0 items-center gap-4 border-b border-zinc-800 bg-zinc-950 px-4">
        <Link href="/" className="text-[13px] font-semibold tracking-[0.18em] text-zinc-100 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400">
          CitiOS
        </Link>
        <div className="h-5 w-px bg-zinc-800" aria-hidden />
        <label className="relative flex items-center">
          <span className="sr-only">City</span>
          <MapPin className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" aria-hidden />
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Search a city"
            className="h-8 w-56 rounded-md border border-zinc-800 bg-zinc-900 pl-8 pr-3 text-[13px] text-zinc-100 placeholder:text-zinc-500 transition-colors focus:border-zinc-500 focus:outline-none"
          />
        </label>

        <nav className="ml-auto flex items-center gap-1" aria-label="Workspace">
          <button type="button" onClick={openSettings} className="inline-flex h-8 items-center rounded-md px-3 text-[13px] text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400">Settings</button>
          <Link href="/agents" className="inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100">
            <Zap className="h-3.5 w-3.5" aria-hidden /> Agents
          </Link>
          <Link href="/analytics" className="inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100">
            <BarChart3 className="h-3.5 w-3.5" aria-hidden /> Analytics
          </Link>
          <button
            onClick={clearPersistedState}
            className="inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] text-zinc-400 transition-colors hover:bg-red-950/60 hover:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Clear data
          </button>
        </nav>

        <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md bg-zinc-100 px-3 text-[13px] font-medium text-zinc-950 transition-[background-color,scale] duration-150 hover:bg-white active:scale-[0.96] focus-within:ring-2 focus-within:ring-zinc-400">
          <Upload className="h-3.5 w-3.5" aria-hidden />
          <span className="max-w-[180px] truncate">{pipelineBusy ? 'Processing…' : uploadedPolicyDoc ? uploadedPolicyDoc.name : 'Upload policy PDF'}</span>
          <input type="file" accept=".pdf" onChange={handleFileUpload} disabled={pipelineBusy} className="sr-only" />
        </label>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Inspector */}
        <aside className="flex w-[300px] shrink-0 flex-col overflow-y-auto overscroll-contain border-r border-zinc-800 bg-zinc-950">
          <section className="border-b border-zinc-800 p-4">
            <h2 className="mb-3 text-xs font-medium text-zinc-500">Policy document</h2>
            {uploadedPolicyDoc ? (
              <button
                onClick={() => setShowPolicyAnalysis(true)}
                className="flex w-full items-center gap-3 rounded-md border border-zinc-800 bg-zinc-900 p-3 text-left transition-colors hover:border-zinc-600"
              >
                <FileText className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-zinc-100">{uploadedPolicyDoc.name}</span>
                  <span className="block text-xs text-zinc-500">
                    {policyAnalysis?.status === 'success'
                      ? `${simulationResults ? 'Simulated' : 'Analyzed'} · open analysis`
                      : loadingPolicyAnalysis ? 'Analyzing…' : 'Not analyzed yet'}
                  </span>
                </span>
              </button>
            ) : (
              <p className="text-[13px] leading-5 text-zinc-400">
                Upload a policy PDF to extract its targets and see where it lands on the map.
              </p>
            )}
          </section>

          <section className="border-b border-zinc-800 p-4">
            <h2 className="mb-3 text-xs font-medium text-zinc-500">City snapshot{city ? ` · ${city}` : ''}</h2>
            <dl className="space-y-2.5">
              {metricRows.map(({ key, label, icon: Icon }) => {
                const v = getMetricValue(key);
                return (
                  <div key={key} className="flex items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 text-zinc-500" aria-hidden />
                    <dt className="flex-1 text-[13px] text-zinc-400">{label}</dt>
                    <dd className={`text-[13px] tabular-nums ${v === 'N/A' ? 'text-zinc-600' : 'font-medium text-zinc-100'}`}>
                      {loadingCityData ? (
                        <span className="block h-3 w-12 rounded bg-zinc-800 motion-safe:animate-pulse" aria-label="Loading" />
                      ) : v === 'N/A' ? '—' : v}
                    </dd>
                  </div>
                );
              })}
            </dl>
            {!loadingCityData && cityData?.source && cityData.source !== 'web_search' && (
              <p className="mt-3 text-xs leading-5 text-zinc-500">
                Model estimates, not live data. Add PARALLEL_API_KEY to the backend .env for web-sourced figures.
              </p>
            )}
          </section>

          <section className="p-4">
            <h2 className="mb-3 text-xs font-medium text-zinc-500">Simulation</h2>
            <label className="mb-1.5 block text-xs text-zinc-400" htmlFor="sim-focus">Focus</label>
            <select
              id="sim-focus"
              value={simulationFocus}
              onChange={(e) => setSimulationFocus(e.target.value)}
              className="mb-4 h-8 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-[13px] text-zinc-100 focus:border-zinc-500 focus:outline-none"
            >
              <option>Urban Traffic</option>
              <option>Infrastructure</option>
              <option>Housing</option>
              <option>Environmental Impact</option>
              <option>Zoning</option>
            </select>
            <span className="mb-1.5 block text-xs text-zinc-400" id="sim-perspective">Perspective</span>
            <div role="radiogroup" aria-labelledby="sim-perspective" className="mb-5 grid grid-cols-2 rounded-md border border-zinc-800 bg-zinc-900 p-0.5">
              {(['Macro', 'Micro'] as const).map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={perspectiveMode === m}
                  onClick={() => setPerspectiveMode(m)}
                  className={`h-7 rounded-[5px] text-[13px] transition-colors ${perspectiveMode === m ? 'bg-zinc-700 text-zinc-50' : 'text-zinc-400 hover:text-zinc-200'}`}
                >
                  {m}
                </button>
              ))}
            </div>
            <button
              onClick={startSimulation}
              disabled={!uploadedPolicyDoc || !!runningSimulation}
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-zinc-100 text-[13px] font-medium text-zinc-950 transition-[background-color,scale] duration-150 hover:bg-white enabled:active:scale-[0.96] disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
            >
              <Play className="h-3.5 w-3.5" aria-hidden />
              {runningSimulation ? 'Running simulation…' : 'Run simulation'}
            </button>
            {!uploadedPolicyDoc && <p className="mt-2 text-xs text-zinc-500">Needs a policy document first.</p>}
            <div className="mt-3">
              <ConsensusButton
                issue={policyAnalysis?.analysis?.policy_intent || (uploadedPolicyDoc ? `Policy document: ${uploadedPolicyDoc.name}` : '')}
                city={city}
                disabled={!uploadedPolicyDoc}
              />
            </div>
          </section>
        </aside>

        {/* Map work surface */}
        <main className="relative min-w-0 flex-1">
          <DynamicSimulationMap
            city={city}
            simulationData={simulationResults}
            messages={[]}
            simulationId={runningSimulation}
            is3D={is3D}
            onToggle3D={() => setIs3D(!is3D)}
            mapVisualization={mapVisualization}
          />

          {/* Upload pipeline progress */}
          {pipeline && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-zinc-950/70 animate-fade-in" role="status" aria-live="polite">
              <div className="w-[min(340px,calc(100%-2rem))] rounded-lg border border-zinc-800 bg-zinc-950 p-5 shadow-[0_16px_48px_rgba(0,0,0,0.6)] animate-rise-in">
                <h2 className="text-[13px] font-medium text-zinc-100">
                  {pipeline.error ? 'Processing stopped' : 'Processing policy document'}
                </h2>
                <p className="mt-1 truncate text-xs text-zinc-500">{pipeline.fileName}</p>
                <ol className="mt-4 space-y-2.5">
                  {PIPELINE_STEPS.map(({ key, label }) => {
                    const state = pipeline.steps[key];
                    return (
                      <li key={key} className="flex items-center gap-2.5 text-[13px]">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden>
                          {state === 'active' && <span className="h-3.5 w-3.5 rounded-full border-2 border-zinc-700 border-t-zinc-200 motion-safe:animate-spin" />}
                          {state === 'done' && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                          {state === 'error' && <X className="h-3.5 w-3.5 text-red-400" />}
                          {state === 'pending' && <span className="h-1.5 w-1.5 rounded-full bg-zinc-700" />}
                        </span>
                        <span className={state === 'pending' ? 'text-zinc-600' : state === 'error' ? 'text-red-300' : 'text-zinc-200'}>
                          {label}
                          <span className="sr-only">
                            {state === 'active' ? ' (in progress)' : state === 'done' ? ' (done)' : state === 'error' ? ' (failed)' : ' (waiting)'}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ol>
                {pipeline.error && (
                  <>
                    <p className="mt-4 text-xs leading-5 text-red-300">{pipeline.error}</p>
                    <button
                      onClick={() => setPipeline(null)}
                      className="mt-3 inline-flex h-8 items-center rounded-md border border-zinc-800 px-3 text-[13px] text-zinc-200 transition-colors hover:bg-zinc-900"
                    >
                      Dismiss
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Agent activity */}
          <div className="absolute bottom-10 left-4 z-20 w-[min(440px,calc(100%-2rem))] rounded-lg border border-zinc-800 bg-zinc-950/90 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
            <button
              onClick={() => setShowAgentStream(!showAgentStream)}
              aria-expanded={showAgentStream}
              className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${runningSimulation ? 'bg-emerald-400 animate-pulse' : agentThoughts.length ? 'bg-zinc-300' : 'bg-zinc-600'}`} aria-hidden />
              <span className="flex-1 text-[13px] font-medium text-zinc-200">Agent activity</span>
              <span className="text-xs tabular-nums text-zinc-500">
                {agentThoughts.length > 0 ? `${agentThoughts.length} updates` : 'Idle'}
              </span>
              <ChevronDown className={`h-3.5 w-3.5 text-zinc-500 transition-transform duration-200 ${showAgentStream ? '' : '-rotate-90'}`} aria-hidden />
            </button>
            {showAgentStream && (
              <div className="max-h-[220px] overflow-y-auto overscroll-contain border-t border-zinc-800 px-3 py-2">
                {agentThoughts.length > 0 ? (
                  <ol className="space-y-1.5">
                    {agentThoughts.slice(-20).map((thought, i) => (
                      <li key={i} className="animate-fade-in text-xs leading-5 text-zinc-400">
                        <span className="font-medium text-zinc-200">{thought.agent || 'System'}</span>{' '}
                        {thought.message || 'Processing…'}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="py-2 text-xs text-zinc-500">Agents report their reasoning here while a simulation runs.</p>
                )}
              </div>
            )}
          </div>

          {!showChat && (
            <button
              onClick={() => setShowChat(true)}
              className="absolute bottom-10 right-4 z-20 inline-flex h-9 items-center gap-2 rounded-md bg-zinc-100 px-3.5 text-[13px] font-medium text-zinc-950 shadow-[0_8px_24px_rgba(0,0,0,0.5)] transition-[background-color,scale] duration-150 hover:bg-white active:scale-[0.96]"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden /> Ask the map
            </button>
          )}
        </main>
      </div>

      {/* Map chat */}
      {showChat && (
        <section
          aria-label="Ask the map"
          className="fixed bottom-4 right-4 z-50 flex h-[min(560px,calc(100dvh-5rem))] w-[min(380px,calc(100vw-2rem))] origin-bottom-right animate-rise-in flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 shadow-[0_16px_48px_rgba(0,0,0,0.6)]"
        >
          <header className="flex items-center gap-3 border-b border-zinc-800 px-4 py-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-[13px] font-medium text-zinc-100">Ask the map</h3>
              <p className="text-xs text-zinc-500">Describe a change, like “show transit gaps downtown”.</p>
            </div>
            <button
              onClick={() => setShowChat(false)}
              aria-label="Close chat"
              className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
            {chatMessages.map((msg, i) => (
              <div key={i} className={`flex animate-fade-in ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-md px-3 py-2 text-[13px] leading-5 whitespace-pre-line ${
                    msg.role === 'user' ? 'bg-zinc-100 text-zinc-950' : 'border border-zinc-800 bg-zinc-900 text-zinc-200'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {chatLoading && <p className="text-xs text-zinc-500">Updating the map…</p>}
            <div ref={chatMessagesEndRef} />
          </div>

          <form
            className="flex gap-2 border-t border-zinc-800 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              handleChatSend();
            }}
          >
            <label htmlFor="map-chat-input" className="sr-only">Message</label>
            <input
              id="map-chat-input"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask for a map change"
              disabled={chatLoading}
              className="h-9 min-w-0 flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatLoading}
              aria-label="Send"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-zinc-100 text-zinc-950 transition-[background-color,scale] duration-150 hover:bg-white enabled:active:scale-[0.96] disabled:bg-zinc-800 disabled:text-zinc-500"
            >
              <Send className="h-4 w-4" aria-hidden />
            </button>
          </form>
        </section>
      )}

      {/* Simulation Stream Modal - Center Screen */}
      {showSimulationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 animate-fade-in">
          <div className="relative w-[90vw] max-w-[900px] h-[85vh] bg-zinc-950 border border-zinc-800 rounded-lg animate-rise-in shadow-[0_24px_64px_rgba(0,0,0,0.6)] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <span className="h-2 w-2 rounded-full bg-emerald-400 motion-safe:animate-pulse" aria-hidden />
                <div>
                  <h2 className="text-base font-medium text-zinc-100">Simulation</h2>
                  <p className="text-xs text-zinc-500">{simulationFocus}, {perspectiveMode.toLowerCase()} scale</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowSimulationModal(false);
                  setRunningSimulation(null);
                }}
                aria-label="Close" className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>

            {/* Progress Bar */}
            <div className="px-6 py-3 border-b border-zinc-800">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-zinc-400">{currentPhase || 'Starting…'}</span>
                <span className="text-zinc-300 text-xs tabular-nums">{Math.round(simulationProgress)}%</span>
              </div>
              <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-zinc-100 transition-[width] duration-300"
                  style={{ width: `${simulationProgress}%` }}
                ></div>
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 mb-6">
                {/* Metrics Cards */}
                {simulationMetrics && (
                  <>
                    <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-xs text-zinc-500 mb-1">Population</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{simulationMetrics.population?.toLocaleString() || 'N/A'}</div>
                    </div>
                    <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-xs text-zinc-500 mb-1">Housing Units</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{simulationMetrics.housing_units?.toLocaleString() || 'N/A'}</div>
                    </div>
                    <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-xs text-zinc-500 mb-1">Traffic Congestion</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{simulationMetrics.traffic_congestion?.toFixed(1) || 'N/A'}%</div>
                    </div>
                    <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-xs text-zinc-500 mb-1">GDP Growth</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{simulationMetrics.gdp_growth?.toFixed(2) || 'N/A'}%</div>
                    </div>
                    <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-xs text-zinc-500 mb-1">Affordability Index</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{simulationMetrics.affordability_index?.toFixed(0) || 'N/A'}/100</div>
                    </div>
                    <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-xs text-zinc-500 mb-1">Public Satisfaction</div>
                      <div className="text-xl font-medium tabular-nums text-zinc-100">{simulationMetrics.public_satisfaction?.toFixed(0) || 'N/A'}/100</div>
                    </div>
                  </>
                )}
              </div>

              {/* Agent activity */}
              <div className="mt-6">
                <h3 className="text-sm font-medium text-zinc-100 mb-4">Agent activity</h3>
                <div className="space-y-3 max-h-[300px] overflow-y-auto">
                  {simulationStream.length === 0 ? (
                    <div className="text-[13px] text-zinc-500 text-center py-8">
                      <div className="animate-spin w-5 h-5 border-2 border-zinc-700 border-t-zinc-200 rounded-full mx-auto mb-2"></div>
                      <div>Waiting for the first agent update…</div>
                    </div>
                  ) : (
                    simulationStream.map((update, index) => (
                      <div
                        key={index}
                        className="border-b border-zinc-800/70 py-3 animate-slide-in"
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-[13px] font-medium text-zinc-100">{update.agent || 'Agent'}</span>
                                                            <span className="text-xs text-zinc-500">{update.phase || 'Phase'}</span>
                            </div>
                            <div className="text-[13px] leading-5 text-zinc-400">{update.activity || update.message}</div>
                            {update.step && (
                              <div className="text-xs text-zinc-600 mt-1 tabular-nums">
                                Step {update.step} of {update.total_steps}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Final Summary */}
              {simulationSummary && (
                <div className="mt-6 rounded-md border border-zinc-800 bg-zinc-900 p-4">
                  <h3 className="text-sm font-medium text-zinc-100 mb-3">Summary</h3>
                  <p className="text-[13px] leading-6 text-zinc-300">{simulationSummary}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Policy analysis Modal - Full Screen Center */}
      {showPolicyAnalysis && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 animate-fade-in">
          <div className="relative w-[90vw] max-w-[800px] h-[80vh] bg-zinc-950 border border-zinc-800 rounded-lg animate-rise-in shadow-[0_24px_64px_rgba(0,0,0,0.6)] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                                <h2 className="text-base font-medium text-zinc-100">Policy analysis</h2>
              </div>
              <button
                onClick={() => setShowPolicyAnalysis(false)}
                aria-label="Close" className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-6 space-y-6">
              {loadingPolicyAnalysis ? (
                <div className="text-[13px] text-zinc-500 text-center py-12">
                  <div className="animate-spin w-5 h-5 border-2 border-zinc-700 border-t-zinc-200 rounded-full mx-auto mb-4"></div>
                  <div>Reading the policy document…</div>
                </div>
              ) : policyAnalysis?.status === 'success' && policyAnalysis?.analysis ? (
                <>
                  <div>
                    <h3 className="text-xs font-medium text-zinc-500 mb-2">Document</h3>
                    <div className="text-base font-medium text-zinc-100">{policyAnalysis.file_name || uploadedPolicyDoc?.name}</div>
                  </div>

                  {policyAnalysis.summary && (
                    <div>
                      <h3 className="text-xs font-medium text-zinc-500 mb-2">Summary</h3>
                      <div className="text-[13px] leading-6 text-zinc-300">{policyAnalysis.summary}</div>
                    </div>
                  )}

                  {policyAnalysis.analysis.policy_intent && (
                    <div>
                      <h3 className="text-xs font-medium text-zinc-500 mb-2">Intent</h3>
                      <div className="text-[13px] leading-6 text-zinc-300">{policyAnalysis.analysis.policy_intent}</div>
                    </div>
                  )}

                  {policyAnalysis.analysis.key_metrics && (
                    <div>
                      <h3 className="text-xs font-medium text-zinc-500 mb-4">Key figures</h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {policyAnalysis.analysis.key_metrics.housing_units && (
                          <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                            <div className="text-xs text-zinc-500 mb-1">Housing Units</div>
                            <div className="text-xl font-medium tabular-nums text-zinc-100">
                              {policyAnalysis.analysis.key_metrics.housing_units.toLocaleString()}
                            </div>
                          </div>
                        )}
                        {policyAnalysis.analysis.key_metrics.budget && (
                          <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                            <div className="text-xs text-zinc-500 mb-1">Budget</div>
                            <div className="text-xl font-medium tabular-nums text-zinc-100">
                              ${(policyAnalysis.analysis.key_metrics.budget / 1000000).toFixed(1)}M
                            </div>
                          </div>
                        )}
                        {policyAnalysis.analysis.key_metrics.population_impact && (
                          <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
                            <div className="text-xs text-zinc-500 mb-1">Population Impact</div>
                            <div className="text-xl font-medium tabular-nums text-zinc-100">
                              +{policyAnalysis.analysis.key_metrics.population_impact.toLocaleString()}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {policyAnalysis.analysis.impact_predictions && (
                    <div>
                      <h3 className="text-xs font-medium text-zinc-500 mb-3">Predicted impact</h3>
                      <div className="space-y-2">
                        {policyAnalysis.analysis.impact_predictions.traffic && (
                          <div className="rounded-md border border-zinc-800 p-3 text-[13px]">
                            <span className="font-medium text-zinc-100">Traffic:</span>
                            <span className="ml-2 text-zinc-400">{policyAnalysis.analysis.impact_predictions.traffic}</span>
                          </div>
                        )}
                        {policyAnalysis.analysis.impact_predictions.housing_affordability && (
                          <div className="rounded-md border border-zinc-800 p-3 text-[13px]">
                            <span className="font-medium text-zinc-100">Housing:</span>
                            <span className="ml-2 text-zinc-400">{policyAnalysis.analysis.impact_predictions.housing_affordability}</span>
                          </div>
                        )}
                        {policyAnalysis.analysis.impact_predictions.economic && (
                          <div className="rounded-md border border-zinc-800 p-3 text-[13px]">
                            <span className="font-medium text-zinc-100">Economic:</span>
                            <span className="ml-2 text-zinc-400">{policyAnalysis.analysis.impact_predictions.economic}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : uploadedPolicyDoc ? (
                <div className="text-[13px] text-zinc-500 text-center py-12">
                  {policyAnalysis?.message || 'No analysis for this document yet. Upload it again to retry.'}
                </div>
              ) : (
                <div className="text-[13px] text-zinc-500 text-center py-12">
                  Upload a policy PDF to see its analysis.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
