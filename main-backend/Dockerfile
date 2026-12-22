FROM node:22-alpine AS build
WORKDIR /app
COPY main-backend/package*.json ./
RUN npm ci
COPY main-backend/ ./
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY main-backend/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "dist/server.js"]
