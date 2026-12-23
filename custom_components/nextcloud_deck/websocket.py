"""Websocket commands the dashboard card uses to reach Deck."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv

from .api import DeckAuthError, DeckClient, DeckError
from .const import DOMAIN

ID = vol.All(int, vol.Range(min=1))
TITLE = vol.All(cv.string, vol.Strip, vol.Length(min=1, max=255))
SHORT_TITLE = vol.All(cv.string, vol.Strip, vol.Length(min=1, max=100))
COLOR = vol.All(cv.string, vol.Match(r"^[0-9a-fA-F]{6}$"))
COMMENT = vol.All(cv.string, vol.Strip, vol.Length(min=1, max=1000))
BOARD = {vol.Required("board_id"): ID}
STACK = {**BOARD, vol.Required("stack_id"): ID}
CARD = {**STACK, vol.Required("card_id"): ID}
ATTACHMENT_KIND = vol.In(["file", "deck_file"])

Handler = Callable[[DeckClient, dict[str, Any]], Awaitable[Any]]
COMMANDS: list[tuple[str, dict, Handler]] = []


def command(name: str, schema: dict) -> Callable[[Handler], Handler]:
    def register(handler: Handler) -> Handler:
        COMMANDS.append((name, schema, handler))
        return handler

    return register


@callback
def async_get_client(hass: HomeAssistant, entry_id: str | None) -> DeckClient | None:
    """Return the client of the given account, or of the only one."""
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    if entry_id:
        entries = [e for e in entries if e.entry_id == entry_id]
    return entries[0].runtime_data if len(entries) == 1 else None


@callback
def async_start_reauth(hass: HomeAssistant, client: DeckClient) -> None:
    for entry in hass.config_entries.async_loaded_entries(DOMAIN):
        if entry.runtime_data is client:
            entry.async_start_reauth(hass)


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_entries)
    for name, schema, handler in COMMANDS:
        _register(hass, name, schema, handler)


def _register(hass: HomeAssistant, name: str, schema: dict, handler: Handler) -> None:
    @websocket_api.async_response
    async def handle(hass: HomeAssistant, connection, msg: dict) -> None:
        client = async_get_client(hass, msg.get("entry_id"))
        if client is None:
            connection.send_error(
                msg["id"], "not_found", "Nextcloud Deck account not found or not loaded"
            )
            return
        try:
            result = await handler(client, msg)
        except DeckAuthError as err:
            async_start_reauth(hass, client)
            connection.send_error(msg["id"], "auth_failed", str(err))
        except DeckError as err:
            connection.send_error(msg["id"], f"deck_{err.status or 'unreachable'}", str(err))
        else:
            connection.send_result(msg["id"], result)

    command_type = f"{DOMAIN}/{name}"
    websocket_api.async_register_command(
        hass,
        command_type,
        handle,
        websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
            {vol.Required("type"): command_type, vol.Optional("entry_id"): str, **schema}
        ),
    )


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/entries"})
@callback
def ws_entries(hass: HomeAssistant, connection, msg: dict) -> None:
    connection.send_result(
        msg["id"],
        [
            {
                "entry_id": entry.entry_id,
                "title": entry.title,
                "username": entry.runtime_data.username,
                "url": entry.runtime_data.base_url,
            }
            for entry in hass.config_entries.async_loaded_entries(DOMAIN)
        ],
    )


def _ids(msg: dict, *keys: str) -> list[Any]:
    return [msg[key] for key in keys]


def _card(msg: dict) -> list[int]:
    return _ids(msg, "board_id", "stack_id", "card_id")


@command("boards", {})
async def _boards(client, msg):
    return await client.boards()


@command("board", BOARD)
async def _board(client, msg):
    board = await client.board(msg["board_id"])
    board["stacks"] = await client.stacks(msg["board_id"])
    return board


@command("archived", BOARD)
async def _archived(client, msg):
    return await client.archived_stacks(msg["board_id"])


@command("stack_create", {**BOARD, vol.Required("title"): SHORT_TITLE})
async def _stack_create(client, msg):
    return await client.create_stack(msg["board_id"], msg["title"])


@command("stack_rename", {**STACK, vol.Required("title"): SHORT_TITLE})
async def _stack_rename(client, msg):
    return await client.rename_stack(msg["board_id"], msg["stack_id"], msg["title"])


@command("stack_reorder", {**BOARD, vol.Required("stack_ids"): [ID]})
async def _stack_reorder(client, msg):
    await client.reorder_stacks(msg["board_id"], msg["stack_ids"])


@command("stack_set_done", {**STACK, vol.Required("is_done"): bool})
async def _stack_set_done(client, msg):
    await client.set_done_stack(msg["board_id"], msg["stack_id"], msg["is_done"])


@command("stack_delete", STACK)
async def _stack_delete(client, msg):
    await client.delete_stack(msg["board_id"], msg["stack_id"])


@command("card", CARD)
async def _card_get(client, msg):
    return await client.card(*_card(msg))


@command(
    "card_create",
    {**STACK, vol.Required("title"): TITLE, vol.Optional("description", default=""): str},
)
async def _card_create(client, msg):
    return await client.create_card(*_ids(msg, "board_id", "stack_id", "title", "description"))


@command(
    "card_update",
    {
        **CARD,
        vol.Required("changes"): {
            vol.Optional("title"): TITLE,
            vol.Optional("description"): str,
            vol.Optional("duedate"): vol.Any(None, str),
            vol.Optional("startdate"): vol.Any(None, str),
            vol.Optional("done"): vol.Any(None, str),
            vol.Optional("color"): vol.Any(None, COLOR),
        },
        vol.Optional("expected_description"): str,
    },
)
async def _card_update(client, msg):
    card = await client.update_card(
        *_card(msg), msg["changes"], msg.get("expected_description")
    )
    # Like Deck's own "mark as done": move to the board's done list, if any.
    if msg["changes"].get("done"):
        stacks = await client.stacks(msg["board_id"])
        done = next((s for s in stacks if s.get("isDoneColumn")), None)
        if done and done["id"] != msg["stack_id"]:
            await client.move_card(
                msg["board_id"], done["id"], msg["card_id"], len(done["cards"])
            )
            card["stackId"] = done["id"]
    return card


@command("card_move", {**CARD, vol.Required("order"): vol.All(int, vol.Range(min=0))})
async def _card_move(client, msg):
    """stack_id is the target list."""
    await client.move_card(*_card(msg), msg["order"])


@command(
    "card_move_board",
    {**CARD, vol.Required("target_board_id"): ID, vol.Required("target_stack_id"): ID},
)
async def _card_move_board(client, msg):
    await client.move_card_to_board(
        *_card(msg), msg["target_board_id"], msg["target_stack_id"]
    )


@command("card_clone", CARD)
async def _card_clone(client, msg):
    return await client.clone_card(msg["card_id"])


@command("card_delete", CARD)
async def _card_delete(client, msg):
    await client.delete_card(*_card(msg))


@command("card_archive", {**CARD, vol.Required("archived"): bool})
async def _card_archive(client, msg):
    await client.set_archived(*_card(msg), msg["archived"])


@command("card_label", {**CARD, vol.Required("label_id"): ID, vol.Required("assigned"): bool})
async def _card_label(client, msg):
    await client.set_label(*_card(msg), msg["label_id"], msg["assigned"])


@command(
    "card_user",
    {
        **CARD,
        vol.Required("user_id"): cv.string,
        vol.Optional("user_type", default=0): vol.In([0, 1, 7]),
        vol.Required("assigned"): bool,
    },
)
async def _card_user(client, msg):
    await client.set_user(*_card(msg), msg["user_id"], msg["user_type"], msg["assigned"])


@command("label_create", {**BOARD, vol.Required("title"): SHORT_TITLE, vol.Required("color"): COLOR})
async def _label_create(client, msg):
    return await client.create_label(*_ids(msg, "board_id", "title", "color"))


@command(
    "label_update",
    {
        **BOARD,
        vol.Required("label_id"): ID,
        vol.Required("title"): SHORT_TITLE,
        vol.Required("color"): COLOR,
    },
)
async def _label_update(client, msg):
    return await client.update_label(*_ids(msg, "board_id", "label_id", "title", "color"))


@command("label_delete", {**BOARD, vol.Required("label_id"): ID})
async def _label_delete(client, msg):
    await client.delete_label(msg["board_id"], msg["label_id"])


@command("comments", {vol.Required("card_id"): ID, vol.Optional("offset", default=0): int})
async def _comments(client, msg):
    return await client.comments(msg["card_id"], msg["offset"])


@command(
    "comment_create",
    {vol.Required("card_id"): ID, vol.Required("message"): COMMENT, vol.Optional("parent_id"): ID},
)
async def _comment_create(client, msg):
    return await client.create_comment(msg["card_id"], msg["message"], msg.get("parent_id"))


@command(
    "comment_update",
    {vol.Required("card_id"): ID, vol.Required("comment_id"): ID, vol.Required("message"): COMMENT},
)
async def _comment_update(client, msg):
    return await client.update_comment(*_ids(msg, "card_id", "comment_id", "message"))


@command("comment_delete", {vol.Required("card_id"): ID, vol.Required("comment_id"): ID})
async def _comment_delete(client, msg):
    await client.delete_comment(msg["card_id"], msg["comment_id"])


@command("attachments", CARD)
async def _attachments(client, msg):
    return await client.attachments(*_card(msg))


@command(
    "attachment_delete",
    {**CARD, vol.Required("attachment_id"): ID, vol.Required("kind"): ATTACHMENT_KIND},
)
async def _attachment_delete(client, msg):
    await client.delete_attachment(*_card(msg), msg["kind"], msg["attachment_id"])
