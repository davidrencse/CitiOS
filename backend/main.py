import sys

# Windows consoles and redirected logs may default to cp1252. Agent status
# messages contain Unicode; logging must not crash startup or requests.
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

from fastapi import BackgroundTasks, FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from pathlib import Path
import shutil
import json
from settings import LOCAL_ORIGINS, router as settings_router
from simulation_agents.orchestrate import orchestrate
from simulation_agents.simple_chat_agent import refresh_documents
from simulation_agents.create_agent import (
    create_agent,
    get_agent,
    list_agents,
    delete_agent,
    chat_with_agent,
    clear_chat,
    get_chat_history
)

app = FastAPI(title="Urban Planning Simulation API")
app.include_router(settings_router)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(LOCAL_ORIGINS),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Documents directory
DOCUMENTS_DIR = Path(__file__).parent / "documents"
DOCUMENTS_DIR.mkdir(exist_ok=True)


class OrchestrationRequest(BaseModel):
    action: str
    message: str = ""
    session_id: str = "default"
    city: str = ""
    stream: bool = False
    simulation_type: str = "Urban Traffic"
    granularity: str = "Macro"
    time_horizon: int = 10


@app.get("/")
def read_root():
    return {"message": "Urban Planning Simulation API", "status": "running"}


# Sync endpoints on purpose: FastAPI runs them in worker threads, so slow
# document and LLM work cannot freeze the event loop for every other request.
@app.post("/upload")
def upload_document(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    """Upload a document to the documents folder."""
    # Client-supplied name: keep the last component only, so it cannot leave the folder
    filename = Path(file.filename or "").name
    if not filename:
        raise HTTPException(status_code=400, detail="Missing file name")

    try:
        file_path = DOCUMENTS_DIR / filename
        with file_path.open("wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        # Read the document text now, so analysis can start the moment we return
        refresh_documents()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error uploading file: {str(e)}")

    # The parsed summary only feeds chat; build it after responding instead of
    # making the upload wait on an LLM call.
    background_tasks.add_task(orchestrate, action="parse")

    return {
        "status": "success",
        "message": f"File '{filename}' uploaded; parsing in background",
        "filename": filename,
        "path": str(file_path),
        "parsed": False
    }


@app.get("/orchestrate")
@app.post("/orchestrate")
def run_orchestrate(request: OrchestrationRequest = None):
    """
    Main orchestration endpoint. ALL actions go through here.

    GET /orchestrate - Default parse action
    POST /orchestrate - Specify action (parse, chat, scrape)
    """
    try:
        # Default to parse for GET requests
        if request is None:
            result = orchestrate(action="parse")
            return result

        # Handle different actions
        if request.action == "chat":
            # Chat action returns streaming generator
            def generate_response():
                for chunk in orchestrate(
                    action="chat",
                    message=request.message,
                    session_id=request.session_id
                ):
                    yield f"data: {json.dumps({'chunk': chunk})}\n\n"

            return StreamingResponse(
                generate_response(),
                media_type="text/event-stream",
                headers={
                    "Cache-Control": "no-cache",
                    "X-Accel-Buffering": "no",
                }
            )

        elif request.action == "city_data":
            # City data action - check if streaming or sync
            if request.stream:
                # Streaming mode for real-time updates
                def generate_city_data():
                    for chunk in orchestrate(
                        action="city_data",
                        city=request.city,
                        stream=True
                    ):
                        yield f"data: {json.dumps({'chunk': chunk})}\n\n"

                return StreamingResponse(
                    generate_city_data(),
                    media_type="text/event-stream",
                    headers={
                        "Cache-Control": "no-cache",
                        "X-Accel-Buffering": "no",
                    }
                )
            else:
                # Synchronous mode - return complete result
                result = orchestrate(
                    action="city_data",
                    city=request.city,
                    stream=False
                )
                return result

        elif request.action == "policy_analysis":
            # Policy analysis action - check if streaming or sync
            if request.stream:
                # Streaming mode for real-time updates
                def generate_policy_analysis():
                    for chunk in orchestrate(
                        action="policy_analysis",
                        file_name=request.message,  # Use message field for file name
                        stream=True
                    ):
                        yield f"data: {json.dumps({'chunk': chunk})}\n\n"

                return StreamingResponse(
                    generate_policy_analysis(),
                    media_type="text/event-stream",
                    headers={
                        "Cache-Control": "no-cache",
                        "X-Accel-Buffering": "no",
                    }
                )
            else:
                # Synchronous mode - return complete result
                result = orchestrate(
                    action="policy_analysis",
                    file_name=request.message,
                    stream=False
                )
                return result

        elif request.action == "thoughts_stream":
            # Return recent agent thoughts
            result = orchestrate(
                action="thoughts_stream",
                limit=20,  # Get last 20 thoughts
                agent_type=request.message  # Optional: filter by agent type
            )
            return result

        elif request.action == "run_simulation":
            # Simulation stream action - streams real-time simulation updates
            def generate_simulation():
                try:
                    print(f"🎬 Starting simulation stream: {request.simulation_type}, {request.granularity}")
                    result = orchestrate(
                        action="run_simulation",
                        simulation_type=request.simulation_type,
                        granularity=request.granularity,
                        time_horizon=request.time_horizon
                    )
                    
                    # Check if result is a generator
                    import types
                    if isinstance(result, types.GeneratorType):
                        print("✅ Result is a generator, streaming...")
                        for chunk in result:
                            print(f"📊 Yielding chunk: {chunk.get('type', 'unknown')}")
                            yield f"data: {json.dumps(chunk)}\n\n"
                    elif hasattr(result, '__iter__') and not isinstance(result, (str, dict, list)):
                        print("✅ Result is iterable, streaming...")
                        for chunk in result:
                            print(f"📊 Yielding chunk: {chunk.get('type', 'unknown')}")
                            yield f"data: {json.dumps(chunk)}\n\n"
                    else:
                        print(f"⚠️ Result is not a generator: {type(result)}, value: {result}")
                        # If it's not a generator, wrap it
                        yield f"data: {json.dumps(result)}\n\n"
                except Exception as e:
                    print(f"❌ Error in simulation stream: {e}")
                    import traceback
                    traceback.print_exc()
                    yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

            return StreamingResponse(
                generate_simulation(),
                media_type="text/event-stream",
                headers={
                    "Cache-Control": "no-cache",
                    "X-Accel-Buffering": "no",
                }
            )

        else:
            # Other actions return dict
            result = orchestrate(action=request.action, city=request.city or None)
            return result

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error in orchestration: {str(e)}")


@app.get("/documents")
def list_documents():
    """List all documents in the documents folder."""
    try:
        files = list(DOCUMENTS_DIR.glob("*"))
        return {
            "status": "success",
            "count": len(files),
            "documents": [f.name for f in files if f.is_file()]
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error listing documents: {str(e)}")


@app.delete("/documents")
def reset_session():
    """Session reset: delete all uploaded documents and clear every cache."""
    try:
        from simulation_agents.document_manager import clear_documents
        from simulation_agents.data_cache import clear_all_caches
        from simulation_agents import simple_chat_agent
        from simulation_agents.thoughts_stream_agent import get_thoughts_stream

        removed = clear_documents()
        clear_all_caches()
        simple_chat_agent.chat_histories.clear()
        get_thoughts_stream().clear_thoughts()

        return {
            "status": "success",
            "message": f"Session reset: removed {len(removed)} document(s), cleared all caches",
            "removed": removed
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error resetting session: {str(e)}")


# ==================== CUSTOM AGENTS API ====================

class CreateAgentRequest(BaseModel):
    name: str
    description: str


class ChatRequest(BaseModel):
    message: str
    session_id: str = "default"


@app.post("/agents")
def create_custom_agent(request: CreateAgentRequest):
    """Create a new custom agent."""
    try:
        agent = create_agent(name=request.name, description=request.description)
        return {"status": "success", "agent": agent}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error creating agent: {str(e)}")


@app.get("/agents")
def get_all_agents():
    """List all custom agents."""
    try:
        agents = list_agents()
        return {"status": "success", "agents": agents, "count": len(agents)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error listing agents: {str(e)}")


@app.get("/agents/{agent_id}")
def get_agent_by_id(agent_id: str):
    """Get a specific agent by ID."""
    try:
        agent = get_agent(agent_id)
        if not agent:
            raise HTTPException(status_code=404, detail="Agent not found")
        return {"status": "success", "agent": agent}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error getting agent: {str(e)}")


@app.delete("/agents/{agent_id}")
def delete_custom_agent(agent_id: str):
    """Delete a custom agent."""
    try:
        success = delete_agent(agent_id)
        if not success:
            raise HTTPException(status_code=404, detail="Agent not found")
        return {"status": "success", "message": "Agent deleted"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error deleting agent: {str(e)}")


@app.post("/agents/{agent_id}/chat")
async def chat_with_custom_agent(agent_id: str, request: ChatRequest):
    """Chat with a custom agent (streaming)."""
    try:
        def generate_response():
            for chunk in chat_with_agent(
                agent_id=agent_id,
                message=request.message,
                session_id=request.session_id
            ):
                yield f"data: {json.dumps({'chunk': chunk})}\n\n"
        
        return StreamingResponse(
            generate_response(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error chatting with agent: {str(e)}")


@app.get("/agents/{agent_id}/chat/{session_id}")
def get_agent_chat_history(agent_id: str, session_id: str):
    """Get chat history for an agent session."""
    try:
        history = get_chat_history(agent_id, session_id)
        return {"status": "success", "history": history}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error getting chat history: {str(e)}")


@app.delete("/agents/{agent_id}/chat/{session_id}")
def clear_agent_chat(agent_id: str, session_id: str):
    """Clear chat history for an agent session."""
    try:
        success = clear_chat(agent_id, session_id)
        return {"status": "success", "cleared": success}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error clearing chat: {str(e)}")


# ==================== DATA CACHE API ====================

@app.delete("/cache/data")
def clear_data_cache():
    """Clear all data caches (policy analysis, city data, map visualization)."""
    try:
        from simulation_agents.data_cache import clear_all_caches
        clear_all_caches()
        return {"status": "success", "message": "All data caches cleared"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error clearing data cache: {str(e)}")


@app.get("/cache/data/stats")
def get_data_cache_stats():
    """Get data cache statistics."""
    try:
        from simulation_agents.data_cache import get_cache_stats
        stats = get_cache_stats()
        return {"status": "success", "stats": stats}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error getting cache stats: {str(e)}")


# ==================== POLICY METRICS API ====================

@app.get("/policy-metrics")
def get_policy_metrics():
    """
    Get structured policy metrics from uploaded documents.
    Returns data compatible with the analytics dashboard format.
    """
    try:
        from simulation_agents.policy_analysis_agent import analyze_policy_document_sync

        # Cached internally by the policy analysis agent
        result = analyze_policy_document_sync()

        if result["status"] != "success" or not result.get("analysis"):
            return {
                "status": "no_documents",
                "message": "No policy documents uploaded",
                "has_data": False,
                "metrics": None
            }

        analysis = result["analysis"]

        # Transform policy analysis to analytics format
        key_metrics = analysis.get("key_metrics", {})
        
        # Extract target values
        housing_units_target = key_metrics.get("housing_units") or 95000
        budget_target = key_metrics.get("budget") or 5400000000
        
        # Build metrics response
        metrics_response = {
            "status": "success",
            "has_data": True,
            "source": "uploaded_document",
            "policy_intent": analysis.get("policy_intent", ""),
            "target_city": analysis.get("target_city", ""),
            "timeline": analysis.get("timeline", "2026-2036"),
            "affected_areas": analysis.get("affected_areas", []),
            
            # Target metrics for analytics dashboard
            "targets": {
                "housing_units": housing_units_target,
                "affordable_units": int(housing_units_target * 0.40),
                "budget": budget_target,
                "population_impact": key_metrics.get("population_impact"),
            },
            
            # Policy details
            "zoning_changes": analysis.get("zoning_changes", []),
            "building_regulations": analysis.get("building_regulations", []),
            "infrastructure_projects": analysis.get("infrastructure_projects", []),
            
            # Impact predictions
            "impact_predictions": analysis.get("impact_predictions", {}),
            
            # Map data
            "map_highlights": analysis.get("map_highlights", []),
        }
        
        return metrics_response
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        return {
            "status": "error",
            "message": str(e),
            "has_data": False,
            "metrics": None
        }


# ==================== CONSENSUS API ====================

class ConsensusRoundRequest(BaseModel):
    issue: str
    city: str = ""


@app.post("/consensus/rounds")
def start_consensus_round(request: ConsensusRoundRequest):
    """Start a consensus round. Returns immediately; poll the round for progress."""
    from simulation_agents.consensus_agent import start_round

    if not request.issue.strip():
        raise HTTPException(status_code=400, detail="Describe the civic issue first")
    return {"status": "success", "round": start_round(request.issue, request.city)}


@app.get("/consensus/rounds/{round_id}")
def get_consensus_round(round_id: str):
    """Current state of a round: preferences, alternatives, survey progress and scores."""
    from simulation_agents.consensus_agent import get_round

    round_data = get_round(round_id)
    if not round_data:
        raise HTTPException(status_code=404, detail="Consensus round not found")
    return {"status": "success", "round": round_data}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
