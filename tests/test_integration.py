"""Config flow, websocket and HTTP views against a mocked Deck client."""

from unittest.mock import AsyncMock, patch

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from homeassistant.config_entries import SOURCE_USER, ConfigEntryState
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.setup import async_setup_component

from custom_components.nextcloud_deck.api import (
    DeckAuthError,
    DeckClient,
    DeckConnectionError,
    DeckError,
)
from custom_components.nextcloud_deck.const import DOMAIN

DATA = {
    "url": "https://cloud.example.com",
    "username": "alice",
    "password": "app-password",
    "verify_ssl": True,
}


@pytest.fixture
def boards():
    with patch.object(DeckClient, "boards", AsyncMock(return_value=[{"id": 1, "title": "B"}])) as mock:
        yield mock


async def _setup(hass):
    entry = MockConfigEntry(domain=DOMAIN, data=DATA, title="alice", unique_id="alice@x")
    entry.add_to_hass(hass)
    assert await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.LOADED
    return entry


async def _flow(hass, **changes):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    return await hass.config_entries.flow.async_configure(result["flow_id"], {**DATA, **changes})


async def test_flow_creates_entry_and_cleans_url(hass, boards):
    result = await _flow(hass, url="cloud.example.com/nc/index.php/apps/deck/board/3")
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"]["url"] == "https://cloud.example.com/nc"


@pytest.mark.parametrize(
    ("error", "key"),
    [
        (DeckAuthError("no", 401), "invalid_auth"),
        (DeckConnectionError("down"), "cannot_connect"),
        (DeckError("missing", 404), "no_deck"),
    ],
)
async def test_flow_errors(hass, error, key):
    with patch.object(DeckClient, "boards", AsyncMock(side_effect=error)):
        result = await _flow(hass)
    assert result["errors"] == {"base": key}


async def test_flow_rejects_credentials_in_url(hass, boards):
    result = await _flow(hass, url="https://u:p@cloud.example.com")
    assert result["errors"] == {"url": "invalid_url"}


async def test_reauth(hass, boards):
    entry = await _setup(hass)
    result = await entry.start_reauth_flow(hass)
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {"password": "new"})
    assert result["reason"] == "reauth_successful"
    assert entry.data["password"] == "new"


async def test_websocket(hass, hass_ws_client, boards):
    entry = await _setup(hass)
    ws = await hass_ws_client(hass)

    await ws.send_json_auto_id({"type": f"{DOMAIN}/entries"})
    result = (await ws.receive_json())["result"]
    assert result[0]["entry_id"] == entry.entry_id
    assert "password" not in str(result)

    await ws.send_json_auto_id({"type": f"{DOMAIN}/boards"})
    assert (await ws.receive_json())["result"] == [{"id": 1, "title": "B"}]

    await ws.send_json_auto_id({"type": f"{DOMAIN}/boards", "entry_id": "nope"})
    assert (await ws.receive_json())["error"]["code"] == "not_found"

    with patch.object(DeckClient, "delete_card", AsyncMock(side_effect=DeckError("Permission denied", 403))):
        await ws.send_json_auto_id(
            {"type": f"{DOMAIN}/card_delete", "board_id": 1, "stack_id": 2, "card_id": 3}
        )
        assert (await ws.receive_json())["error"] == {"code": "deck_403", "message": "Permission denied"}


@pytest.mark.parametrize(
    "message",
    [
        {"type": "card_create", "board_id": 1, "stack_id": 2, "title": "  "},
        {"type": "card_update", "board_id": 1, "stack_id": 2, "card_id": 3, "changes": {"owner": "x"}},
        {"type": "label_create", "board_id": 1, "title": "x", "color": "red"},
        {"type": "card", "board_id": "1/../..", "stack_id": 2, "card_id": 3},
        {"type": "attachment_delete", "board_id": 1, "stack_id": 2, "card_id": 3,
         "attachment_id": 1, "kind": "../x"},
    ],
)
async def test_websocket_rejects_bad_input(hass, hass_ws_client, boards, message):
    await _setup(hass)
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({**message, "type": f"{DOMAIN}/{message['type']}"})
    assert (await ws.receive_json())["error"]["code"] == "invalid_format"


async def test_update_keeps_other_fields():
    """Deck's PUT replaces the card, so unchanged values must be sent back."""
    client = DeckClient(None, "https://x", "alice", "pw")
    card = {
        "id": 3, "title": "t", "type": "plain", "description": "d", "order": 4,
        "duedate": "2027-01-01T00:00:00+00:00", "startdate": None,
        "done": "2027-01-02T00:00:00+00:00", "color": "ff0000",
        "owner": {"uid": "bob"},
    }
    client._rest = AsyncMock(side_effect=[card, card])
    await client.update_card(1, 2, 3, {"title": "new"})
    body = client._rest.call_args.kwargs["json"]
    assert body == {**{k: v for k, v in card.items() if k != "id"}, "title": "new", "owner": "bob"}


async def test_update_refuses_stale_description():
    client = DeckClient(None, "https://x", "alice", "pw")
    client._rest = AsyncMock(return_value={"id": 3, "description": "changed elsewhere"})
    with pytest.raises(DeckError) as err:
        await client.update_card(1, 2, 3, {"description": "mine"}, expected_description="old")
    assert err.value.status == 409
    assert client._rest.await_count == 1


async def test_attachment_download_is_never_rendered(hass, hass_client, hass_client_no_auth, boards):
    entry = await _setup(hass)

    class Content:
        async def iter_chunked(self, size):
            yield b"<script>alert(1)</script>"

    upstream = type("R", (), {"content": Content(), "release": lambda self: None})()
    url = f"/api/{DOMAIN}/{entry.entry_id}/1/2/3/attachments/file/4?filename=x.html"
    with patch.object(DeckClient, "open_attachment", AsyncMock(return_value=upstream)):
        response = await (await hass_client()).get(url)
        assert response.status == 200
        assert response.headers["Content-Type"] == "application/octet-stream"
        assert response.headers["Content-Disposition"].startswith("attachment")
        assert (await (await hass_client_no_auth()).get(url)).status == 401


async def test_nextcloud_401_is_not_passed_to_the_browser(hass, hass_client, boards):
    entry = await _setup(hass)
    with patch.object(DeckClient, "open_attachment", AsyncMock(side_effect=DeckAuthError("no", 401))):
        response = await (await hass_client()).get(
            f"/api/{DOMAIN}/{entry.entry_id}/1/2/3/attachments/file/4"
        )
    assert response.status == 502
