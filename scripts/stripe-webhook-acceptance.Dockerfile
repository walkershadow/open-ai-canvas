# Runtime acceptance of the canonical, versioned Stripe package artifacts.
# Build separately with --platform=linux/amd64 and --platform=linux/arm64.
FROM node:22.19-alpine
ARG TARGETARCH
WORKDIR /app
COPY plugin-packages/official-payment-stripe/backend/provider-linux-${TARGETARCH} /app/provider
COPY plugin-packages/official-payment-stripe/manifest.json /app/manifest.json
COPY scripts/stripe-webhook-rpc-smoke.mjs /app/smoke.mjs
USER node
ENTRYPOINT ["node", "/app/smoke.mjs", "/app/provider", "/app/manifest.json"]
