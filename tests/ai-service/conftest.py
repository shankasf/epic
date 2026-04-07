"""pytest configuration for the AI service tests."""
import pytest


@pytest.fixture
def anyio_backend():
    return "asyncio"
