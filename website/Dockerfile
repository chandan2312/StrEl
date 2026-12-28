FROM node:22-alpine

WORKDIR /app

# Install production dependencies only
COPY package*.json ./
RUN npm ci --omit=dev

# Copy storefront, backend, assets, public media, and catalog fallback
COPY site.config.json ./
COPY assets ./assets
COPY catalog ./catalog
COPY public ./public
COPY scripts ./scripts

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4173

# Build static /dist fallback snapshot at container build time (live SSR overrides when MONGODB_URI is set)
RUN node scripts/build.mjs

EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4173) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "scripts/serve.mjs"]
