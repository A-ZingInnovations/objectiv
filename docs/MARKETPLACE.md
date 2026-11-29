# Objectiv native marketplace

Objectiv ships a **curated app catalog** (themes, snippets, agent-tool bundles, and metadata packs).

## Catalog in this repo

Source of truth: `marketplace/catalog.json`.

## Package format

Each catalog entry points to a JSON **package** file under `marketplace/packages/`.

Kinds: `theme`, `snippets`, `config`, `agent-tool`, `icons`.

## CLI

```bash
node scripts/objv-cli.mjs catalog lint
node scripts/objv-cli.mjs validate --id <id>
node scripts/objv-cli.mjs package --id <id> --out /tmp
```

Publishing to a live catalog URL is done by deploying static `marketplace/` to your CDN or static host.
