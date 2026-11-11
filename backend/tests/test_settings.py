"""Local setup API: configuration status must never disclose secret keys."""
import os
import sys
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from main import app
import settings
from dotenv import dotenv_values
from simulation_agents import llm, city_data_agent
from tools import mapbox_mcp


class SettingsApi(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.env_file = Path(folder.name) / '.env'
        self.env_file.write_text('# Keep this comment\nOPENAI_MODEL=gpt-4.1-mini\n', encoding='utf-8')
        for patcher in (
            patch.object(settings, 'ENV_PATH', self.env_file),
            patch.dict(os.environ, {'OPENAI_API_KEY': '', 'MAPBOX_ACCESS_TOKEN': '', 'PARALLEL_API_KEY': ''}),
            patch.object(llm, '_client', None),
            patch.object(mapbox_mcp, 'MAPBOX_ACCESS_TOKEN', ''),
            patch.object(city_data_agent, 'PARALLEL_API_KEY', ''),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.client = TestClient(app)

    def test_status_reports_configuration_without_returning_secrets(self):
        with patch.dict(os.environ, {
            "OPENAI_API_KEY": "sk-test-private-value",
            "PARALLEL_API_KEY": "parallel-private-value",
            "MAPBOX_ACCESS_TOKEN": "pk.test-public-value",
        }):
            response = TestClient(app).get("/settings")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["openai_configured"])
        self.assertTrue(response.json()["parallel_configured"])
        self.assertEqual(response.json()["mapbox_token"], "pk.test-public-value")
        self.assertNotIn("sk-test-private-value", response.text)
        self.assertNotIn("parallel-private-value", response.text)

    def test_save_persists_keys_and_applies_them_without_restart(self):
        response = self.client.post('/settings', json={
            'openai_api_key': '  sk-test-new-key  ',
            'mapbox_token': 'pk.test-map-token',
            'parallel_api_key': 'test-parallel-key',
        }, headers={'Origin': 'http://localhost:3000'})
        self.assertEqual(response.status_code, 200)
        values = dotenv_values(self.env_file)
        self.assertEqual(values['OPENAI_API_KEY'], 'sk-test-new-key')
        self.assertEqual(values['OPENAI_MODEL'], 'gpt-4.1-mini')
        self.assertIn('# Keep this comment', self.env_file.read_text())
        self.assertEqual(llm._get_client().api_key, 'sk-test-new-key')
        self.assertEqual(mapbox_mcp.MAPBOX_ACCESS_TOKEN, 'pk.test-map-token')
        self.assertEqual(city_data_agent.PARALLEL_API_KEY, 'test-parallel-key')
        self.assertNotIn('sk-test-new-key', response.text)

    def test_blank_fields_keep_existing_credentials(self):
        self.client.post('/settings', json={'openai_api_key': 'sk-test-kept'})
        response = self.client.post('/settings', json={'openai_api_key': '', 'mapbox_token': 'pk.test-map'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(dotenv_values(self.env_file)['OPENAI_API_KEY'], 'sk-test-kept')

    def test_invalid_or_secret_mapbox_tokens_do_not_write_any_settings(self):
        original = self.env_file.read_text()
        for token in ['sk.secret-token', 'pk.invalid\nINJECTED=value', 'invalid']:
            response = self.client.post('/settings', json={'openai_api_key': 'sk-test-key', 'mapbox_token': token})
            self.assertEqual(response.status_code, 400)
            self.assertNotIn(token, response.text)
            self.assertEqual(self.env_file.read_text(), original)
            self.assertFalse(os.environ['OPENAI_API_KEY'])

    def test_secret_mapbox_token_from_environment_is_not_sent_to_browser(self):
        with patch.dict(os.environ, {'MAPBOX_ACCESS_TOKEN': 'sk.private-mapbox-token'}):
            response = self.client.get('/settings')
        self.assertFalse(response.json()['mapbox_configured'])
        self.assertEqual(response.json()['mapbox_token'], '')

    def test_unrelated_web_origin_cannot_change_keys(self):
        response = self.client.post('/settings', json={'openai_api_key': 'sk-test-key'}, headers={'Origin': 'https://unrelated.example'})
        self.assertEqual(response.status_code, 403)
        self.assertNotIn('OPENAI_API_KEY', dotenv_values(self.env_file))

    def test_failed_save_leaves_runtime_and_existing_file_unchanged(self):
        original = self.env_file.read_text()
        with patch('settings.os.replace', side_effect=PermissionError('test')):
            response = self.client.post('/settings', json={'openai_api_key': 'sk-test-key'})
        self.assertEqual(response.status_code, 500)
        self.assertFalse(os.environ['OPENAI_API_KEY'])
        self.assertEqual(self.env_file.read_text(), original)
        self.assertEqual(len(list(self.env_file.parent.iterdir())), 1)


if __name__ == "__main__":
    unittest.main()
