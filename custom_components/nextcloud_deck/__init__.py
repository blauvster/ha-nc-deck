"""Nextcloud Deck boards on a Home Assistant dashboard."""

from __future__ import annotations

import hashlib
from pathlib import Path

import aiohttp

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_PASSWORD, CONF_URL, CONF_USERNAME, CONF_VERIFY_SSL
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed, ConfigEntryNotReady
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_create_clientsession
from homeassistant.helpers.typing import ConfigType

from .api import DeckAuthError, DeckClient, DeckError
from .const import CARD_FILE, DOMAIN, FRONTEND_URL
from .http import AttachmentDownloadView, AttachmentUploadView
from .websocket import async_register_websocket

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
FRONTEND_DIR = Path(__file__).parent / "frontend"

type DeckConfigEntry = ConfigEntry[DeckClient]


def create_client(hass: HomeAssistant, data: dict) -> DeckClient:
    session = async_create_clientsession(
        hass, verify_ssl=data[CONF_VERIFY_SSL], cookie_jar=aiohttp.DummyCookieJar()
    )
    return DeckClient(session, data[CONF_URL], data[CONF_USERNAME], data[CONF_PASSWORD])


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    async_register_websocket(hass)
    hass.http.register_view(AttachmentUploadView())
    hass.http.register_view(AttachmentDownloadView())
    if "frontend" in hass.config.components:
        await _async_register_card(hass)
    return True


async def _async_register_card(hass: HomeAssistant) -> None:
    """Serve the card and load it on every dashboard (no manual resource)."""
    from homeassistant.components.frontend import add_extra_js_url  # noqa: PLC0415
    from homeassistant.components.http import StaticPathConfig  # noqa: PLC0415

    card = await hass.async_add_executor_job((FRONTEND_DIR / CARD_FILE).read_bytes)
    version = hashlib.sha256(card).hexdigest()[:8]  # cache-bust on change
    await hass.http.async_register_static_paths(
        [StaticPathConfig(FRONTEND_URL, str(FRONTEND_DIR), cache_headers=False)]
    )
    add_extra_js_url(hass, f"{FRONTEND_URL}/{CARD_FILE}?v={version}")


async def async_setup_entry(hass: HomeAssistant, entry: DeckConfigEntry) -> bool:
    client = create_client(hass, dict(entry.data))
    try:
        await client.boards()
    except DeckAuthError as err:
        raise ConfigEntryAuthFailed(str(err)) from err
    except DeckError as err:
        raise ConfigEntryNotReady(str(err)) from err
    entry.runtime_data = client
    return True


async def async_unload_entry(hass: HomeAssistant, entry: DeckConfigEntry) -> bool:
    return True
