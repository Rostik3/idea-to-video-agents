# imastudio API (NestJS + the video queue worker + ffmpeg). Built by Railway from this folder; see DEPLOY.md.
FROM node:24-slim

# Debian's ffmpeg has the drawtext filter (the bundled ffmpeg-static Linux build doesn't); DejaVu fonts are what
# it draws burned-in subtitles and placeholder cards with (see FONT_CANDIDATES in ffmpeg.service.ts).
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY migrations ./migrations
COPY seed ./seed
RUN npm run build \
  && node dist/scripts/warm-models.js \
  && npm prune --omit=dev

ENV NODE_ENV=production \
  FFMPEG_PATH=/usr/bin/ffmpeg \
  PORT=3001 \
  MEDIA_DIR=/data/media
EXPOSE 3001

# Migrations run as Railway's pre-deploy command (dashboard setting, see DEPLOY.md); docker-compose runs them itself.
CMD ["node", "dist/main.js"]
