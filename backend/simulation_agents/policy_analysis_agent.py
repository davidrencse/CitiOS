"""
Policy Document Analysis Agent
Extracts policy intent, simulation parameters, and provides structured analysis
for dashboard display (left modal - Policy Analysis box)
"""

import os
import json
import threading
from pathlib import Path
from typing import Dict, Any, Generator
from . import llm as genai
from dotenv import load_dotenv
from .document_manager import upload_documents_to_gemini, get_parsed_context
from .data_cache import get_cached_policy_analysis, cache_policy_analysis

load_dotenv()

# Configure Gemini
genai.configure(api_key=os.getenv("GOOGLE_API_KEY"))


def analyze_policy_document_stream(file_name: str = None) -> Generator[str, None, None]:
    """
    Streaming analysis of policy document with live updates

    Args:
        file_name: Specific file to analyze (optional, analyzes all if None)

    Yields:
        Analysis chunks and progress updates
    """
    try:
        yield "🤖 **POLICY ANALYSIS AGENT ACTIVATED**\n\n"

        # Get uploaded files
        uploaded_files = upload_documents_to_gemini()

        if not uploaded_files:
            yield "❌ Error: No policy documents found\n"
            return

        # Get the first file or specific file
        target_file = uploaded_files[0]
        if file_name:
            target_file = next((f for f in uploaded_files if file_name in f.name), uploaded_files[0])

        yield f"📄 Analyzing: **{Path(target_file.name).name}**\n\n"
        yield "🔍 Extracting policy intent...\n\n"

        # Use Gemini with streaming
        model = genai.GenerativeModel("models/gemini-3.5-flash-lite")

        prompt = """
        You are a policy analysis expert for urban planning simulations.

        Analyze this policy document and provide a comprehensive analysis with:

        ## 1. POLICY INTENT (2-3 sentences)
        What is the main goal of this policy? What problem does it solve?

        ## 2. KEY CHANGES
        - **Zoning Changes**: New zoning rules, density requirements
        - **Building Regulations**: Height limits, setbacks, parking requirements
        - **Infrastructure**: Roads, transit, utilities
        - **Housing**: Affordable housing requirements, total units

        ## 3. SIMULATION PARAMETERS
        Extract these specific values for simulation:
        - **Target City/Area**: Which city or neighborhood
        - **Timeline**: Implementation period
        - **Housing Units**: Total new units planned
        - **Budget**: Total cost or investment
        - **Population Impact**: Expected population change

        ## 4. GEOGRAPHIC SCOPE
        - **Affected Areas**: Streets, neighborhoods, districts
        - **Map Visualization**: What should be highlighted on the map?

        ## 5. IMPACT PREDICTIONS
        - **Traffic**: Expected traffic changes
        - **Housing Affordability**: Will it increase or decrease housing supply?
        - **Economic Impact**: GDP, jobs, investment

        Format as clean markdown with clear sections and bullet points.
        Be specific with numbers and locations.
        """

        # Stream the response
        response = model.generate_content([target_file, prompt], stream=True)

        for chunk in response:
            if chunk.text:
                yield chunk.text

        yield "\n\n✅ **Analysis Complete!**\n"

    except Exception as e:
        yield f"\n❌ Error in policy analysis: {str(e)}\n"


_analysis_lock = threading.Lock()

_LIST_FIELDS = ("affected_areas", "zoning_changes", "building_regulations", "infrastructure_projects", "map_highlights")
_METRIC_FIELDS = ("housing_units", "budget", "population_impact")


def _to_number(value):
    """Model JSON sometimes carries numbers as strings ("95,000"); None if unusable."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return value
    if isinstance(value, str):
        try:
            number = float(value.replace(",", "").replace("$", "").strip())
        except ValueError:
            return None
        return int(number) if number.is_integer() else number
    return None


def _normalize_analysis(data: Any) -> Dict[str, Any]:
    """Force the shape every consumer (map, simulation, dashboard) assumes."""
    if not isinstance(data, dict):
        data = {}

    for field in _LIST_FIELDS:
        value = data.get(field)
        if isinstance(value, str):
            value = [value]
        data[field] = [str(item) for item in value] if isinstance(value, list) else []

    metrics = data.get("key_metrics") if isinstance(data.get("key_metrics"), dict) else {}
    data["key_metrics"] = {field: _to_number(metrics.get(field)) for field in _METRIC_FIELDS}

    if not isinstance(data.get("impact_predictions"), dict):
        data["impact_predictions"] = {}

    for field in ("policy_intent", "target_city", "timeline"):
        if not isinstance(data.get(field), str):
            data[field] = ""

    return data


def analyze_policy_document_sync(file_name: str = None) -> Dict[str, Any]:
    """
    Synchronous policy analysis with structured JSON output

    Cached per document version. Serialized, so concurrent callers (upload
    flow, map, simulation, analytics) share one LLM call instead of racing.

    Args:
        file_name: Specific file to analyze (default: most recent upload)

    Returns:
        Dictionary with structured analysis data
    """
    with _analysis_lock:
        return _analyze_policy_document(file_name)


def _analyze_policy_document(file_name: str = None) -> Dict[str, Any]:
    try:
        # Get uploaded files (most recent first)
        uploaded_files = upload_documents_to_gemini()

        if not uploaded_files:
            return {
                "status": "error",
                "message": "No policy documents found",
                "analysis": None
            }

        target_file = uploaded_files[0]
        if file_name:
            target_file = next((f for f in uploaded_files if file_name in f.name), uploaded_files[0])

        display_name = Path(target_file.name).name
        cache_key = f"{display_name}:{target_file.mtime}"
        cached = get_cached_policy_analysis(cache_key)
        if cached:
            return cached

        print(f"📄 Analyzing policy document: {display_name}")

        # Use JSON mode for structured extraction
        model = genai.GenerativeModel(
            "models/gemini-3.5-flash-lite",
            generation_config={
                "response_mime_type": "application/json",
                "temperature": 0.1
            }
        )

        prompt = f"""
        Extract structured policy analysis from this document.

        Return VALID JSON with this EXACT structure:
        {{
          "policy_intent": "Brief description of policy goal",
          "target_city": "City name",
          "affected_areas": ["Up to 8 real place names the policy affects, one place per item"],
          "timeline": "Implementation timeline",
          "key_metrics": {{
            "housing_units": <number or null>,
            "budget": <number or null>,
            "population_impact": <number or null>
          }},
          "zoning_changes": ["List of zoning changes"],
          "building_regulations": ["List of building regulation changes"],
          "infrastructure_projects": ["List of infrastructure projects"],
          "impact_predictions": {{
            "traffic": "Expected traffic impact",
            "housing_affordability": "Expected housing impact",
            "economic": "Expected economic impact"
          }},
          "map_highlights": ["Up to 6 real place names worth highlighting on the map, one place per item"],
          "executive_summary": "3-5 sentence executive summary: what changes, where, when, and the expected impact"
        }}

        RULES:
        - Be specific with numbers and locations
        - Extract actual values from the document
        - Use null if data not available
        - Keep descriptions concise but informative
        - affected_areas and map_highlights are geocoded: each item must be a
          place name a map search can find (a neighborhood, borough, street or
          landmark, like "Hunts Point, Bronx"), never a description or a category

        NOW EXTRACT:
        """

        response = model.generate_content([target_file, prompt])
        analysis_data = _normalize_analysis(json.loads(response.text))
        summary = analysis_data.get("executive_summary") or analysis_data.get("policy_intent") or ""

        result = {
            "status": "success",
            "file_name": display_name,
            "analysis": analysis_data,
            "summary": summary,
            "structured_data": analysis_data  # For frontend to use directly
        }

        cache_policy_analysis(cache_key, result)

        return result

    except Exception as e:
        return {
            "status": "error",
            "message": str(e),
            "analysis": None
        }


# For testing
if __name__ == "__main__":
    print("Testing Policy Analysis Agent...\n")

    # Test sync version
    result = analyze_policy_document_sync()

    if result["status"] == "success":
        print(f"✅ Analysis successful!")
        print(f"\nFile: {result['file_name']}")
        print(f"\nSummary:\n{result['summary']}")
        print(f"\nStructured Data:\n{json.dumps(result['structured_data'], indent=2)}")
    else:
        print(f"❌ Error: {result['message']}")
