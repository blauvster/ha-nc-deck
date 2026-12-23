# Nextcloud Deck for Home Assistant

A dashboard card that shows a [Nextcloud Deck](https://apps.nextcloud.com/apps/deck)
board and lets you work with it. The integration talks to Nextcloud from Home
Assistant, so the app password never reaches the browser and Nextcloud needs no
CORS changes.

![Board on a panel dashboard](docs/board.png)

## Requirements

- Home Assistant 2026.9 or newer
- Nextcloud with Deck (tested with Deck 1.18.5 on Nextcloud 34, and 1.19.3 on 35)
- A Nextcloud **app password** (*Settings → Security → Devices & sessions*)

## Install

1. In HACS, open *⋮ → Custom repositories*, add
   `https://github.com/blauvster/ha-nc-deck` as an *Integration*, download
   **Nextcloud Deck** and restart Home Assistant. (Without HACS, copy
   `custom_components/nextcloud_deck/` into `config/custom_components/`.)
2. *Settings → Devices & services → Add integration → Nextcloud Deck*.
3. For a full-screen board, create a dashboard view of type **Panel (1 card)**
   and add the **Nextcloud Deck board** card. The card is registered
   automatically; there is no dashboard resource to add.

```yaml
type: custom:nextcloud-deck-card
board_id: 12            # picked from a list in the visual editor
title: House projects   # optional, defaults to the board name
height: 600px           # optional
refresh_interval: 30    # seconds, optional
entry_id: …             # only needed with more than one Nextcloud account
```

## What you can do

| | |
|---|---|
| Cards | add, drag to reorder or move (mouse, or long-press on touch), rename, duplicate, delete, archive and restore, move to another board |
| Card details | Markdown description with clickable checklists, start and due date, done, colour, labels, assignees, attachments, comments and replies |
| Lists | add, rename, drag to reorder, delete, mark as the "done" list |
| Board | manage labels, view archived cards, filter cards |

What the card offers follows your Deck permissions on the board.

Not included: creating, deleting or sharing boards, card dependencies, and
restoring deleted items. Use Nextcloud for those.

## Things to know

- **Everyone who can open the dashboard acts as the one Nextcloud user you set
  up**, including Home Assistant users who are not administrators. Changes and
  comments appear in Deck under that name. Consider a dedicated Nextcloud user
  that only has the boards you want shared with it.
- Changes made elsewhere appear at the next refresh (30 s by default). Deck has
  no push channel.
- Uploads are limited to 15 MB. Attachments are always downloaded, never opened
  inside Home Assistant.
- With an `http://` address the app password crosses your network unencrypted.

## Development

```
docker/run-tests.sh                      # tests with a mocked Nextcloud
DECK_URL=http://127.0.0.1:8080 DECK_USER=… DECK_PASSWORD=… docker/run-tests.sh
                                         # also the client against a real server
```

```
custom_components/nextcloud_deck/
  api.py          Deck REST/OCS client (no Home Assistant imports)
  websocket.py    commands the card calls
  http.py         attachment upload and download
  config_flow.py  setup and reauthentication
  frontend/       the card: plain JavaScript, no build step
```

Deck behaviour the code depends on, not all of it in the API docs:

- A card `PUT` replaces the card; omitted fields, including `done`, are cleared.
- When moving a card, the stack id in the `reorder` URL wins over the body.
- The REST API has no "done" endpoint; `done` is set through `PUT`.
- Deck 1.18 rejects an attachment upload without a `data` form field.

## License

[MIT](LICENSE)
