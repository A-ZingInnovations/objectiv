# Objectiv Marketplace (public)

Apache-2.0 catalog of **Objectiv** extension packs: themes, snippets, editor configs, and related metadata.

- **Catalog:** `marketplace/catalog.json`
- **Packages:** `marketplace/packages/`

This repository is the **public, open-source** surface for the Objectiv project. Application source (editor, desktop shell, agent) is maintained separately.

## Validate

```bash
npm run marketplace:lint
node scripts/objv-cli.mjs validate --id <extension-id>
```

## Catalog hosting

Production URLs are documented at [project-objectiv.com](https://project-objectiv.com/marketplace/catalog.json). Self-host by serving the `marketplace/` directory as static files.

## Contribute

Add or update entries in `marketplace/catalog.json` and `marketplace/packages/`, then run `npm run marketplace:lint`.
