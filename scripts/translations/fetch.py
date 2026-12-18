""" fetch.py """

import os
import json

output = {}

TRANSLATIONS = "/usr/local/lib/python3.12/site-packages/hass_frontend/static/translations"
COMPONENTS = "/usr/src/homeassistant/homeassistant/components"


def process_dir(_dir, _output, _keys):
    """func"""
    for filename in os.listdir(_dir):
        if filename.endswith(".json") and not filename.startswith("test"):
            _code = filename.rsplit("-", 1)[0].replace(".json", "")
            with open(os.path.join(_dir, filename), encoding="utf-8") as file:
                data = json.load(file)
                if _code not in _output:
                    _output[_code] = {}
                for _key, value_path in _keys:
                    value = data
                    for path_item in value_path:
                        if path_item in value:
                            value = value[path_item]
                        else:
                            value = None
                            break
                    if value is not None:
                        _output[_code][_key] = value


dir_keys = [
    (  # TRANSLATIONS
        TRANSLATIONS,
        [
            ("unknown", ["state.default.unknown"]),
            ("unavailable", ["state.default.unavailable"]),
            ("nothing_found", ["ui.dialogs.quick-bar.nothing_found"]),