FROM node:24-alpine AS build
WORKDIR /app
COPY table-display/package*.json ./
RUN npm ci
COPY table-display/ ./
ARG VITE_CUSTOMER_ORIGIN=http://localhost:5175
ENV VITE_CUSTOMER_ORIGIN=$VITE_CUSTOMER_ORIGIN
RUN npm run build

FROM nginx:1.30-alpine
COPY table-display/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
