"""Exercise a fresh local workspace and capture README images.

Run only against a disposable local session: opening the app resets documents.
Prerequisites: pip install playwright; python -m playwright install chromium.
Start CitiOS first, then run: python scripts/check_ui.py
No real API keys are used or written. Example agents are removed afterward.
"""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
IMAGES = ROOT / 'docs' / 'images'
IMAGES.mkdir(parents=True, exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    context = browser.new_context(viewport={'width': 1440, 'height': 960}, device_scale_factor=1)
    page = context.new_page()
    page.set_default_timeout(30000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    created = []
    try:
        page.goto('http://localhost:3000', wait_until='networkidle', timeout=120000)
        expect(page.get_by_role('heading', name='Connect your workspace.')).to_be_visible()
        expect(page.get_by_role('textbox', name='Mapbox public token')).to_be_visible()
        page.screenshot(path=str(IMAGES / 'setup.png'), full_page=True)

        # Invalid credentials must produce an actionable error, without being saved.
        page.get_by_label('OpenAI API key', exact=True).fill('invalid-test-key')
        page.get_by_label('Mapbox public token', exact=True).fill('pk.test-not-a-real-token')
        page.get_by_role('button', name='Show OpenAI key').click()
        expect(page.get_by_label('OpenAI API key', exact=True)).to_have_attribute('type', 'text')
        page.get_by_role('button', name='Save and continue').click()
        expect(page.get_by_role('alert').filter(has_text='Enter a valid OpenAI API key')).to_be_visible()

        page.get_by_role('button', name='Explore without keys').click()
        expect(page.get_by_role('button', name='Settings', exact=True)).to_be_visible()
        expect(page.get_by_role('heading', name='Connect your city map')).to_be_visible()
        page.reload(wait_until='networkidle')
        expect(page.get_by_role('button', name='Settings', exact=True)).to_be_visible()
        page.screenshot(path=str(IMAGES / 'workspace.png'), full_page=True)

        page.get_by_role('button', name='Settings', exact=True).click()
        expect(page.get_by_role('heading', name='Your connections.')).to_be_visible()
        expect(page.get_by_label('OpenAI API key', exact=True)).to_have_value('')
        page.get_by_role('button', name='Back to workspace').click()
        page.get_by_role('link', name='Agents', exact=True).click()
        page.wait_for_load_state('networkidle')

        for name, description in [
            ('Housing analyst', 'Explore housing supply, affordability targets, and who benefits from proposed zoning changes.'),
            ('Transit planner', 'Consider travel times, street capacity, and connections between new homes and public transport.'),
            ('Neighborhood advocate', 'Examine displacement risks, neighborhood services, and the concerns of existing residents.'),
        ]:
            page.get_by_role('button', name=re.compile('^(New agent|Create agent)$')).first.click()
            dialog = page.get_by_role('dialog')
            dialog.get_by_label('Name', exact=True).fill(name)
            dialog.get_by_label('Description', exact=True).fill(description)
            with page.expect_response(lambda response: response.url.endswith('/backend/agents') and response.request.method == 'POST') as saved:
                dialog.get_by_role('button', name='Create agent', exact=True).click()
            assert saved.value.status == 200
            created.append(saved.value.json()['agent']['id'])
            expect(page.get_by_role('heading', name=name, exact=True)).to_be_visible()
        page.screenshot(path=str(IMAGES / 'agents.png'), full_page=True)

        page.get_by_role('link', name='Chat', exact=True).first.click()
        expect(page).to_have_url(re.compile(r'/agents/[^/]+$'), timeout=30000)
        page.wait_for_load_state('networkidle')

        mobile = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
        mobile_page = mobile.new_page()
        mobile_page.goto('http://localhost:3000', wait_until='networkidle')
        expect(mobile_page.get_by_role('heading', name='Connect your workspace.')).to_be_visible()
        assert mobile_page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Setup overflows on mobile'
        mobile_page.screenshot(path=str(IMAGES / 'setup-mobile.png'), full_page=True)
        mobile.close()
        assert not errors, f'Browser exceptions: {errors}'
        print('PASS: setup, invalid-key feedback, show/hide, skip persistence, Settings, agent creation, chat navigation, mobile layout.')
        print('Screenshots saved to docs/images/.')
    finally:
        for agent_id in created:
            context.request.delete(f'http://localhost:3000/backend/agents/{agent_id}')
        browser.close()
