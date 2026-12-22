FROM node:22-alpine AS build
WORKDIR /app
COPY customer/package*.json ./
RUN npm ci
COPY customer/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY customer/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
