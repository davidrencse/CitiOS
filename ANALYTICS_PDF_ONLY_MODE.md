# Analytics Dashboard - PDF Data Only Mode

## 🎯 Configuration

The Analytics Dashboard is now configured to **ONLY display data extracted from uploaded PDF documents**. There is no demo/mock data fallback.

## 📋 User Experience

### Without Uploaded PDF
When no policy document has been uploaded, the dashboard displays:

**Empty State Screen:**
- 🏢 Large building icon
- Clear message: "No Policy Document Uploaded"
- Step-by-step instructions to upload a document
- "Go to Simulations" button (direct link)
- "Check Again" refresh button

**Header Status:**
- Badge: "⚠️ No Data" (yellow)
- Refresh button available

### With Uploaded PDF
Once a policy document is uploaded and parsed:

**Full Analytics Dashboard:**
- All KPI cards with extracted metrics
- Charts populated with real data
- Policy intent banner showing document summary
- Target city name in header
- Badge: "📄 From Uploaded PDF" (green)

## 🔄 Workflow

```
1. User visits /analytics
   ↓
2. Dashboard checks backend for PDF data
   ↓
3a. NO DATA FOUND
    → Show empty state screen
    → Prompt to upload PDF
    → Direct link to /simulations
   
3b. DATA FOUND
    → Extract metrics from PDF
    → Transform to yearly projections
    → Display full analytics
```

## 🚀 Getting Started

### Step 1: Upload Policy Document
1. Navigate to `/simulations` page
2. Click **"Create Policy"** button
3. Upload your urban planning policy PDF
4. Wait for AI analysis to complete (backend extracts metrics automatically)

### Step 2: View Analytics
1. Click **"Analytics"** button or navigate to `/analytics`
2. Dashboard will display all extracted metrics
3. See housing units, budget, timeline, zoning changes, etc.

### Step 3: Update Data
- Upload a new PDF on `/simulations` page
- Click the refresh button (🔄) in analytics header
- Dashboard updates with new document's data

## 📊 What Data is Extracted?

The backend AI (`policy_analysis_agent.py`) extracts:

**Core Metrics:**
- Housing units target (e.g., 95,000 units)
- Affordable housing percentage (e.g., 40%)
- Total budget (e.g., $5.4B)
- Timeline (e.g., 2026-2036)
- Target city/area

**Policy Details:**
- Policy intent (main goal)
- Zoning changes
- Building regulations
- Infrastructure projects
- Affected areas/neighborhoods

**Impact Predictions:**
- Traffic impact
- Housing affordability changes
- Economic impact
- Environmental metrics

## 🛠 Technical Details

**Data Flow:**
```
PDF Upload → Backend Parser → Gemini AI Extraction → Cache
                                                        ↓
Analytics Page → GET /policy-metrics → Transform → Display
```

**API Endpoint:** `GET http://localhost:8000/policy-metrics`

**Response When No Data:**
```json
{
  "status": "no_documents",
  "has_data": false,
  "message": "No policy documents uploaded"
}
```

**Response With Data:**
```json
{
  "status": "success",
  "has_data": true,
  "policy_intent": "Build 95,000 housing units...",
  "target_city": "San Francisco",
  "targets": {
    "housing_units": 95000,
    "affordable_units": 38000,
    "budget": 5400000000
  }
}
```

## 💡 Benefits of PDF-Only Mode

✅ **No Confusion:** Users know exactly what data they're viewing
✅ **Clear Call-to-Action:** Obvious next step (upload PDF)
✅ **Real Insights Only:** No misleading demo data
✅ **Professional:** Shows actual policy analysis, not placeholders
✅ **Accurate:** All metrics come from uploaded documents

## 🔍 Empty State Design

The empty state is designed to be helpful and guide users:

**Visual Elements:**
- Large icon indicating no data
- Clear headline
- Descriptive explanation
- Numbered step-by-step instructions
- Prominent call-to-action buttons
- Helpful tip about AI extraction

**Action Buttons:**
1. **"Go to Simulations"** - Primary action (blue gradient)
2. **"Check Again"** - Secondary action (gray, triggers refresh)

## 📝 Example Policy Documents

For best results, upload PDFs that contain:
- Specific numeric targets (housing units, budgets)
- Clear timelines (start year, end year)
- Geographic information (city names, neighborhoods)
- Policy objectives and goals
- Infrastructure plans
- Regulatory changes

**Good Examples:**
- Urban planning master plans
- Housing policy documents
- Development proposals
- Zoning reform documents
- Infrastructure investment plans

## ⚙️ Configuration Changes Made

**Modified Files:**
- `frontend/lib/components/AnalyticsDashboard.tsx`
  - Removed mock data fallback
  - Added empty state screen
  - Changed initial state to empty array
  - Updated loading logic to not use demo data
  - Badge always shows "From Uploaded PDF" when data exists

**What Was Removed:**
- Demo data fallback in `loadPolicyData()`
- Mock metrics as default state
- "Demo Data" badge option
- All references to using mock data for display

**What Was Added:**
- Comprehensive empty state UI
- Step-by-step user guidance
- Direct link to simulations page
- "Check Again" functionality

## 🧪 Testing

**Test Empty State:**
```bash
# Ensure no documents in backend/documents/
cd backend
rm documents/*.pdf  # Clear any existing docs
cd ../frontend
npm run dev
# Visit http://localhost:3000/analytics
# Should see empty state screen
```

**Test With PDF:**
```bash
# Start backend and frontend
# Upload PDF at /simulations
# Visit /analytics
# Should see full dashboard with extracted data
```

## 📱 Responsive Behavior

The empty state is fully responsive:
- **Desktop:** Centered card with full instructions
- **Tablet:** Slightly reduced padding, readable instructions
- **Mobile:** Stacked layout, touch-friendly buttons

## 🎨 Visual Indicators

**Loading State:**
- Spinner on refresh button
- "Loading..." text in badge

**No Data State:**
- "⚠️ No Data" badge (yellow)
- Empty state screen with instructions

**Data Loaded State:**
- "📄 From Uploaded PDF" badge (green)
- Full analytics dashboard visible
- Policy intent banner showing

## 🔮 Future Enhancements

Potential improvements for PDF-only mode:
1. **Upload directly from analytics page** - Add upload button in empty state
2. **Document preview** - Show which PDF is currently loaded
3. **Multi-document comparison** - Compare metrics from multiple PDFs
4. **Version history** - Track changes when PDFs are re-uploaded
5. **Download report** - Export analytics as PDF report

## ✅ Summary

The Analytics Dashboard now operates in **PDF-only mode**:
- ❌ No demo/mock data
- ✅ Only real data from uploaded documents
- 📄 Clear empty state when no PDF uploaded
- 🎯 Guided user experience to upload documents
- 🔄 Refresh button to check for new data

This ensures users always know they're viewing real extracted metrics from their policy documents, not placeholder data.
