def test_agent_module_exists() -> None:
    """Smoke test ensuring CI runs pytest cleanly before DB tests land in Issue #4-#5."""
    from pathlib import Path

    agent_file = Path(__file__).resolve().parents[1] / "app" / "agent.py"
    assert agent_file.is_file()
