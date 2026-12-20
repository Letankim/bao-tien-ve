FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install

COPY . .
RUN npm run build:web

EXPOSE 8787

CMD ["sh", "-c", "npm run build:web && CI=true npx wrangler d1 migrations apply bao-tien-ve-db --local && exec npx wrangler dev --ip 0.0.0.0 --port 8787"]
