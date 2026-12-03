FROM node:24-slim

WORKDIR /app

COPY api/package.json api/package-lock.json ./
RUN npm ci

COPY api/prisma.config.ts ./
COPY api/prisma ./prisma
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate

COPY api/tsconfig.json api/tsconfig.build.json api/nest-cli.json ./
COPY api/src ./src

EXPOSE 3000

CMD ["sh", "-c", "npx prisma generate && npm run start:dev"]
