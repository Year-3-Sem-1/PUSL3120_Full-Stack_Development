FROM node:22-alpine AS build
WORKDIR /app
COPY staff/package*.json ./
RUN npm ci
COPY staff/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY staff/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
