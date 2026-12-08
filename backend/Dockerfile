FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production MEDIA_DIR=/app/media
EXPOSE 3001
CMD ["sh", "-c", "node dist/scripts/migrate.js && node dist/main.js"]
