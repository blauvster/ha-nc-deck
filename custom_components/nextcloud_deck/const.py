"""Constants for the Nextcloud Deck integration."""

DOMAIN = "nextcloud_deck"

FRONTEND_URL = f"/{DOMAIN}_static"
CARD_FILE = "nextcloud-deck-card.js"

# Home Assistant caps request bodies at 16 MiB; leave room for multipart framing.
MAX_UPLOAD_BYTES = 15 * 1024 * 1024
