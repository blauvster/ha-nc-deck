"""Attachment upload and download (binary, so not over the websocket)."""

from __future__ import annotations

from urllib.parse import quote

from aiohttp import BodyPartReader, web

from homeassistant.components.http import KEY_HASS, HomeAssistantView

from .api import DeckAuthError, DeckError
from .const import DOMAIN, MAX_UPLOAD_BYTES
from .websocket import async_get_client, async_start_reauth

_CARD_URL = (
    f"/api/{DOMAIN}/{{entry_id}}/{{board_id:\\d+}}/{{stack_id:\\d+}}/{{card_id:\\d+}}"
)


def _error(view: HomeAssistantView, request: web.Request, client, err: DeckError):
    if isinstance(err, DeckAuthError):
        async_start_reauth(request.app[KEY_HASS], client)
    # Never pass Nextcloud's 401 on: the frontend would take it as its own.
    status = err.status if err.status in (400, 403, 404, 409, 413) else 502
    return view.json_message(str(err), status)


class AttachmentUploadView(HomeAssistantView):
    url = f"{_CARD_URL}/attachments"
    name = f"api:{DOMAIN}:attachments"

    async def post(
        self, request: web.Request, entry_id: str, board_id: str, stack_id: str, card_id: str
    ) -> web.Response:
        client = async_get_client(request.app[KEY_HASS], entry_id)
        if client is None:
            return self.json_message("Unknown account", 404)
        if not request.content_type.startswith("multipart/"):
            return self.json_message("Expected multipart/form-data", 400)
        reader = await request.multipart()
        while (part := await reader.next()) is not None:
            if isinstance(part, BodyPartReader) and part.name == "file" and part.filename:
                break
        else:
            return self.json_message("No file in the request", 400)
        content = bytearray()
        while chunk := await part.read_chunk():
            content.extend(chunk)
            if len(content) > MAX_UPLOAD_BYTES:
                return self.json_message("The file is larger than 15 MB", 413)
        try:
            attachment = await client.upload_attachment(
                int(board_id),
                int(stack_id),
                int(card_id),
                part.filename,
                bytes(content),
                part.headers.get("Content-Type", "application/octet-stream"),
            )
        except DeckError as err:
            return _error(self, request, client, err)
        return self.json(attachment)


class AttachmentDownloadView(HomeAssistantView):
    """Download one attachment (the card asks for a signed path to this)."""

    url = f"{_CARD_URL}/attachments/{{kind:file|deck_file}}/{{attachment_id:\\d+}}"
    name = f"api:{DOMAIN}:attachment"

    async def get(
        self,
        request: web.Request,
        entry_id: str,
        board_id: str,
        stack_id: str,
        card_id: str,
        kind: str,
        attachment_id: str,
    ) -> web.StreamResponse:
        client = async_get_client(request.app[KEY_HASS], entry_id)
        if client is None:
            return self.json_message("Unknown account", 404)
        try:
            upstream = await client.open_attachment(
                int(board_id), int(stack_id), int(card_id), kind, int(attachment_id)
            )
        except DeckError as err:
            return _error(self, request, client, err)
        filename = request.query.get("filename") or "attachment"
        try:
            # Attachments are other people's files served from Home Assistant's
            # origin: always download, never let the browser render them.
            response = web.StreamResponse(
                headers={
                    "Content-Type": "application/octet-stream",
                    "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename, safe='')}",
                    "X-Content-Type-Options": "nosniff",
                    "Content-Security-Policy": "sandbox",
                }
            )
            await response.prepare(request)
            async for chunk in upstream.content.iter_chunked(65536):
                await response.write(chunk)
            await response.write_eof()
            return response
        finally:
            upstream.release()
