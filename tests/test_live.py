"""The client against a real Nextcloud (see docker/run-tests.sh)."""

import uuid

import aiohttp
import pytest
import pytest_socket

from custom_components.nextcloud_deck.api import DeckAuthError, DeckClient, DeckError


@pytest.fixture
async def session(live_config, socket_enabled):
    pytest_socket.socket_allow_hosts(["127.0.0.1", "localhost"])
    async with aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar()) as s:
        yield s


async def test_bad_password(session, live_config):
    url, user, _ = live_config
    with pytest.raises(DeckAuthError):
        await DeckClient(session, url, user, "wrong").boards()


async def test_everything(session, live_config):
    client = DeckClient(session, *live_config)
    title = f"test-{uuid.uuid4().hex[:8]}"
    board = (await client._rest("POST", "/boards", json={"title": title, "color": "0082c9"}))["id"]
    other = None
    try:
        for name in ("one", "two", "three"):
            await client.create_stack(board, name)
        one, two, three = [s["id"] for s in await client.stacks(board)]

        async def layout():
            return {s["title"]: [c["title"] for c in s["cards"]] for s in await client.stacks(board)}

        ids = {}
        for name in "abc":
            ids[name] = (await client.create_card(board, one, name))["id"]
        await client.create_card(board, two, "d")
        assert await layout() == {"one": ["a", "b", "c"], "two": ["d"], "three": []}

        await client.move_card(board, one, ids["c"], 0)
        assert (await layout())["one"] == ["c", "a", "b"]
        await client.move_card(board, two, ids["a"], 1)
        assert await layout() == {"one": ["c", "b"], "two": ["d", "a"], "three": []}
        await client.move_card(board, two, ids["b"], 0)
        assert (await layout())["two"] == ["b", "d", "a"]

        # stacks
        await client.rename_stack(board, three, "finished")
        await client.set_done_stack(board, three, True)
        await client.reorder_stacks(board, [three, one, two])
        stacks = await client.stacks(board)
        assert [s["title"] for s in stacks] == ["finished", "one", "two"]
        assert stacks[0]["isDoneColumn"], "reordering must not drop the done column"
        with pytest.raises(DeckError):
            await client.reorder_stacks(board, [one, two])

        # fields survive unrelated edits
        card = (board, one, ids["c"])
        await client.update_card(*card, {
            "description": "- [ ] x", "duedate": "2027-03-01T10:00:00+00:00",
            "startdate": "2027-02-28T09:00:00+00:00", "color": "ff0000",
        })
        await client.update_card(*card, {"done": "2027-01-05T00:00:00+00:00"})
        await client.update_card(*card, {"title": "C"}, expected_description="- [ ] x")
        got = await client.card(*card)
        assert got["title"] == "C"
        assert got["description"] == "- [ ] x"
        assert got["duedate"].startswith("2027-03-01T10:00")
        assert got["startdate"].startswith("2027-02-28T09:00")
        assert got["color"] == "ff0000"
        assert got["done"].startswith("2027-01-05")
        await client.update_card(*card, {"done": None, "duedate": None, "color": None})
        got = await client.card(*card)
        assert (got["done"], got["duedate"], got["color"]) == (None, None, None)

        # labels and people
        label = (await client.create_label(board, "urgent", "ff0000"))["id"]
        await client.update_label(board, label, "soon", "00ff00")
        await client.set_label(*card, label, True)
        await client.set_user(*card, client.username, 0, True)
        got = await client.card(*card)
        assert [x["title"] for x in got["labels"]] == ["soon"]
        assert got["assignedUsers"][0]["participant"]["uid"] == client.username
        await client.set_user(*card, client.username, 0, False)
        await client.set_label(*card, label, False)
        got = await client.card(*card)
        assert not got["labels"] and not got["assignedUsers"]

        # comments
        first = await client.create_comment(ids["c"], "hello")
        await client.create_comment(ids["c"], "reply", first["id"])
        await client.update_comment(ids["c"], first["id"], "edited")
        comments = await client.comments(ids["c"])
        assert {c["message"] for c in comments} == {"edited", "reply"}
        await client.delete_comment(ids["c"], first["id"])

        # attachments
        name = f"{title} é (1).txt"
        item = await client.upload_attachment(*card, name, b"payload", "text/plain")
        assert item["data"] == name
        assert [a["id"] for a in await client.attachments(*card)] == [item["id"]]
        response = await client.open_attachment(*card, item["type"], item["id"])
        assert await response.read() == b"payload"
        response.release()
        await client.delete_attachment(*card, item["type"], item["id"])
        assert await client.attachments(*card) == []

        # clone, archive, move to another board, delete
        clone = await client.clone_card(ids["c"])
        await client.set_archived(board, one, clone["id"], True)
        archived = await client.archived_stacks(board)
        assert [c["id"] for s in archived for c in s.get("cards") or []] == [clone["id"]]
        await client.set_archived(board, one, clone["id"], False)
        await client.delete_card(board, one, clone["id"])
        assert clone["id"] not in [c["id"] for s in await client.stacks(board) for c in s["cards"]]

        other = (await client._rest("POST", "/boards", json={"title": title + "-2", "color": "0082c9"}))["id"]
        await client.create_stack(other, "inbox")
        inbox = (await client.stacks(other))[0]["id"]
        await client.set_label(*card, label, True)
        await client.move_card_to_board(*card, other, inbox)
        moved = (await client.stacks(other))[0]["cards"][0]
        assert (moved["id"], moved["title"], moved["description"]) == (ids["c"], "C", "- [ ] x")

        await client.delete_stack(board, one)
        assert [s["title"] for s in await client.stacks(board)] == ["finished", "two"]
        await client.delete_label(board, label)
    finally:
        await client._rest("DELETE", f"/boards/{board}")
        if other:
            await client._rest("DELETE", f"/boards/{other}")
