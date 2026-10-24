/**
 * Policy Constants from Urban Planning Document
 * These are the target metrics extracted from the policy PDF
 */

export const POLICY_TARGETS = {
  // Housing Targets
  TOTAL_HOUSING_UNITS: 95000, // Build by 2036
  AFFORDABLE_UNITS: 38000, // At least 40% permanently affordable
  AFFORDABLE_PERCENTAGE: 40,

  // Transportation Targets
  COMMUTE_TIME_REDUCTION: 15, // Reduce avg commute times by 15%
  EMISSIONS_REDUCTION: 22, // Reduce commuter emissions by 22%

  // Affordability Target
  HOUSING_COST_BURDEN: 30, // Keep ≤30% of median income

  // Environmental Targets
  ROOF_CONVERSION_PERCENTAGE: 30, // 30% of city roof area to solar/green by 2033
  GREEN_ROOF_SQ_FT: 1200000, // 1.2M sq ft green roof by 2036
  ROOF_CONVERSION_YEAR: 2033,

  // Funding
  INNOVATION_FUND: 250000000, // $250M Modular Housing Innovation Fund
  TOTAL_BUDGET: 5400000000, // $5.4B (2026–2036)
  BUDGET_MIX: {
    bonds: 40,
    state_grants: 30,
    private: 20,
    federal: 10,
  },

  // Infrastructure
  UTILITY_UNDERGROUND_YEAR: 2030, // Utilities undergrounded in new districts by 2030
  LEED_GOLD_THRESHOLD: 50, // Projects >50 units must be LEED Gold

  // Public Confidence
  PUBLIC_CONFIDENCE_TARGET: 25, // +25 points by 2036

  // Density Standards
  TRANSIT_PRIORITY_DENSITY: 45, // units per acre
  NEIGHBORHOOD_CORRIDORS_DENSITY: 25, // units per acre

  // Equity Requirements
  EZO_REQUIREMENT: 25, // 25% below 60% AMI in redlined areas

  // Urban Cooling
  COOLING_TARGET: 3, // 3°C heat reduction target

  // Timeline
  START_YEAR: 2026,
  END_YEAR: 2036,
} as const;

export const AGENCY_DIVISIONS = [
  {
    name: 'Planning & Zoning',
    description: 'Manages zoning regulations and development approvals',
    kpis: ['Approval Rate', 'Processing Time', 'Compliance Rate'],
  },
  {
    name: 'Infrastructure Coordination',
    description: 'Oversees utility and infrastructure development',
    kpis: ['Capacity Utilization', 'Project Completion', 'Maintenance Score'],
  },
  {
    name: 'Housing Equity',
    description: 'Ensures affordable housing targets and tenant protection',
    kpis: ['Affordable Units', 'Tenant Stability', 'EZO Compliance'],
  },
  {
    name: 'Sustainability Task Force',
    description: 'Drives environmental and green building initiatives',
    kpis: ['LEED Compliance', 'Roof Conversion', 'Emissions Reduction'],
  },
  {
    name: 'Data & Simulation Unit',
    description: 'Provides analytics and policy impact modeling',
    kpis: ['Model Accuracy', 'Report Timeliness', 'Data Quality'],
  },
] as const;

export const REDEVELOPMENT_AREAS = [
  'East New York',
  'Lower East Side',
  'Hudson Yards',
] as const;
