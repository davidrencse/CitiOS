# Analytics Dashboard - Real Data Integration

## Overview

The Analytics Dashboard now dynamically fetches real policy metrics from uploaded documents using the backend's policy analysis agent. It automatically switches between **real data** (from uploaded PDFs) and **demo data** (mock metrics) depending on availability.

## Architecture

```
┌─────────────────────┐
│  User Uploads PDF   │
│  (SimulationsPage)  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────────────────────────┐
│  Backend: /upload → policy_analysis     │
│  • Gemini AI extracts structured data   │
│  • Caches: housing units, budget, etc.  │
└──────────┬──────────────────────────────┘
           │
           ▼
┌─────────────────────────────────────────┐
│  Backend: GET /policy-metrics           │
│  • Returns: targets, timeline, intent   │
│  • Format: JSON compatible with UI      │
└──────────┬──────────────────────────────┘
           │
           ▼
┌─────────────────────────────────────────┐
│  Frontend: policyMetricsService.ts      │
│  • Fetches from /policy-metrics         │
│  • Transforms to YearlyMetrics[]        │
│  • Generates yearly projections         │
└──────────┬──────────────────────────────┘
           │
           ▼
┌─────────────────────────────────────────┐
│  Analytics Dashboard Component          │
│  • useEffect: loadPolicyData()          │
│  • If real data: shows extracted values │
│  • If no data: falls back to mock data  │
│  • Indicator: "📄 Real Data" badge      │
└─────────────────────────────────────────┘
```

## Files Changed

### Backend

**`backend/main.py`**
- Added new endpoint: `GET /policy-metrics`
- Integrates with `policy_analysis_agent.py`
- Returns structured metrics in analytics-compatible format
- Uses caching for performance

**Key Response Format:**
```json
{
  "status": "success",
  "has_data": true,
  "source": "uploaded_document",
  "policy_intent": "Build 95,000 housing units by 2036...",
  "target_city": "San Francisco",
  "timeline": "2026-2036",
  "targets": {
    "housing_units": 95000,
    "affordable_units": 38000,
    "budget": 5400000000
  },
  "zoning_changes": [...],
  "infrastructure_projects": [...]
}
```

### Frontend

**`frontend/lib/services/policyMetricsService.ts`** (NEW)
- `fetchPolicyMetrics()`: Fetches data from backend
- `transformPolicyMetricsToYearly()`: Converts to dashboard format
- `hasRealPolicyData()`: Checks if real data exists
- Generates yearly projections with realistic growth curves

**`frontend/lib/components/AnalyticsDashboard.tsx`** (UPDATED)
- Added `useEffect` hook to fetch data on mount
- State management: `metricsData`, `policyInfo`, `isRealData`
- Visual indicators: "📄 Real Data" vs "📊 Demo Data" badges
- Refresh button to manually reload data
- Policy intent banner when real data is loaded
- Falls back gracefully to mock data if backend unavailable

## How It Works

### 1. Data Flow - With Uploaded Documents

```
User uploads PDF → Backend parses → Extracts metrics → Caches results
                                                              ↓
Analytics page loads → Fetches /policy-metrics → Has data ✓
                                                              ↓
Transforms to yearly projections → Displays real values
Shows: "📄 Real Data" + Policy intent banner
```

### 2. Data Flow - Without Documents

```
Analytics page loads → Fetches /policy-metrics → No documents
                                                        ↓
Falls back to mock data from mockPolicyMetrics.ts
Shows: "📊 Demo Data" badge
```

### 3. Data Transformation Logic

The service takes extracted targets and generates a realistic 11-year projection:

**Extracted from PDF:**
- Housing units target: 95,000
- Budget: $5.4B
- Timeline: 2026-2036

**Generated for Dashboard:**
- Year 2026: 7,000 units, $490M spent
- Year 2027: 8,500 units, $980M spent
- Year 2028: 7,800 units, $1.47B spent
- ...
- Year 2036: 9,200 units, $5.4B spent (complete)

Each year includes:
- Housing production metrics
- Pipeline status (submitted → approved → construction)
- Redevelopment area progress
- Transportation improvements
- Environmental metrics
- Funding allocation
- Equity & stability indicators

## User Experience

### Visual Indicators

1. **Data Source Badge:**
   - 🟢 "📄 Real Data" (green) = Using uploaded document metrics
   - ⚫ "📊 Demo Data" (gray) = Using mock data for demonstration

2. **Policy Intent Banner:**
   - Only appears when real data is loaded
   - Shows the main policy goal extracted from the PDF
   - Example: "Build 95,000 housing units with 40% affordable..."

3. **Refresh Button:**
   - Manual data reload
   - Spinning animation during fetch
   - Useful after uploading new documents

4. **Target City Display:**
   - Shows extracted city name in header
   - Example: "San Francisco • 2036 Targets"

### User Workflow

**Scenario 1: First-time user (no documents)**
1. Navigate to Analytics page
2. See "📊 Demo Data" badge
3. View mock metrics showing example policy
4. Can still interact with What-If sliders and charts

**Scenario 2: User uploads policy document**
1. Go to Simulations page
2. Click "Create Policy" → Upload PDF
3. Backend auto-parses document
4. Navigate to Analytics page
5. See "📄 Real Data" badge
6. See policy intent banner
7. Charts now show extracted metrics from their document

**Scenario 3: User uploads different document**
1. Upload new PDF on Simulations page
2. Return to Analytics page
3. Click refresh button (🔄)
4. Dashboard updates with new document's metrics

## Testing

### Test Without Backend Running
```bash
# Frontend will show "📊 Demo Data" and use mock metrics
cd frontend
npm run dev
# Visit http://localhost:3000/analytics
```

### Test With Backend (No Documents)
```bash
# Terminal 1: Backend
cd backend
python main.py

# Terminal 2: Frontend
cd frontend
npm run dev

# Visit http://localhost:3000/analytics
# Should show "📊 Demo Data" (no documents uploaded)
```

### Test With Real Document
```bash
# 1. Start both backend and frontend
# 2. Visit http://localhost:3000/simulations
# 3. Click "Create Policy" → Upload a policy PDF
# 4. Wait for parsing to complete
# 5. Click "Analytics" button
# 6. Should show "📄 Real Data" + extracted metrics
```

## API Reference

### GET /policy-metrics

**Description:** Returns structured policy metrics from uploaded documents

**Response (Success):**
```typescript
{
  status: "success",
  has_data: true,
  policy_intent: string,
  target_city: string,
  timeline: string,
  targets: {
    housing_units: number,
    affordable_units: number,
    budget: number,
    population_impact: number | null
  },
  zoning_changes: string[],
  building_regulations: string[],
  infrastructure_projects: string[],
  impact_predictions: {
    traffic: string,
    housing_affordability: string,
    economic: string
  }
}
```

**Response (No Documents):**
```typescript
{
  status: "no_documents",
  has_data: false,
  message: "No policy documents uploaded"
}
```

**Response (Error):**
```typescript
{
  status: "error",
  has_data: false,
  message: string
}
```

## Future Enhancements

### Planned Features
1. **Multi-document comparison:** Compare metrics from multiple uploaded policies
2. **Historical data tracking:** Save and visualize changes over time
3. **Real-time updates:** WebSocket connection for live updates when documents are uploaded
4. **Export functionality:** Download analytics data as CSV/PDF reports
5. **Custom date ranges:** Filter analytics by specific year ranges
6. **Agency-specific views:** Filter by agency division (Planning, Infrastructure, etc.)
7. **AI insights:** Natural language summaries of key trends and anomalies

### Technical Improvements
1. **Error boundaries:** Better error handling and user feedback
2. **Loading skeletons:** Smooth loading states for charts
3. **Offline support:** Cache policy data in localStorage
4. **Performance optimization:** Lazy load charts, virtualize large datasets
5. **Type safety:** Stronger TypeScript types for API responses

## Troubleshooting

### Issue: "📊 Demo Data" shown despite uploading document

**Solutions:**
1. Check backend is running: `curl http://localhost:8000/policy-metrics`
2. Verify document was uploaded: `curl http://localhost:8000/documents`
3. Check browser console for fetch errors
4. Click refresh button (🔄) in analytics header
5. Re-upload document and wait for parsing to complete

### Issue: Charts show zeros or missing data

**Solutions:**
1. Check console for transformation errors
2. Verify PDF contains extractable metrics (numbers, dates, targets)
3. Try uploading a more structured policy document
4. Check backend logs for parsing errors

### Issue: Backend returns 500 error

**Solutions:**
1. Check `backend/documents/` folder has uploaded files
2. Verify Gemini API key is set in `.env`
3. Check backend logs for detailed error messages
4. Ensure Python dependencies are installed

## Code Examples

### Fetching Data Manually

```typescript
import { fetchPolicyMetrics } from '../services/policyMetricsService';

async function checkPolicyData() {
  const metrics = await fetchPolicyMetrics();
  
  if (metrics.has_data) {
    console.log('Housing target:', metrics.targets?.housing_units);
    console.log('City:', metrics.target_city);
    console.log('Policy:', metrics.policy_intent);
  } else {
    console.log('No policy data available');
  }
}
```

### Transforming to Yearly Format

```typescript
import { transformPolicyMetricsToYearly } from '../services/policyMetricsService';

const policyMetrics = await fetchPolicyMetrics();
const yearlyData = transformPolicyMetricsToYearly(policyMetrics);

if (yearlyData) {
  console.log('Years:', yearlyData.map(y => y.year));
  console.log('2028 units:', yearlyData.find(y => y.year === 2028)?.unitsBuilt);
}
```

## Summary

The Analytics Dashboard now intelligently integrates with the backend's policy analysis system to display real metrics from uploaded documents. The system:

✅ **Automatically detects** if real data is available
✅ **Falls back gracefully** to demo data when needed
✅ **Provides clear visual feedback** about data source
✅ **Allows manual refresh** to load updated data
✅ **Maintains full functionality** even without backend connection
✅ **Transforms** extracted policy targets into realistic yearly projections

This creates a **seamless user experience** where the dashboard adapts to available data while providing valuable insights regardless of whether documents have been uploaded.
