/**
 * Mock Policy Metrics Data (2026-2036)
 * 
 * NOTE: In production, these would be fetched from real APIs:
 * - GET /api/metrics/housing
 * - GET /api/metrics/environment
 * - GET /api/metrics/funding
 * - GET /api/metrics/equity
 * - etc.
 */

import { POLICY_TARGETS } from './policyConstants';

export interface YearlyMetrics {
  year: number;
  
  // Housing Production
  unitsBuilt: number;
  unitsBuiltCumulative: number;
  affordableUnits: number;
  affordableUnitsCumulative: number;
  transitPriorityUnits: number;
  neighborhoodCorridorUnits: number;
  
  // Pipeline Status
  submitted: number;
  inclusionaryCompliant: number;
  approved: number;
  underConstruction: number;
  occupied: number;
  
  // Redevelopment
  eastNewYorkAcres: number;
  eastNewYorkUnits: number;
  lowerEastSideAcres: number;
  lowerEastSideUnits: number;
  hudsonYardsAcres: number;
  hudsonYardsUnits: number;
  
  // Transportation
  commuteTimeChange: number; // percentage change
  emissionsChange: number; // percentage change
  bikeLanes: number; // miles
  smartCrosswalks: number;
  curbExtensions: number;
  
  // Affordability
  housingCostBurden: number; // percentage of median income
  
  // Environment
  leedGoldCompliance: number; // percentage
  solarRoofSqFt: number;
  greenRoofSqFt: number;
  totalRoofConversion: number; // percentage
  greenwayMiles: number;
  heatReduction: number; // degrees celsius
  
  // Funding
  budgetSpent: number;
  budgetRemaining: number;
  bondsUsed: number;
  stateGrantsUsed: number;
  privateUsed: number;
  federalUsed: number;
  gitcCreditsClaimed: number;
  gitcProjectsUsing: number;
  
  // Equity
  cetBuildings: number;
  cetUnitsProtected: number;
  ezoCompliance: number; // percentage
  tenantStabilityHouseholds: number;
  tenantStabilityFundDisbursed: number;
  tenantStabilityAvgRelief: number; // days
  
  // Infrastructure
  utilityUndergroundProgress: number; // percentage
  waterCapacityUsed: number; // percentage
  energyCapacityUsed: number; // percentage
  roadCapacityUsed: number; // percentage
  
  // Public Confidence
  publicConfidenceChange: number; // points change
}

export interface AgencyPerformance {
  division: string;
  kpi1: number;
  kpi2: number;
  kpi3: number;
  backlog: number;
  slaAdherence: number; // percentage
}

// Generate mock data for years 2026-2036
export const generateMockMetrics = (): YearlyMetrics[] => {
  const years: YearlyMetrics[] = [];
  const startYear = POLICY_TARGETS.START_YEAR;
  const endYear = POLICY_TARGETS.END_YEAR;
  
  for (let year = startYear; year <= endYear; year++) {
    const progress = (year - startYear) / (endYear - startYear);
    const yearIndex = year - startYear;
    
    // Housing grows with some variation
    const yearlyUnits = 7000 + Math.random() * 3000;
    const prevCumulative = yearIndex === 0 ? 0 : years[yearIndex - 1].unitsBuiltCumulative;
    
    years.push({
      year,
      
      // Housing Production
      unitsBuilt: Math.floor(yearlyUnits),
      unitsBuiltCumulative: Math.floor(prevCumulative + yearlyUnits),
      affordableUnits: Math.floor(yearlyUnits * 0.42), // slightly above 40%
      affordableUnitsCumulative: Math.floor((prevCumulative + yearlyUnits) * 0.42),
      transitPriorityUnits: Math.floor(yearlyUnits * 0.6),
      neighborhoodCorridorUnits: Math.floor(yearlyUnits * 0.4),
      
      // Pipeline Status
      submitted: Math.floor(9000 + progress * 3000),
      inclusionaryCompliant: Math.floor(7000 + progress * 2500),
      approved: Math.floor(6000 + progress * 2000),
      underConstruction: Math.floor(4500 + progress * 1500),
      occupied: Math.floor(prevCumulative + yearlyUnits),
      
      // Redevelopment
      eastNewYorkAcres: Math.floor(20 + progress * 50),
      eastNewYorkUnits: Math.floor(500 + progress * 3000),
      lowerEastSideAcres: Math.floor(15 + progress * 40),
      lowerEastSideUnits: Math.floor(400 + progress * 2500),
      hudsonYardsAcres: Math.floor(25 + progress * 60),
      hudsonYardsUnits: Math.floor(600 + progress * 3500),
      
      // Transportation
      commuteTimeChange: -progress * 15, // target: -15%
      emissionsChange: -progress * 22, // target: -22%
      bikeLanes: Math.floor(50 + progress * 150),
      smartCrosswalks: Math.floor(20 + progress * 80),
      curbExtensions: Math.floor(30 + progress * 120),
      
      // Affordability
      housingCostBurden: 35 - progress * 5, // start at 35%, target 30%
      
      // Environment
      leedGoldCompliance: 70 + progress * 25, // grow to 95%
      solarRoofSqFt: Math.floor(100000 + progress * 800000),
      greenRoofSqFt: Math.floor(50000 + progress * 1150000),
      totalRoofConversion: progress * 30, // target: 30% by 2033
      greenwayMiles: Math.floor(10 + progress * 50),
      heatReduction: progress * 3, // target: 3°C
      
      // Funding
      budgetSpent: POLICY_TARGETS.TOTAL_BUDGET * progress,
      budgetRemaining: POLICY_TARGETS.TOTAL_BUDGET * (1 - progress),
      bondsUsed: POLICY_TARGETS.TOTAL_BUDGET * progress * 0.40,
      stateGrantsUsed: POLICY_TARGETS.TOTAL_BUDGET * progress * 0.30,
      privateUsed: POLICY_TARGETS.TOTAL_BUDGET * progress * 0.20,
      federalUsed: POLICY_TARGETS.TOTAL_BUDGET * progress * 0.10,
      gitcCreditsClaimed: Math.floor(10 + progress * 90),
      gitcProjectsUsing: Math.floor(5 + progress * 45),
      
      // Equity
      cetBuildings: Math.floor(5 + progress * 40),
      cetUnitsProtected: Math.floor(200 + progress * 2800),
      ezoCompliance: 60 + progress * 35, // grow to 95%
      tenantStabilityHouseholds: Math.floor(100 + progress * 1400),
      tenantStabilityFundDisbursed: 1000000 + progress * 14000000,
      tenantStabilityAvgRelief: Math.floor(45 - progress * 15), // reduce from 45 to 30 days
      
      // Infrastructure
      utilityUndergroundProgress: Math.min(100, progress * 150), // complete by 2030
      waterCapacityUsed: 60 + progress * 25,
      energyCapacityUsed: 65 + progress * 20,
      roadCapacityUsed: 70 + progress * 15,
      
      // Public Confidence
      publicConfidenceChange: progress * 25, // target: +25 points
    });
  }
  
  return years;
};

export const mockMetrics = generateMockMetrics();

export const mockAgencyPerformance: AgencyPerformance[] = [
  {
    division: 'Planning & Zoning',
    kpi1: 87, // Approval Rate
    kpi2: 18, // Processing Time (days)
    kpi3: 92, // Compliance Rate
    backlog: 145,
    slaAdherence: 89,
  },
  {
    division: 'Infrastructure Coordination',
    kpi1: 78, // Capacity Utilization
    kpi2: 94, // Project Completion
    kpi3: 85, // Maintenance Score
    backlog: 23,
    slaAdherence: 91,
  },
  {
    division: 'Housing Equity',
    kpi1: 42, // Affordable Units (% of target)
    kpi2: 88, // Tenant Stability
    kpi3: 76, // EZO Compliance
    backlog: 67,
    slaAdherence: 82,
  },
  {
    division: 'Sustainability Task Force',
    kpi1: 83, // LEED Compliance
    kpi2: 28, // Roof Conversion (% of target)
    kpi3: 68, // Emissions Reduction (% of target)
    backlog: 34,
    slaAdherence: 86,
  },
  {
    division: 'Data & Simulation Unit',
    kpi1: 95, // Model Accuracy
    kpi2: 97, // Report Timeliness
    kpi3: 93, // Data Quality
    backlog: 8,
    slaAdherence: 96,
  },
];

// Map visualization mock data
export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  status: 'planned' | 'approved' | 'under-construction' | 'occupied';
  units: number;
  name: string;
}

export const mockMapPins: MapPin[] = [
  { id: '1', lat: 40.7540, lng: -74.0020, status: 'occupied', units: 150, name: 'Hudson Yards Housing' },
  { id: '2', lat: 40.7616, lng: -73.9930, status: 'under-construction', units: 200, name: 'Midtown West Towers' },
  { id: '3', lat: 40.7150, lng: -73.9843, status: 'approved', units: 120, name: 'Lower East Side Development' },
  { id: '4', lat: 40.7957, lng: -73.9389, status: 'planned', units: 180, name: 'East Harlem Commons' },
  { id: '5', lat: 40.8089, lng: -73.9229, status: 'occupied', units: 90, name: 'Mott Haven Affordable' },
];
