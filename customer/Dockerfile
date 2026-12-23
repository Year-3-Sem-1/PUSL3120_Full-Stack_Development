FROM node:24-alpine AS build
WORKDIR /app
COPY customer/package*.json ./
RUN npm ci
COPY customer/ ./
RUN npm run build

FROM nginx:1.30-alpine
COPY customer/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
