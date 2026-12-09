# syntax=docker/dockerfile:1
# Two images from one file:
#   docker build --target web .   the app, served by nginx on :80
#   docker build --target mcp .   the MCP server over HTTP on :3001
# See docker-compose.yml.

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
# Served from the site root here (GitHub Pages uses /flowchart-gdpr/).
ENV BASE_PATH=/
RUN npm run build

FROM nginx:1.27-alpine AS web
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80

FROM node:20-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:20-alpine AS mcp
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY package.json ./
COPY mcp ./mcp
COPY src ./src
USER node
EXPOSE 3001
CMD ["node", "mcp/http.js"]
