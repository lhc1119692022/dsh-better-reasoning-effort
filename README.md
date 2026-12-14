# DSH Better Reasoning Effort

**English** · [简体中文](README.zh.md)

Configure how much a third-party model reasons in DeepSeek Harness. Set a default for each model on the **Models** page, then use the slider in the composer’s model menu to change the effort for a conversation. For compatible GPT gateways, the lightning button controls request speed **separately** from reasoning effort.

## Install

In DSH, open **Plugins → Add plugin** and enter the package name:

```text
@lhc1119692022/dsh-better-reasoning-effort
```

The plugin installs from the public npm registry. For DSH **0.3.0-rc.1**, use plugin **0.6.2** or later. If it is not available on npm yet, install from source below.

Version 0.6.2 retains the existing DSH 0.1 and 0.2 ranges and admits subsequent 0.x releases and prereleases starting at `0.3.0-rc.1`. The boundary excludes 1.0 and its prereleases pending review. Passing the version check does not guarantee that future UI or API changes will work.

### Install from source

This repository is [lhc1119692022/dsh-better-reasoning-effort](https://github.com/lhc1119692022/dsh-better-reasoning-effort). We recommend Node.js 24.22.3 or later in the 24.x line and npm to build this checkout:

```sh
git clone https://github.com/lhc1119692022/dsh-better-reasoning-effort.git
cd dsh-better-reasoning-effort
npm ci
```

The install step builds the plugin via its `prepare` script. In the DSH profile you use, open **Plugins → Add plugin** and select the absolute path to the cloned directory. If the profile already has a plugin with this package name, remove its existing entry before adding the local build.

## Configure a model

1. On **Models**, edit the provider and expand the model row. Set the default reasoning level and check which levels and input types the endpoint accepts. Use the native DSH controls when they are available.
2. Choose **Auto-adapt** for suggestions from the [model reference](docs/supported-models.md), then review them against your gateway. Press the provider card’s **Save** to apply edits; **Cancel** discards them.
3. Open the model menu in the composer to adjust the effort for the current conversation. Before you pick a level, an unspecified slot defaults to **Medium** (when the model supports it). Provider request headers are edited on the provider card; their values can be stored in plain text even when masked in the UI.

Starting in 0.6.3, the model name and effort share one line below the slider. On DSH 0.3.0-rc.1, click the **Agent teamwork** row in the root conversation’s model menu to toggle it directly. DSH still asks for confirmation before disabling teamwork after a model request.

## GPT speed modes

On supported GPT `openai-responses` routes, each click advances one step. The choice applies to subsequent conversation requests in this session only.

| Mode | Lightning icon | What the plugin adds to the request |
| --- | --- | --- |
| Off (initial) | Gray outline | Nothing; `service_tier` is not added |
| Fast | Solid blue | `"service_tier": "fast"` |
| Ultra Fast | Solid purple, with speed lines | `"service_tier": "ultrafast"` |

The next click returns to Off. The icon beside the model name reflects the active mode. These are gateway-specific values: an endpoint may reject them, and neither faster responses nor a particular price is guaranteed. See [compatibility notes](docs/compatibility-notes.md).

## Development and credits

Run `npm run typecheck` and `npm test` to check changes, then `npm run build` to rebuild the local plugin.

Licensed under [MIT](LICENSE). Original project copyright © 2026 HaoyueQin. The composer slider is adapted from [HanaAyane’s dsh-reasoning-effort](https://github.com/HanaAyane/dsh-reasoning-effort) (MIT); the lightning glyph comes from [Delthin’s dsh-fast](https://github.com/Delthin/dsh-fast).
