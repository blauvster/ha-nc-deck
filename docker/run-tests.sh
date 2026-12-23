#!/bin/sh
# Build (cached) and run the tests in Docker. Extra args go to pytest.
# Set DECK_URL, DECK_USER and DECK_PASSWORD to also run the tests against a real
# Nextcloud (they create a board and delete it again).
set -e
cd "$(dirname "$0")/.."
docker image inspect ha-nc-deck-test >/dev/null 2>&1 ||
    docker build -q -f docker/Dockerfile.test -t ha-nc-deck-test . >/dev/null
exec docker run --rm --network host -v "$PWD":/app \
    -e DECK_URL -e DECK_USER -e DECK_PASSWORD \
    ha-nc-deck-test pytest -p no:cacheprovider "$@"
