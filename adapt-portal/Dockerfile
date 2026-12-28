FROM node:24-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV PORT=4000
ENV HOST=0.0.0.0
ENV ADAPT_DB_PATH=/data/adapt.db

VOLUME ["/data"]
EXPOSE 4000

CMD ["node", "server/server.js"]
