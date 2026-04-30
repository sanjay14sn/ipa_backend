# `src/modules`

Active and future bounded contexts live here directly under `src/modules/<context-name>/`.

- Every new feature must belong to exactly one owning bounded context under `src/modules/<context-name>/`.
- Controllers stay inside the owning context under `controllers/` and split only by the auth surfaces the feature actually needs: `public`, `admin-auth`, `franchisee-auth`, `both-auth`.
- Cross-context collaboration happens through domain events or documented read facades.
- `src/contexts/`, `src/modules/commerce/`, and `src/modules/operations/` are migration-only structures and must not receive new business logic ownership.
- Keep implementations as small as the current flow allows while preserving folder rigidity and bounded-context ownership.
- Existing public HTTP paths can stay compatible while the internal structure continues moving to the revamp contract.
