"""Set up a Nextcloud account: address, user name and app password."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import voluptuous as vol
from yarl import URL

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_PASSWORD, CONF_URL, CONF_USERNAME, CONF_VERIFY_SSL
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType

from . import create_client
from .api import DeckAuthError, DeckConnectionError, DeckError
from .const import DOMAIN

PASSWORD = TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))


def _schema(defaults: Mapping[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(CONF_URL, default=defaults.get(CONF_URL, vol.UNDEFINED)): str,
            vol.Required(CONF_USERNAME, default=defaults.get(CONF_USERNAME, vol.UNDEFINED)): str,
            vol.Required(CONF_PASSWORD): PASSWORD,
            vol.Required(CONF_VERIFY_SSL, default=defaults.get(CONF_VERIFY_SSL, True)): bool,
        }
    )


def _normalize_url(value: str) -> str | None:
    value = value.strip().rstrip("/")
    if "://" not in value:
        value = f"https://{value}"
    try:
        url = URL(value)
    except ValueError:
        return None
    if url.scheme not in ("http", "https") or not url.host or url.user:
        return None
    # Accept an address copied from the browser.
    return str(url.with_query(None).with_fragment(None)).split("/index.php")[0].split("/apps/")[0].rstrip("/")


class DeckConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def _check(self, data: dict[str, Any]) -> str | None:
        """Return an error key, or None if the account works."""
        try:
            await create_client(self.hass, data).boards()
        except DeckAuthError:
            return "invalid_auth"
        except DeckConnectionError:
            return "cannot_connect"
        except DeckError as err:
            return "no_deck" if err.status == 404 else "cannot_connect"
        return None

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            url = _normalize_url(user_input[CONF_URL])
            if url is None:
                errors[CONF_URL] = "invalid_url"
            else:
                data = {**user_input, CONF_URL: url, CONF_USERNAME: user_input[CONF_USERNAME].strip()}
                await self.async_set_unique_id(f"{data[CONF_USERNAME]}@{url}".lower())
                self._abort_if_unique_id_configured()
                if error := await self._check(data):
                    errors["base"] = error
                else:
                    host = URL(url).host
                    return self.async_create_entry(
                        title=f"{data[CONF_USERNAME]} @ {host}", data=data
                    )
        return self.async_show_form(
            step_id="user", data_schema=_schema(user_input or {}), errors=errors
        )

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        entry = self._get_reauth_entry()
        if user_input is not None:
            data = {**entry.data, **user_input}
            if error := await self._check(data):
                errors["base"] = error
            else:
                return self.async_update_reload_and_abort(entry, data=data)
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=vol.Schema({vol.Required(CONF_PASSWORD): PASSWORD}),
            description_placeholders={"account": entry.title},
            errors=errors,
        )
