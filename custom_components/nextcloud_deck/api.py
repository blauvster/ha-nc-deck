"""Client for the Nextcloud Deck REST and OCS APIs (no Home Assistant imports).

Checked against Deck 1.18.5 (Nextcloud 34) and 1.19.3 (Nextcloud 35).
"""

from __future__ import annotations

import base64
import re
from typing import Any

import aiohttp
from yarl import URL

TIMEOUT = aiohttp.ClientTimeout(total=60)


class DeckError(Exception):
    """A request to Nextcloud failed."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


class DeckAuthError(DeckError):
    """Nextcloud rejected the user name or app password."""


class DeckConnectionError(DeckError):
    """Nextcloud could not be reached."""


class DeckClient:
    """Talks to one Nextcloud account.

    The session must not keep cookies: Nextcloud prefers a session cookie over
    basic auth and then demands a CSRF token.
    """

    def __init__(
        self,
        session: aiohttp.ClientSession,
        base_url: str,
        username: str,
        password: str,
    ) -> None:
        self._session = session
        self.base_url = base_url.rstrip("/")
        self.username = username
        token = base64.b64encode(f"{username}:{password}".encode()).decode("ascii")
        self._authorization = f"Basic {token}"

    def _url(self, path: str) -> str:
        return f"{self.base_url}{path}"

    async def _send(self, method: str, url: str, **kwargs: Any) -> aiohttp.ClientResponse:
        """Send a request and return the successful, still unread, response."""
        headers = {
            "Authorization": self._authorization,
            "OCS-APIRequest": "true",
            "Accept": "application/json",
        }
        try:
            response = await self._session.request(
                method,
                URL(url),
                headers=headers,
                timeout=TIMEOUT,
                allow_redirects=method == "GET",
                **kwargs,
            )
            if response.status < 300:
                return response
            try:
                message = await _error_message(response)
            finally:
                response.release()
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            raise DeckConnectionError(f"Cannot reach Nextcloud: {err}") from err
        if response.status == 401:
            raise DeckAuthError(message, 401)
        raise DeckError(message, response.status)

    async def _json(self, method: str, url: str, **kwargs: Any) -> Any:
        response = await self._send(method, url, **kwargs)
        try:
            return await response.json(content_type=None)
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            raise DeckConnectionError(
                f"Unexpected answer from Nextcloud (is the Deck app enabled?): {err}"
            ) from err
        finally:
            response.release()

    async def _rest(self, method: str, path: str, *, version: str = "1.0", **kwargs: Any) -> Any:
        return await self._json(
            method, self._url(f"/index.php/apps/deck/api/v{version}{path}"), **kwargs
        )

    async def _ocs(self, method: str, path: str, **kwargs: Any) -> Any:
        body = await self._json(
            method, self._url(f"/ocs/v2.php/apps/deck/api/v1.0{path}"), **kwargs
        )
        try:
            return body["ocs"]["data"]
        except (KeyError, TypeError) as err:
            raise DeckConnectionError("Unexpected OCS answer from Nextcloud") from err

    # -- boards and stacks -------------------------------------------------

    async def boards(self) -> list[dict]:
        return [b for b in await self._rest("GET", "/boards") if not b.get("deletedAt")]

    async def board(self, board_id: int) -> dict:
        return await self._rest("GET", f"/boards/{board_id}")

    async def stacks(self, board_id: int) -> list[dict]:
        stacks = await self._rest("GET", f"/boards/{board_id}/stacks")
        for stack in stacks:
            stack["cards"] = sorted(stack.get("cards") or [], key=_order)
        return sorted(stacks, key=_order)

    async def archived_stacks(self, board_id: int) -> list[dict]:
        return await self._rest("GET", f"/boards/{board_id}/stacks/archived")

    async def create_stack(self, board_id: int, title: str) -> dict:
        stacks = await self.stacks(board_id)
        order = max((_order(s)[0] for s in stacks), default=-1) + 1
        return await self._rest(
            "POST", f"/boards/{board_id}/stacks", json={"title": title, "order": order}
        )

    async def rename_stack(self, board_id: int, stack_id: int, title: str) -> dict:
        stack = await self._rest("GET", f"/boards/{board_id}/stacks/{stack_id}")
        return await self._rest(
            "PUT",
            f"/boards/{board_id}/stacks/{stack_id}",
            json={"title": title, "order": stack["order"]},
        )

    async def reorder_stacks(self, board_id: int, stack_ids: list[int]) -> None:
        stacks = {s["id"]: s for s in await self.stacks(board_id)}
        if len(stack_ids) != len(stacks) or set(stack_ids) != set(stacks):
            raise DeckError("The lists on this board changed, please try again", 409)
        for order, stack_id in enumerate(stack_ids):
            if stacks[stack_id]["order"] == order:
                continue
            await self._rest(
                "PUT",
                f"/boards/{board_id}/stacks/{stack_id}",
                json={"title": stacks[stack_id]["title"], "order": order},
            )

    async def set_done_stack(self, board_id: int, stack_id: int, is_done: bool) -> None:
        await self._ocs(
            "PUT", f"/stacks/{stack_id}/done", json={"isDone": is_done, "boardId": board_id}
        )

    async def delete_stack(self, board_id: int, stack_id: int) -> None:
        await self._rest("DELETE", f"/boards/{board_id}/stacks/{stack_id}")

    # -- cards ---------------------------------------------------------------

    @staticmethod
    def _card_path(board_id: int, stack_id: int, card_id: int) -> str:
        return f"/boards/{board_id}/stacks/{stack_id}/cards/{card_id}"

    async def card(self, board_id: int, stack_id: int, card_id: int) -> dict:
        return await self._rest("GET", self._card_path(board_id, stack_id, card_id))

    async def create_card(
        self, board_id: int, stack_id: int, title: str, description: str = ""
    ) -> dict:
        stack = await self._rest("GET", f"/boards/{board_id}/stacks/{stack_id}")
        order = max((_order(c)[0] for c in stack.get("cards") or []), default=-1) + 1
        return await self._rest(
            "POST",
            f"/boards/{board_id}/stacks/{stack_id}/cards",
            json={"title": title, "type": "plain", "order": order, "description": description},
        )

    async def update_card(
        self,
        board_id: int,
        stack_id: int,
        card_id: int,
        changes: dict[str, Any],
        expected_description: str | None = None,
    ) -> dict:
        """Change some fields of a card.

        Deck's PUT replaces the card: whatever is left out is reset (including
        the done date), so the current values are sent back with the changes.
        """
        card = await self.card(board_id, stack_id, card_id)
        if (
            expected_description is not None
            and "description" in changes
            and (card.get("description") or "") != expected_description
        ):
            raise DeckError(
                "The description was changed somewhere else; reopen the card first", 409
            )
        return await self._put_card(board_id, stack_id, card, changes)

    async def _put_card(
        self, board_id: int, stack_id: int, card: dict, changes: dict[str, Any]
    ) -> dict:
        owner = card.get("owner")
        if isinstance(owner, dict):
            owner = owner.get("uid") or owner.get("primaryKey")
        body = {
            key: card.get(key)
            for key in ("title", "type", "description", "order", "duedate", "startdate", "done", "color")
        }
        body.update(changes)
        body["owner"] = owner or self.username
        body["description"] = body["description"] or ""
        return await self._rest(
            "PUT", self._card_path(board_id, stack_id, card["id"]), json=body
        )

    async def move_card(
        self, board_id: int, stack_id: int, card_id: int, order: int
    ) -> None:
        """Put a card at position `order` of `stack_id` (same or another stack).

        The stack in the URL wins over the one in the body, so both are the target.
        """
        await self._rest(
            "PUT",
            f"{self._card_path(board_id, stack_id, card_id)}/reorder",
            json={"stackId": stack_id, "order": order},
        )

    async def move_card_to_board(
        self,
        board_id: int,
        stack_id: int,
        card_id: int,
        target_board_id: int,
        target_stack_id: int,
    ) -> None:
        card = await self.card(board_id, stack_id, card_id)
        await self._put_card(target_board_id, target_stack_id, card, {})

    async def clone_card(self, card_id: int) -> dict:
        # Listed under /ocs/, but answered by a plain controller: no OCS envelope.
        return await self._json(
            "POST", self._url(f"/ocs/v2.php/apps/deck/api/v1.0/cards/{card_id}/clone"), json={}
        )

    async def delete_card(self, board_id: int, stack_id: int, card_id: int) -> None:
        await self._rest("DELETE", self._card_path(board_id, stack_id, card_id))

    async def set_archived(
        self, board_id: int, stack_id: int, card_id: int, archived: bool
    ) -> None:
        verb = "archive" if archived else "unarchive"
        await self._rest("PUT", f"{self._card_path(board_id, stack_id, card_id)}/{verb}")

    async def set_label(
        self, board_id: int, stack_id: int, card_id: int, label_id: int, assigned: bool
    ) -> None:
        verb = "assignLabel" if assigned else "removeLabel"
        await self._rest(
            "PUT",
            f"{self._card_path(board_id, stack_id, card_id)}/{verb}",
            json={"labelId": label_id},
        )

    async def set_user(
        self,
        board_id: int,
        stack_id: int,
        card_id: int,
        user_id: str,
        user_type: int,
        assigned: bool,
    ) -> None:
        verb = "assignUser" if assigned else "unassignUser"
        await self._rest(
            "PUT",
            f"{self._card_path(board_id, stack_id, card_id)}/{verb}",
            json={"userId": user_id, "type": user_type},
        )

    # -- labels --------------------------------------------------------------

    async def create_label(self, board_id: int, title: str, color: str) -> dict:
        return await self._rest(
            "POST", f"/boards/{board_id}/labels", json={"title": title, "color": color}
        )

    async def update_label(self, board_id: int, label_id: int, title: str, color: str) -> dict:
        return await self._rest(
            "PUT", f"/boards/{board_id}/labels/{label_id}", json={"title": title, "color": color}
        )

    async def delete_label(self, board_id: int, label_id: int) -> None:
        await self._rest("DELETE", f"/boards/{board_id}/labels/{label_id}")

    # -- comments ------------------------------------------------------------

    async def comments(self, card_id: int, offset: int = 0, limit: int = 50) -> list[dict]:
        return await self._ocs(
            "GET", f"/cards/{card_id}/comments", params={"limit": limit, "offset": offset}
        )

    async def create_comment(
        self, card_id: int, message: str, parent_id: int | None = None
    ) -> dict:
        body: dict[str, Any] = {"message": message}
        if parent_id is not None:
            body["parentId"] = parent_id
        return await self._ocs("POST", f"/cards/{card_id}/comments", json=body)

    async def update_comment(self, card_id: int, comment_id: int, message: str) -> dict:
        return await self._ocs(
            "PUT", f"/cards/{card_id}/comments/{comment_id}", json={"message": message}
        )

    async def delete_comment(self, card_id: int, comment_id: int) -> None:
        await self._ocs("DELETE", f"/cards/{card_id}/comments/{comment_id}")

    # -- attachments (API 1.1, which also lists files stored in Nextcloud) ----

    def _attachments_path(self, board_id: int, stack_id: int, card_id: int) -> str:
        return f"{self._card_path(board_id, stack_id, card_id)}/attachments"

    async def attachments(self, board_id: int, stack_id: int, card_id: int) -> list[dict]:
        items = await self._rest(
            "GET", self._attachments_path(board_id, stack_id, card_id), version="1.1"
        )
        return [a for a in items if not a.get("deletedAt")]

    async def upload_attachment(
        self,
        board_id: int,
        stack_id: int,
        card_id: int,
        filename: str,
        content: bytes,
        content_type: str,
    ) -> dict:
        # Send the name as it is: by default aiohttp percent-encodes it, and Deck
        # would store "my%20file.txt". Drop what could break out of the header.
        filename = re.sub(r'[\x00-\x1f\x7f"\\/]', "_", filename)
        form = aiohttp.FormData(quote_fields=False)
        form.add_field("type", "file")
        # Deck 1.18 rejects the request without "data"; later versions ignore it.
        form.add_field("data", filename)
        form.add_field("file", content, filename=filename, content_type=content_type)
        return await self._rest(
            "POST",
            self._attachments_path(board_id, stack_id, card_id),
            version="1.1",
            data=form,
        )

    async def open_attachment(
        self, board_id: int, stack_id: int, card_id: int, kind: str, attachment_id: int
    ) -> aiohttp.ClientResponse:
        """Return the streaming response; the caller releases it."""
        path = self._attachments_path(board_id, stack_id, card_id)
        return await self._send(
            "GET", self._url(f"/index.php/apps/deck/api/v1.1{path}/{kind}/{attachment_id}")
        )

    async def delete_attachment(
        self, board_id: int, stack_id: int, card_id: int, kind: str, attachment_id: int
    ) -> None:
        path = self._attachments_path(board_id, stack_id, card_id)
        await self._rest("DELETE", f"{path}/{kind}/{attachment_id}", version="1.1")


def _order(item: dict) -> tuple[int, int]:
    return (item.get("order") or 0, item.get("id") or 0)


async def _error_message(response: aiohttp.ClientResponse) -> str:
    try:
        body = await response.json(content_type=None)
        if "ocs" in body:
            body = body["ocs"]["meta"]
        if body.get("message"):
            return str(body["message"])
    except (aiohttp.ClientError, ValueError, AttributeError, KeyError, TypeError):
        pass
    return f"Nextcloud answered with HTTP {response.status}"
