import os

import pytest


@pytest.fixture
def live_config():
    """Credentials of a real Nextcloud, or skip."""
    if not os.environ.get("DECK_URL"):
        pytest.skip("DECK_URL not set")
    return (os.environ["DECK_URL"], os.environ["DECK_USER"], os.environ["DECK_PASSWORD"])


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield
