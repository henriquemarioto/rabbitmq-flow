# ---------- dependências
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---------- build (gera .next/standalone)
FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 BUILD_STANDALONE=1
RUN npm run build
# Vale para todas as plataformas publicadas; o scripts/check-image.sh só confere a amd64 no CI e no release.
RUN ! find .next/standalone \( -path '*/node_modules/sharp' -o -path '*/node_modules/@img' -o -name '*libvips*' \) | grep .
# O standalone não leva os arquivos de licença dos pacotes; a distribuição exige esses avisos.
RUN node scripts/third-party-notices.mts

# ---------- runtime enxuto
FROM node:22-alpine AS runtime
LABEL org.opencontainers.image.title="rabbitmq-flow" \
      org.opencontainers.image.description="Dashboard visual para RabbitMQ: topologia, mensagens em tempo real e simulação" \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/app/data
RUN addgroup -S app && adduser -S app -G app && mkdir -p /app/data && chown app:app /app/data
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/LICENSE /app/THIRD_PARTY_NOTICES ./
USER app
VOLUME ["/app/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health > /dev/null || exit 1
CMD ["node", "server.js"]
