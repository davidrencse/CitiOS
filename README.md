# CitiOS

**Explore how a policy could change a city.**

CitiOS is a local urban-planning workspace for policy PDFs, geographic context, scenario exploration, and stakeholder perspectives. Upload a document, inspect its extracted targets, explore map layers, and discuss tradeoffs with custom agents.

Built with Next.js, FastAPI, LangGraph, OpenAI, Mapbox GL, and Three.js.

## Example run: NYC's City of Yes for Housing Opportunity

We ran New York City's [City of Yes for Housing Opportunity final plan](https://www.nyc.gov/assets/planning/download/pdf/plans-studies/city-of-yes/housing-opportunity/city-of-yes-for-housing-opportunity_final-plan.pdf) (NYC Department of City Planning) through CitiOS, with the city set to New York City.

### The map

![CitiOS map of New York City after analyzing the City of Yes housing plan](docs/images/nyc-map.png)

After the upload, CitiOS places the policy on a live Mapbox map of the city. It shows a grid of analysis zones, public-sentiment markers for each area, and a 15-minute driving isochrone around the core.

### What the analysis found

![CitiOS policy analysis of the City of Yes plan](docs/images/nyc-analysis.png)

The analysis pulled these points from the PDF:

- **Housing:** about 82,000 new homes over 15 years, including about 20,000 affordable units through the Universal Affordability Preference.
- **Investment:** a $5 billion commitment to infrastructure and housing.
- **Zoning:** legalizes "missing middle" housing in low-density neighborhoods and rolls back parking mandates to encourage transit use.
- **Intent:** address the housing crisis by allowing more housing in every neighborhood, improving affordability and advancing fair housing.

### Simulation results

![CitiOS housing simulation results for the City of Yes plan](docs/images/nyc-simulation.png)

A Housing-focused, macro-scale simulation had agents for housing development, transportation, economics, environment and community outreach work through the plan. The model projected GDP growth near 4%, better affordability than the baseline, lower congestion and higher public satisfaction. These outputs are illustrative model estimates, not forecasts; see [Current boundaries](#current-boundaries).

### Custom agents

![CitiOS custom agent dashboard with example planning roles](docs/images/agents.png)

Create named perspectives for housing, transport, environmental impact, or your own planning question. The example agents above were created for these screenshots; their names and descriptions are demonstration content.

## Run on Windows

Install **Node.js 22 LTS** and **Python 3.10 or newer**, with both available on your PATH. Then double-click [`start.bat`](start.bat).

On the first run, the launcher:

1. Creates a project-local Python environment and installs dependencies.
2. Creates `backend/.env` and `frontend/.env.local` from the example files, without overwriting existing settings.
3. Starts the API on port **8000** and the frontend on port **3000**.
4. Waits for both services, then opens **http://localhost:3000** with a first-run connection screen.

Keep the launcher window open. **Ctrl+C stops both services.** Logs are written to `logs/`. Later launches reuse installed dependencies unless their manifest changes.

```bat
start.bat -SetupOnly
start.bat -NoBrowser
```

The first command installs and prepares configuration without starting servers. The second starts normally without opening a browser.

## Connect the services

Enter your **OpenAI API key** and **Mapbox public token** on the first-run screen, then select **Save and continue**. Add a Parallel key under **Optional city-data search** if needed. Connections apply immediately, with no restart or frontend rebuild. Key format is checked when saving; provider access and quota are checked when you use a service.

The interface and agent management run without API keys: choose **Explore without keys** and return through **Settings** when ready. The app remembers that choice in your browser. Document analysis, AI chat, and generated scenarios need OpenAI; the interactive map needs Mapbox.

Secret keys are saved to the ignored `backend/.env` file on your computer, not browser storage. The public Mapbox token is intentionally sent to the browser. This local configuration file is not an encrypted credential vault.

For manual configuration, these environment variables are also supported:

| File | Variable | Used for |
| --- | --- | --- |
| `backend/.env` | `OPENAI_API_KEY` | Policy analysis, chat, and AI-generated output |
| `backend/.env` | `OPENAI_MODEL` | Model selection; defaults to `gpt-4.1-mini` |
| `backend/.env` | `MAPBOX_ACCESS_TOKEN` | Server-side geocoding and geographic tools |
| `frontend/.env.local` | `NEXT_PUBLIC_MAPBOX_TOKEN` | Browser map rendering; use a public Mapbox token |
| `backend/.env` | `PARALLEL_API_KEY` | Optional external city-data search |

The setup screen saves one public Mapbox token for both the backend and browser; `NEXT_PUBLIC_MAPBOX_TOKEN` is an optional fallback for manual setups. Keep the OpenAI key only in the backend file. Restart the launcher after editing environment files manually.

The active model adapter is OpenAI-backed. Older internal agent names and archived implementation notes still refer to Gemini; a Google API key is not required.

## Try the workflow

1. Open the workspace and upload a policy PDF.
2. Follow the upload, policy analysis, city-data, and map-building progress.
3. Inspect the extracted policy intent and figures.
4. Choose a simulation focus and macro or micro perspective, then run a scenario.
5. Open **Analytics** to inspect the dashboard, or **Agents** to create a named perspective and chat about the uploaded document.
6. Use **Find consensus** to explore alternatives and compare stakeholder approval scores.

## Development

For manual setup, create the environment and copy the templates:

```sh
python -m venv .venv
# macOS/Linux:
source .venv/bin/activate
# Windows PowerShell instead:
# .\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
cd frontend
npm ci
```

Configure the keys, then run two terminals from the project root:

```sh
# Terminal 1, with the Python environment activated
cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

```sh
# Terminal 2
cd frontend
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open **http://localhost:3000**. Interactive API documentation is at **http://localhost:8000/docs**. The frontend proxies API requests to the local backend.

### Checks

```sh
# From the root, with the Python environment activated
python -m unittest discover -s backend/tests -v
python -m pip check

cd frontend
npm run build
npm run lint
```

### Project layout

```text
backend/
  main.py                 FastAPI endpoints and streaming responses
  simulation_agents/      Document, chat, map, simulation and consensus logic
  tools/                  Geographic, search and synthetic survey adapters
  tests/                  Consensus scoring tests
frontend/
  app/                    Next.js routes and API proxy
  lib/components/         Maps, analytics and workspace controls
  lib/pages/              Workspace, agents and supporting views
scripts/start.ps1         Windows setup and service lifecycle
docs/images/             Screenshots from the running app
start.bat                Windows entry point
```

## Current boundaries

- This is a local prototype, without authentication or isolated user workspaces. The launcher binds services to the local machine.
- A full browser refresh resets uploaded documents and backend caches. Agent definitions and chat history live in memory and are lost when the API restarts.
- Simulation outputs are illustrative, not validated forecasts. Some analytics use fixed assumptions and example data alongside extracted document targets.
- The Flashpoint adapter generates a **synthetic survey panel**. Its approval scores are not real public polling.
- Some older orchestration actions and reporting screens remain placeholders. The active entry points are the workspace, agents, analytics, and consensus flow.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Launcher reports a busy port | Stop the previous CitiOS launcher or the service occupying 3000/8000. |
| Map asks for configuration | Open **Settings** and save a public Mapbox token. Confirm its permissions and allowed URLs include localhost. |
| Analysis or chat fails | Check `OPENAI_API_KEY`, model access, account quota, and `logs/backend-error.log`. |
| City lookup fails | Check the optional Parallel key and Mapbox server token. |
| Frontend cannot reach the API | Check `http://localhost:8000/` and both backend logs. |
| Dependency installation fails | Confirm internet access and the Node/Python prerequisites, then rerun the launcher. |

Maintained by [David Ren](https://github.com/davidrencse). Existing contributor attribution is preserved in Git history.
