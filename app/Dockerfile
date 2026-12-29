FROM node:22-alpine

WORKDIR /app

COPY package.json ./
COPY src ./src

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
ENV NODE_ENV=production

USER node
EXPOSE 3000

CMD ["node", "src/server.js"]