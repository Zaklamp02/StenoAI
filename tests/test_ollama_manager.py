import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from src.ollama_manager import DEFAULT_OLLAMA_PORT, get_ollama_env, is_ollama_running, ollama_port


class GetOllamaEnvMLXMetalPathTests(unittest.TestCase):
    def test_does_not_forward_openai_asr_credential_to_ollama(self):
        with patch.dict(
            os.environ,
            {
                "stenoai_oai_api_key": "private-asr-test-key",
                "StenoAi_Oai_Api_Origin": "https://private-asr.example",
                "STENOAI_OAI_API_URL": "https://private-asr.example/v1",
            },
            clear=False,
        ), patch(
            "src.ollama_manager.get_bundled_ollama_dir", return_value=None
        ):
            env = get_ollama_env()

        names = {name.upper() for name in env}
        self.assertNotIn("STENOAI_OAI_API_KEY", names)
        self.assertNotIn("STENOAI_OAI_API_ORIGIN", names)
        self.assertNotIn("STENOAI_OAI_API_URL", names)

    def test_does_not_set_stale_flat_mlx_metal_path_on_macos(self):
        # The bundled Ollama (v0.31.1+) ships its Metal library under
        # versioned subdirectories (mlx_metal_v3/, mlx_metal_v4/), not a
        # flat <bundle>/mlx.metallib file. Pointing MLX_METAL_PATH at the
        # old flat path (which no longer exists) is stale/wrong - Ollama's
        # own internal Metal-family detection must be left to find the
        # right variant itself, matching how a standalone (non-bundled)
        # Ollama install behaves with no override at all.
        with tempfile.TemporaryDirectory() as tmp_dir:
            bundled_dir = Path(tmp_dir)
            with patch("src.ollama_manager.get_bundled_ollama_dir", return_value=bundled_dir), \
                 patch("src.ollama_manager.sys.platform", "darwin"):
                env = get_ollama_env()

        self.assertNotIn("MLX_METAL_PATH", env)

    def test_still_sets_dyld_library_path_on_macos(self):
        # The fix must only remove the stale MLX_METAL_PATH override -
        # DYLD_LIBRARY_PATH (for the bundled dylibs generally) must still
        # be set exactly as before.
        with tempfile.TemporaryDirectory() as tmp_dir:
            bundled_dir = Path(tmp_dir)
            with patch("src.ollama_manager.get_bundled_ollama_dir", return_value=bundled_dir), \
                 patch("src.ollama_manager.sys.platform", "darwin"):
                env = get_ollama_env()

        self.assertIn(str(bundled_dir), env["DYLD_LIBRARY_PATH"])


if __name__ == "__main__":
    unittest.main()


class OllamaPortTests(unittest.TestCase):
    """STENOAI_OLLAMA_PORT test seam; mirrors app/ollama-port.test.js."""

    def _port(self, value):
        with patch.dict(os.environ, {"STENOAI_OLLAMA_PORT": value}, clear=False):
            return ollama_port()

    def test_default_without_override(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("STENOAI_OLLAMA_PORT", None)
            self.assertEqual(ollama_port(), DEFAULT_OLLAMA_PORT)
        self.assertEqual(DEFAULT_OLLAMA_PORT, 11434)

    def test_valid_override(self):
        self.assertEqual(self._port(" 11534 "), 11534)

    def test_malformed_or_out_of_range_override_is_ignored(self):
        for raw in ["", "abc", "80", "1023", "65536", "11534x", "-1", "\u0661\u0661\u0665\u0663\u0664"]:
            self.assertEqual(self._port(raw), DEFAULT_OLLAMA_PORT, raw)

    def test_probe_uses_overridden_port(self):
        with patch.dict(os.environ, {"STENOAI_OLLAMA_PORT": "11534"}, clear=False), \
                patch("httpx.get") as get:
            get.return_value.status_code = 200
            self.assertTrue(is_ollama_running())
        self.assertEqual(get.call_args.args[0], "http://127.0.0.1:11534/api/tags")
