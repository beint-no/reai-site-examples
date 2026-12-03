# Site management API

Site administration uses the [Public API (`/api/sites/*`)](https://app.reai.no/openapi/public/ui) with authorized tenant authentication—not the Site delivery credential.

## Setup sequence

1. Create a Site under the tenant (`POST /api/sites`) and register its active/preview domains (`PATCH /api/sites/{siteId}`).
2. Enable and configure commerce (`/api/sites/{siteId}/commerce`), markets, shipping/pickup methods, parcel defaults, discounts, and optional B2B sales.
3. Publish selected catalog products to the Site (`/api/sites/{siteId}/products`) and organize ordered collections (`/api/sites/{siteId}/commerce/collections`).
4. Issue a Site credential (`POST /api/sites/{siteId}/credentials`) and bind it as `REAI_SITE_CREDENTIAL` on the storefront Worker.

One tenant can run multiple Sites sharing one underlying product catalog while keeping per-Site publications, handles, collections, markets, shipping, and credentials independent.
