# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

City government staff (planners, policy analysts) and the consultants who advise them. They sit at a desk with a real policy document (a housing plan, a zoning change, a transit ordinance) and need to understand what it would do to a specific city before it is adopted or recommended.

## Product Purpose

URBAN turns a policy PDF into an inspectable picture of its effects. The analyst uploads a document; agents extract the city, the policy's intent and key numbers, and generate map layers (zones, markers, heatmaps) with explanations and citations back to the source document. The analyst can then run a multi-agent simulation over a time horizon, chat with the map to try changes, chat with individual agents, and review a metrics dashboard against the policy's targets.

Success: an analyst can go from document to a defensible, cited understanding of where and how a policy lands, in one sitting.

## Positioning

Every map annotation and metric traces back to a passage in the analyst's own policy document, and the simulation is run by visible, inspectable agents rather than a black-box score.

## Operating Context

- Desktop, long working sessions, often alongside the PDF and a report draft.
- Workflow: upload policy PDF -> city data, policy analysis and map layers load -> configure focus (Urban Traffic, Infrastructure, Housing, Environmental Impact, Zoning) and perspective (Macro / Micro) -> run simulation (streamed phases, agent activity, metrics, summary) -> analytics dashboard (2036 targets, pipeline, infrastructure, environment, equity, funding, agency performance, what-if sliders).
- Agents: user-created agents with name + description, each with a chat view.

## Capabilities and Constraints

- Next.js 14 app router, Tailwind 3, Mapbox GL (3D buildings), Recharts, lucide-react icons.
- Backend at localhost:8000 (FastAPI agents), proxied via `/api?endpoint=...`; streaming responses over SSE.
- Map tools: 2D/3D, impact overlay on/off and style, Demolish (demolishes Salesforce Tower as a scripted demonstration).
- Agent stream ("thoughts") is polled every 3 seconds.
- `/` opens the simulation workspace directly; there is no marketing landing page.

## Brand Commitments

- Name: URBAN.
- The user pinned a monochrome, sleek visual direction, plus a 60-point design brief (product-first, no AI-template patterns: no purple/blue gradients, gradient text, glows, glass as decoration, icon-in-rounded-square headings, pill everything; strict spacing scale, grid, restrained type system, tabular numerals, tokens, real component states, semantic colours only for status).

## Evidence on Hand

- Agency performance data and parts of the analytics dashboard are mock data (`frontend/lib/data/mockPolicyMetrics.ts`). Do not present them as real figures without the "From uploaded PDF" provenance shown by the existing data path.

## Product Principles

1. Provenance over polish: show where a number or zone came from.
2. The map is the work surface; panels serve it, not compete with it.
3. Agents are visible collaborators: their activity is readable, not theatrical.
4. Dense when inspecting, quiet when waiting.

## Accessibility & Inclusion

WCAG 2.2 AA contrast (4.5:1 body, 3:1 large text and UI boundaries); keyboard-reachable controls with visible focus.
