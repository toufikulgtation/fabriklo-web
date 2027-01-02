# Fabriklo backend on Railway (Trial/Hobby).
# package.json/package-lock.json are untracked templates in this repo
# (CloudLinux on cPanel rewrites the tracked files and dirties the
# deploy tree), so materialise them from the .cpanel templates.
FROM node:22-slim

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.cpanel.json package.json
COPY package-lock.cpanel.json package-lock.json
RUN npm ci --no-audit --no-fund

COPY . .

ENV CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
RUN npx prisma generate \
  && npm run build \
  && npm prune --omit=dev --no-audit --no-fund

ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
