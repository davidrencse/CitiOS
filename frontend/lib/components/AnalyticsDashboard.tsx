/**
 * Compact Analytics Dashboard
 * Optimized to show maximum information on screen
 * Fetches real data from uploaded policy documents when available
 */

'use client';

import { useState, useEffect } from 'react';
import { ArrowLeft, TrendingUp, TrendingDown, Home, Building2, Leaf, DollarSign, Users, Activity, MapPin, Sliders, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { mockAgencyPerformance, YearlyMetrics } from '../data/mockPolicyMetrics';
import { POLICY_TARGETS } from '../data/policyConstants';
import { fetchPolicyMetrics, transformPolicyMetricsToYearly, PolicyMetricsResponse } from '../services/policyMetricsService';
import { 
  LineChart, Line, BarChart, Bar, AreaChart, Area, RadarChart, Radar, PolarGrid, 
  PolarAngleAxis, PolarRadiusAxis, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, 
  Tooltip, Legend, ResponsiveContainer 
} from 'recharts';

export function AnalyticsDashboard() {
  // Data state
  const [metricsData, setMetricsData] = useState<YearlyMetrics[]>([]);
  const [policyInfo, setPolicyInfo] = useState<PolicyMetricsResponse | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isRealData, setIsRealData] = useState(false);
  
  const currentYear = new Date().getFullYear();
  const currentMetrics = metricsData.find(m => m.year === currentYear) || metricsData[0];
  const allYearsData = metricsData;
  
  // Check if we have any data to display
  const hasNoData = !isLoadingData && metricsData.length === 0;
  const hasValidData = !isLoadingData && metricsData.length > 0 && currentMetrics;
  
  // Fetch real data on component mount
  useEffect(() => {
    loadPolicyData();
  }, []);
  
  const loadPolicyData = async () => {
    setIsLoadingData(true);
    try {
      const policyMetrics = await fetchPolicyMetrics();
      
      if (policyMetrics.has_data && policyMetrics.status === 'success') {
        // Real data available from uploaded documents
        const transformedData = transformPolicyMetricsToYearly(policyMetrics);
        
        if (transformedData) {
          setMetricsData(transformedData);
          setPolicyInfo(policyMetrics);
          setIsRealData(true);
          console.log('✅ Loaded real policy data from uploaded documents');
        } else {
          // No data - transformation failed
          setMetricsData([]);
          setIsRealData(false);
          console.log('❌ Data transformation failed');
        }
      } else {
        // No documents uploaded - clear data
        setMetricsData([]);
        setIsRealData(false);
        console.log('� No policy documents uploaded yet');
      }
    } catch (error) {
      console.error('Error loading policy data:', error);
      setMetricsData([]);
      setIsRealData(false);
    } finally {
      setIsLoadingData(false);
    }
  };

  const [densityMultiplier, setDensityMultiplier] = useState(1.0);
  const [affordabilityMultiplier, setAffordabilityMultiplier] = useState(1.0);

  const projectedUnits = Math.floor(POLICY_TARGETS.TOTAL_HOUSING_UNITS * densityMultiplier);
  const projectedAffordable = Math.floor(projectedUnits * 0.4 * affordabilityMultiplier);
  const projectedEmissions = -22 * (1 + (densityMultiplier - 1) * 0.3);
  const projectedCommute = -15 * (1 + (densityMultiplier - 1) * 0.2);

  const formatCurrency = (value: number) => {
    if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
    if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
    if (value >= 1e3) return `$${(value / 1e3).toFixed(0)}K`;
    return `$${value}`;
  };

  const formatNumber = (value: number) => {
    if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
    if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
    return value.toFixed(0);
  };

  // Compact KPI Card
  const KPICard = ({ title, current, target, unit = '', icon: Icon, color = 'blue', inverse = false }: any) => {
    const percentage = (current / target) * 100;
    const isOnTrack = inverse ? current <= target : current >= target * 0.7;
    
    return (
      <div className="bg-gray-900/80 border border-gray-700 rounded-lg p-2 hover:border-gray-600 transition">
        <div className="flex items-center justify-between mb-1">
          <div className={`p-1 rounded bg-${color}-500/20`}>
            <Icon className={`w-3 h-3 text-${color}-400`} />
          </div>
          <div className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
            isOnTrack ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'
          }`}>
            {percentage.toFixed(0)}%
          </div>
        </div>
        <h3 className="text-gray-400 text-[10px] font-medium mb-1 truncate">{title}</h3>
        <div className="flex items-baseline gap-1 mb-1">
          <span className="text-lg font-bold text-white">
            {typeof current === 'number' ? formatNumber(current) : current}
          </span>
          <span className="text-gray-500 text-[9px]">/{formatNumber(target)}{unit}</span>
        </div>
        <div className="bg-gray-800 rounded-full h-1 overflow-hidden">
          <div 
            className={`h-full ${isOnTrack ? 'bg-green-500' : 'bg-yellow-500'}`}
            style={{ width: `${Math.min(percentage, 100)}%` }}
          />
        </div>
      </div>
    );
  };

  // Loading state
  if (isLoadingData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950 flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="w-12 h-12 text-blue-400 animate-spin mx-auto mb-4" />
          <h2 className="text-xl font-bold text-white mb-2">Loading Analytics</h2>
          <p className="text-gray-400">Fetching policy metrics from uploaded documents...</p>
        </div>
      </div>
    );
  }

  // If no data, show upload prompt
  if (hasNoData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950">
        {/* Header */}
        <div className="border-b border-gray-800 bg-gray-900/50 backdrop-blur-xl">
          <div className="max-w-[2000px] mx-auto px-3 py-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link href="/simulations" className="p-1 hover:bg-gray-800 rounded transition">
                  <ArrowLeft className="w-4 h-4 text-gray-400" />
                </Link>
                <div>
                  <h1 className="text-sm font-bold text-white">Policy Analytics Dashboard</h1>
                  <p className="text-[10px] text-gray-400">Awaiting Policy Document</p>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                <div className="px-2 py-1 rounded border bg-yellow-500/20 border-yellow-500/30 text-yellow-400 text-[10px] font-semibold">
                  ⚠️ No Data
                </div>
                
                <button
                  onClick={loadPolicyData}
                  disabled={isLoadingData}
                  className="p-1 hover:bg-gray-800 rounded transition disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Refresh data"
                >
                  <RefreshCw className={`w-4 h-4 text-gray-400 ${isLoadingData ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Empty State */}
        <div className="flex items-center justify-center min-h-[calc(100vh-60px)] p-8">
          <div className="max-w-2xl w-full text-center">
            <div className="mb-6 flex justify-center">
              <div className="p-6 bg-gray-800/50 rounded-full border-2 border-dashed border-gray-700">
                <Building2 className="w-16 h-16 text-gray-600" />
              </div>
            </div>
            
            <h2 className="text-2xl font-bold text-white mb-3">
              No Policy Document Uploaded
            </h2>
            
            <p className="text-gray-400 mb-6 text-lg">
              Upload a policy document on the Simulations page to view detailed analytics, 
              metrics, and projections extracted from your PDF.
            </p>
            
            <div className="bg-gray-800/30 border border-gray-700 rounded-lg p-6 mb-8">
              <h3 className="text-sm font-semibold text-white mb-3 flex items-center justify-center gap-2">
                <Activity className="w-4 h-4 text-blue-400" />
                How to Get Started
              </h3>
              <ol className="text-left text-sm text-gray-300 space-y-2">
                <li className="flex items-start gap-2">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-500/20 text-blue-400 rounded-full flex items-center justify-center text-xs font-bold">1</span>
                  <span>Go to the <strong className="text-white">Simulations</strong> page</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-500/20 text-blue-400 rounded-full flex items-center justify-center text-xs font-bold">2</span>
                  <span>Click the <strong className="text-white">"Create Policy"</strong> button</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-500/20 text-blue-400 rounded-full flex items-center justify-center text-xs font-bold">3</span>
                  <span>Upload your urban planning policy document (PDF)</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-500/20 text-blue-400 rounded-full flex items-center justify-center text-xs font-bold">4</span>
                  <span>Wait for the AI to analyze and extract metrics</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex-shrink-0 w-6 h-6 bg-blue-500/20 text-blue-400 rounded-full flex items-center justify-center text-xs font-bold">5</span>
                  <span>Return here to view your analytics dashboard</span>
                </li>
              </ol>
            </div>
            
            <div className="flex gap-3 justify-center">
              <Link
                href="/simulations"
                className="px-6 py-3 bg-gradient-to-r from-blue-600 to-purple-600 text-white font-semibold rounded-lg hover:from-blue-700 hover:to-purple-700 transition flex items-center gap-2"
              >
                <Building2 className="w-5 h-5" />
                Go to Simulations
              </Link>
              
              <button
                onClick={loadPolicyData}
                className="px-6 py-3 bg-gray-800 text-gray-300 font-semibold rounded-lg hover:bg-gray-700 transition flex items-center gap-2"
              >
                <RefreshCw className="w-5 h-5" />
                Check Again
              </button>
            </div>
            
            <div className="mt-8 p-4 bg-blue-500/10 border border-blue-500/20 rounded-lg">
              <p className="text-xs text-blue-300">
                <strong>💡 Tip:</strong> The AI will extract housing units, budget, timeline, 
                zoning changes, and impact predictions from your policy document automatically.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950 overflow-y-auto">
      {/* Compact Header */}
      <div className="border-b border-gray-800 bg-gray-900/50 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-[2000px] mx-auto px-3 py-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Link href="/simulations" className="p-1 hover:bg-gray-800 rounded transition">
                <ArrowLeft className="w-4 h-4 text-gray-400" />
              </Link>
              <div>
                <h1 className="text-sm font-bold text-white">Policy Analytics Dashboard</h1>
                <p className="text-[10px] text-gray-400">
                  {isRealData && policyInfo?.target_city 
                    ? `${policyInfo.target_city} • 2036 Targets` 
                    : '2036 Targets Progress'}
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-2">
              {/* Data Source Indicator */}
              <div className="px-2 py-1 rounded border text-[10px] font-semibold bg-green-500/20 border-green-500/30 text-green-400">
                {isLoadingData ? (
                  <span>Loading...</span>
                ) : (
                  <span>📄 From Uploaded PDF</span>
                )}
              </div>
              
              {/* Refresh Button */}
              <button
                onClick={loadPolicyData}
                disabled={isLoadingData}
                className="p-1 hover:bg-gray-800 rounded transition disabled:opacity-50 disabled:cursor-not-allowed"
                title="Refresh data"
              >
                <RefreshCw className={`w-4 h-4 text-gray-400 ${isLoadingData ? 'animate-spin' : ''}`} />
              </button>
              
              {/* Current Year */}
              <div className="px-2 py-1 bg-blue-500/20 border border-blue-500/30 rounded">
                <span className="text-blue-400 text-[10px] font-semibold">Year: {currentYear}</span>
              </div>
            </div>
          </div>
          
          {/* Policy Info Banner (if real data) */}
          {isRealData && policyInfo?.policy_intent && (
            <div className="mt-1 px-2 py-1 bg-indigo-500/10 border border-indigo-500/20 rounded text-[10px] text-indigo-300">
              <span className="font-semibold">Policy: </span>{policyInfo.policy_intent}
            </div>
          )}
        </div>
      </div>

      <div className="max-w-[2000px] mx-auto px-3 py-3">
        {/* KPI Cards - Compact 4 columns */}
        {hasValidData && currentMetrics && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-3">
            <KPICard title="Housing Units" current={currentMetrics.unitsBuiltCumulative} target={POLICY_TARGETS.TOTAL_HOUSING_UNITS} icon={Building2} color="blue" />
            <KPICard title="Affordable Units" current={currentMetrics.affordableUnitsCumulative} target={POLICY_TARGETS.AFFORDABLE_UNITS} icon={Home} color="purple" />
            <KPICard title="Cost Burden" current={currentMetrics.housingCostBurden} target={POLICY_TARGETS.HOUSING_COST_BURDEN} unit="%" icon={DollarSign} color="yellow" inverse={true} />
            <KPICard title="Transit Priority" current={currentMetrics.transitPriorityUnits} target={POLICY_TARGETS.TOTAL_HOUSING_UNITS * 0.6} icon={Activity} color="indigo" />
          </div>
        )}

        {/* Main Grid - 3 columns on large screens */}
        {hasValidData && currentMetrics && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
          {/* Column 1: Housing & Redevelopment */}
          <div className="space-y-2">
            {/* Housing Production */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h2 className="text-xs font-bold text-white mb-2 flex items-center gap-1">
                <Building2 className="w-3 h-3 text-blue-400" />
                Housing Production
              </h2>
              <ResponsiveContainer width="100%" height={140}>
                <LineChart data={allYearsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="year" stroke="#9CA3AF" tick={{fontSize: 10}} />
                  <YAxis stroke="#9CA3AF" tick={{fontSize: 10}} />
                  <Tooltip contentStyle={{ backgroundColor: '#1F2937', border: '1px solid #374151', fontSize: 10 }} />
                  <Line type="monotone" dataKey="unitsBuilt" stroke="#3B82F6" strokeWidth={2} name="Units" dot={false} />
                  <Line type="monotone" dataKey={() => POLICY_TARGETS.TOTAL_HOUSING_UNITS / 11} stroke="#EF4444" strokeDasharray="5 5" name="Target" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </section>

            {/* Pipeline Funnel */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h3 className="text-xs font-bold text-white mb-2">Development Pipeline</h3>
              <div className="space-y-1">
                {[
                  { label: 'Submitted', value: currentMetrics.submitted, color: 'bg-blue-500' },
                  { label: 'Compliant', value: currentMetrics.inclusionaryCompliant, color: 'bg-indigo-500' },
                  { label: 'Approved', value: currentMetrics.approved, color: 'bg-purple-500' },
                  { label: 'Construction', value: currentMetrics.underConstruction, color: 'bg-pink-500' },
                  { label: 'Occupied', value: currentMetrics.occupied, color: 'bg-green-500' },
                ].map((stage, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-[9px] text-gray-400 w-20">{stage.label}</span>
                    <div className="flex-1 bg-gray-800 rounded-full h-5 overflow-hidden">
                      <div 
                        className={`${stage.color} h-full flex items-center px-2 text-white text-[10px] font-bold`}
                        style={{ width: `${(stage.value / currentMetrics.submitted) * 100}%` }}
                      >
                        {formatNumber(stage.value)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Redevelopment */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h2 className="text-xs font-bold text-white mb-2 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-orange-400" />
                Redevelopment Areas
              </h2>
              <ResponsiveContainer width="100%" height={120}>
                <AreaChart data={allYearsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="year" stroke="#9CA3AF" tick={{fontSize: 10}} />
                  <YAxis stroke="#9CA3AF" tick={{fontSize: 10}} />
                  <Tooltip contentStyle={{ backgroundColor: '#1F2937', fontSize: 10 }} />
                  <Area type="monotone" dataKey="bayviewUnits" stackId="1" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.6} name="Bayview" />
                  <Area type="monotone" dataKey="potreroUnits" stackId="1" stroke="#EF4444" fill="#EF4444" fillOpacity={0.6} name="Potrero" />
                  <Area type="monotone" dataKey="somaUnits" stackId="1" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.6} name="SoMa" />
                </AreaChart>
              </ResponsiveContainer>
            </section>
          </div>

          {/* Column 2: Infrastructure & Environment */}
          <div className="space-y-2">
            {/* Infrastructure */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h2 className="text-xs font-bold text-white mb-2 flex items-center gap-1">
                <Activity className="w-3 h-3 text-green-400" />
                Infrastructure
              </h2>
              <ResponsiveContainer width="100%" height={120}>
                <RadarChart data={[
                  { subject: 'Water', A: currentMetrics.waterCapacityUsed, fullMark: 100 },
                  { subject: 'Energy', A: currentMetrics.energyCapacityUsed, fullMark: 100 },
                  { subject: 'Roads', A: currentMetrics.roadCapacityUsed, fullMark: 100 },
                ]}>
                  <PolarGrid stroke="#374151" />
                  <PolarAngleAxis dataKey="subject" stroke="#9CA3AF" tick={{fontSize: 10}} />
                  <PolarRadiusAxis stroke="#9CA3AF" tick={{fontSize: 10}} />
                  <Radar name="Usage %" dataKey="A" stroke="#10B981" fill="#10B981" fillOpacity={0.6} />
                </RadarChart>
              </ResponsiveContainer>
              <div className="grid grid-cols-3 gap-1 mt-2">
                <div className="bg-gray-800/50 rounded p-1 text-center">
                  <p className="text-sm font-bold text-white">{currentMetrics.bikeLanes}</p>
                  <p className="text-[8px] text-gray-400">Bike Mi</p>
                </div>
                <div className="bg-gray-800/50 rounded p-1 text-center">
                  <p className="text-sm font-bold text-white">{currentMetrics.smartCrosswalks}</p>
                  <p className="text-[8px] text-gray-400">X-walks</p>
                </div>
                <div className="bg-gray-800/50 rounded p-1 text-center">
                  <p className="text-sm font-bold text-white">{currentMetrics.curbExtensions}</p>
                  <p className="text-[8px] text-gray-400">Curbs</p>
                </div>
              </div>
            </section>

            {/* Environment */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h2 className="text-xs font-bold text-white mb-2 flex items-center gap-1">
                <Leaf className="w-3 h-3 text-green-400" />
                Environment
              </h2>
              <div className="space-y-2">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[10px] text-gray-400">LEED Gold</span>
                    <span className="text-[10px] font-bold text-white">{currentMetrics.leedGoldCompliance.toFixed(0)}%</span>
                  </div>
                  <div className="bg-gray-800 rounded-full h-2 overflow-hidden">
                    <div className="bg-gradient-to-r from-green-600 to-emerald-400 h-full" style={{ width: `${currentMetrics.leedGoldCompliance}%` }} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <div className="bg-gray-800/50 rounded p-1.5">
                    <p className="text-[9px] text-gray-400 mb-0.5">Solar Roof</p>
                    <p className="text-sm font-bold text-yellow-400">{formatNumber(currentMetrics.solarRoofSqFt)}</p>
                  </div>
                  <div className="bg-gray-800/50 rounded p-1.5">
                    <p className="text-[9px] text-gray-400 mb-0.5">Green Roof</p>
                    <p className="text-sm font-bold text-green-400">{formatNumber(currentMetrics.greenRoofSqFt)}</p>
                  </div>
                </div>
                <div className="bg-gray-800/50 rounded p-2 text-center">
                  <p className="text-xl font-bold text-white mb-1">{currentMetrics.greenwayMiles} mi</p>
                  <p className="text-[9px] text-gray-400">Greenway Corridors</p>
                  <div className="flex items-center justify-center gap-1 mt-1">
                    <div className="flex-1 bg-gray-800 rounded-full h-1.5 overflow-hidden">
                      <div className="bg-green-500 h-full" style={{ width: `${(currentMetrics.heatReduction / 3) * 100}%` }} />
                    </div>
                    <span className="text-[10px] font-bold text-green-400">{currentMetrics.heatReduction.toFixed(1)}°C</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Equity */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h2 className="text-xs font-bold text-white mb-2 flex items-center gap-1">
                <Users className="w-3 h-3 text-purple-400" />
                Equity & Stability
              </h2>
              <div className="grid grid-cols-2 gap-1">
                <div className="bg-gray-800/50 rounded p-1.5">
                  <p className="text-[9px] text-gray-400 mb-0.5">CET Buildings</p>
                  <p className="text-lg font-bold text-white">{currentMetrics.cetBuildings}</p>
                  <p className="text-[8px] text-green-400">{formatNumber(currentMetrics.cetUnitsProtected)} units</p>
                </div>
                <div className="bg-gray-800/50 rounded p-1.5">
                  <p className="text-[9px] text-gray-400 mb-0.5">EZO Comply</p>
                  <p className="text-lg font-bold text-white">{currentMetrics.ezoCompliance.toFixed(0)}%</p>
                </div>
                <div className="bg-gray-800/50 rounded p-1.5">
                  <p className="text-[9px] text-gray-400 mb-0.5">Households</p>
                  <p className="text-lg font-bold text-white">{formatNumber(currentMetrics.tenantStabilityHouseholds)}</p>
                  <p className="text-[8px] text-green-400">{formatCurrency(currentMetrics.tenantStabilityFundDisbursed)}</p>
                </div>
                <div className="bg-gray-800/50 rounded p-1.5">
                  <p className="text-[9px] text-gray-400 mb-0.5">Avg Relief</p>
                  <p className="text-lg font-bold text-white">{currentMetrics.tenantStabilityAvgRelief}d</p>
                </div>
              </div>
            </section>
          </div>

          {/* Column 3: Finance, Agency, Simulation */}
          <div className="space-y-2">
            {/* Funding */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h2 className="text-xs font-bold text-white mb-2 flex items-center gap-1">
                <DollarSign className="w-3 h-3 text-yellow-400" />
                Funding
              </h2>
              <ResponsiveContainer width="100%" height={100}>
                <AreaChart data={allYearsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="year" stroke="#9CA3AF" tick={{fontSize: 10}} />
                  <YAxis stroke="#9CA3AF" tick={{fontSize: 10}} tickFormatter={(value) => formatCurrency(value)} />
                  <Tooltip contentStyle={{ backgroundColor: '#1F2937', fontSize: 10 }} formatter={(value: any) => formatCurrency(value)} />
                  <Area type="monotone" dataKey="budgetSpent" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.6} name="Spent" />
                </AreaChart>
              </ResponsiveContainer>
              <ResponsiveContainer width="100%" height={100}>
                <PieChart>
                  <Pie
                    data={[
                      { name: 'Bonds', value: currentMetrics.bondsUsed },
                      { name: 'State', value: currentMetrics.stateGrantsUsed },
                      { name: 'Private', value: currentMetrics.privateUsed },
                      { name: 'Federal', value: currentMetrics.federalUsed },
                    ]}
                    cx="50%" cy="50%"
                    labelLine={false}
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                    outerRadius={40}
                    dataKey="value"
                  >
                    <Cell fill="#3B82F6" />
                    <Cell fill="#8B5CF6" />
                    <Cell fill="#EC4899" />
                    <Cell fill="#10B981" />
                  </Pie>
                  <Tooltip formatter={(value: any) => formatCurrency(value)} contentStyle={{fontSize: 10}} />
                </PieChart>
              </ResponsiveContainer>
            </section>

            {/* Agency Performance */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h2 className="text-xs font-bold text-white mb-2 flex items-center gap-1">
                <Activity className="w-3 h-3 text-indigo-400" />
                Agency Performance
              </h2>
              <div className="space-y-1">
                {mockAgencyPerformance.map((agency, idx) => (
                  <div key={idx} className="flex items-center justify-between text-[10px] hover:bg-gray-800/30 p-1 rounded">
                    <span className="text-gray-400 truncate flex-1">{agency.division.split(' ')[0]}</span>
                    <div className="flex gap-1">
                      <span className={`px-1 rounded font-bold ${agency.kpi1 >= 80 ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                        {agency.kpi1}
                      </span>
                      <span className={`px-1 rounded font-bold ${agency.kpi2 >= 80 ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                        {agency.kpi2}
                      </span>
                      <span className={`px-1 rounded font-bold ${agency.slaAdherence >= 90 ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                        {agency.slaAdherence}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* What-If Simulation */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h3 className="text-xs font-bold text-white mb-2 flex items-center gap-1">
                <Sliders className="w-3 h-3" />
                What-If Modeling
              </h3>
              <div className="space-y-2">
                <div>
                  <label className="text-[9px] text-gray-400 block mb-0.5">
                    Density: <span className="text-white font-bold">{densityMultiplier.toFixed(2)}x</span>
                  </label>
                  <input
                    type="range" min="0.5" max="2.0" step="0.1" value={densityMultiplier}
                    onChange={(e) => setDensityMultiplier(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-gray-700 rounded-lg cursor-pointer"
                  />
                </div>
                <div>
                  <label className="text-[9px] text-gray-400 block mb-0.5">
                    Affordability: <span className="text-white font-bold">{affordabilityMultiplier.toFixed(2)}x</span>
                  </label>
                  <input
                    type="range" min="0.5" max="1.5" step="0.1" value={affordabilityMultiplier}
                    onChange={(e) => setAffordabilityMultiplier(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-gray-700 rounded-lg cursor-pointer"
                  />
                </div>
                <div className="border-t border-gray-700 pt-1 space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Total Units:</span>
                    <span className="font-bold text-white">{formatNumber(projectedUnits)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Affordable:</span>
                    <span className="font-bold text-purple-400">{formatNumber(projectedAffordable)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Emissions:</span>
                    <span className="font-bold text-green-400">{projectedEmissions.toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Commute:</span>
                    <span className="font-bold text-blue-400">{projectedCommute.toFixed(1)}%</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Timeline */}
            <section className="bg-gray-900/80 border border-gray-700 rounded-lg p-2">
              <h2 className="text-xs font-bold text-white mb-2">Milestones</h2>
              <div className="relative">
                <div className="absolute top-3 left-0 right-0 h-0.5 bg-gray-700" />
                <div className="relative flex justify-between">
                  {[
                    { year: 2026, label: 'Launch', color: 'bg-blue-500' },
                    { year: 2030, label: 'Underground', color: 'bg-yellow-500' },
                    { year: 2033, label: 'Roofs', color: 'bg-green-500' },
                    { year: 2036, label: 'Target', color: 'bg-purple-500' },
                  ].map((milestone, idx) => (
                    <div key={idx} className="flex flex-col items-center">
                      <div className={`w-6 h-6 rounded-full ${milestone.color} flex items-center justify-center text-white font-bold text-[9px] shadow-lg relative z-10`}>
                        {milestone.year.toString().slice(2)}
                      </div>
                      <p className="text-[8px] text-gray-400 text-center mt-0.5 max-w-[60px]">{milestone.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
