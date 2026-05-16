# GitHub Actions — Required Secrets

This file documents the GitHub repository secrets required by `ci-cd.yml` in `ipa-back`.

---

## SSH_PRIVATE_KEY

**Purpose**: Private SSH key used by the deploy job to authenticate with the production server. The key is loaded into `ssh-agent` via `webfactory/ssh-agent` and is never written to disk directly.

**Format**: PEM-encoded RSA or Ed25519 private key (multi-line, including the `-----BEGIN ... PRIVATE KEY-----` and `-----END ... PRIVATE KEY-----` header/footer lines).

**How to generate**:

```bash
# Generate a new Ed25519 key pair dedicated to GitHub Actions deploys
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ~/.ssh/github_deploy

# Add the public key to the server's authorized_keys
cat ~/.ssh/github_deploy.pub >> ~/.ssh/authorized_keys   # run on the server

# Copy the full contents of the private key file
cat ~/.ssh/github_deploy
```

Paste the entire output of `cat ~/.ssh/github_deploy` (including the header and footer lines) as the value of this secret in GitHub → Settings → Secrets and variables → Actions.

---

## SSH_HOST

**Purpose**: Hostname or IP address of the production server that the deploy job connects to via SSH.

**Format**: A bare IPv4 address or a fully-qualified domain name — no protocol prefix, no port suffix.

Examples:
- `192.168.1.100`
- `myserver.example.com`

**How to obtain**: Use the public IP address or DNS name of your Linux VM. On most cloud providers this is shown in the instance details page. You can also run `curl -s ifconfig.me` on the server itself to retrieve the public IP.

---

## SSH_USER

**Purpose**: Linux username used for the SSH connection and for running the deploy script on the server.

**Format**: A plain Linux username string (no `@` symbol, no hostname).

Example: `ashwin`

**How to obtain**: This is the user account that owns the deploy directory (`/home/ashwin/ipa/ipa-back`) on the server and has permission to run `git pull`, `npm ci`, `npm run build`, and `pm2 reload`. Confirm with `whoami` on the server.

---

## Note: NEXT_PUBLIC_API_URL

`NEXT_PUBLIC_API_URL` is **not** required by the `ipa-back` workflow. It is a frontend-only secret used by `ipa-front` to bake the backend API base URL into the Next.js client bundle at build time. See `ipa-front/.github/workflows/README-secrets.md` for documentation.
